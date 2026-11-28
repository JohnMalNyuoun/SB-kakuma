import type {
  ApplicationDecisionRequest,
  ApplicationKind,
  AdminApplicationRecord,
  ApplicationStatusRecord,
  InstitutionApplicationRequest,
  InstructorApplicationRequest
} from "@skillbridge/shared";
import mongoose, { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../../identity/models/account.model.js";
import { InstitutionModel } from "../../institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../membership/models/institution-membership.model.js";
import { appendAdminAuditEvent } from "../../admin/services/admin-audit.service.js";
import {
  ApplicationModel,
  type Application
} from "../models/application.model.js";

type ApplicationDocument = Application & {
  _id: Types.ObjectId;
  createdAt?: Date;
  reviewedBy?: Types.ObjectId;
  decidedAt?: Date;
};

function isObjectId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value);
}

function notFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Application was not found.");
}

function conflict(message: string): HttpError {
  return new HttpError(409, "CONFLICT", message);
}

export function assertApplicantCanBeReviewed(
  applicantAccountId: string,
  reviewerAccountId: string
): void {
  if (applicantAccountId === reviewerAccountId) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Applicants cannot review their own applications."
    );
  }
}

function toApplicationRecord(
  application: ApplicationDocument
): ApplicationStatusRecord {
  if (!(application.createdAt instanceof Date)) {
    throw new Error("Application record is missing its creation timestamp.");
  }

  return {
    id: application._id.toString(),
    kind: application.kind,
    status: application.status,
    ...(application.professionalSummary
      ? { professionalSummary: application.professionalSummary }
      : {}),
    ...(application.expertise ? { expertise: application.expertise } : {}),
    ...(application.qualifications
      ? { qualifications: application.qualifications }
      : {}),
    ...(application.teachingExperience
      ? { teachingExperience: application.teachingExperience }
      : {}),
    ...(application.legalName ? { legalName: application.legalName } : {}),
    ...(application.website ? { website: application.website } : {}),
    ...(application.location ? { location: application.location } : {}),
    ...(application.registrationIdentifier
      ? { registrationIdentifier: application.registrationIdentifier }
      : {}),
    ...(application.institutionType
      ? { institutionType: application.institutionType }
      : {}),
    ...(application.description
      ? { description: application.description }
      : {}),
    ...(application.contactPhone
      ? { contactPhone: application.contactPhone }
      : {}),
    ...(application.rejectionReason
      ? { rejectionReason: application.rejectionReason }
      : {}),
    createdAt: application.createdAt.toISOString(),
    ...(application.decidedAt
      ? { decidedAt: application.decidedAt.toISOString() }
      : {})
  };
}

async function createApplication(
  accountId: string,
  kind: ApplicationKind,
  data: InstructorApplicationRequest | InstitutionApplicationRequest
): Promise<ApplicationStatusRecord> {
  if (!isObjectId(accountId)) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }

  try {
    const [application] = await ApplicationModel.create([{
      applicantAccountId: new Types.ObjectId(accountId),
      kind,
      status: "pending_review",
      ...data
    }]);
    if (!application) {
      throw new Error("Application persistence returned no document.");
    }

    return toApplicationRecord(application as ApplicationDocument);
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw conflict("A pending application of this type already exists.");
    }
    throw error;
  }
}

export async function submitInstructorApplication(
  accountId: string,
  input: InstructorApplicationRequest
): Promise<ApplicationStatusRecord> {
  return createApplication(accountId, "instructor", input);
}

export async function submitInstitutionApplication(
  accountId: string,
  input: InstitutionApplicationRequest
): Promise<ApplicationStatusRecord> {
  return createApplication(accountId, "institution", input);
}

export async function listOwnApplications(
  accountId: string
): Promise<ApplicationStatusRecord[]> {
  if (!isObjectId(accountId)) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }

  const applications = await ApplicationModel.find({
    applicantAccountId: accountId
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(50)
    .lean()
    .exec();

  return applications.map((application) =>
    toApplicationRecord(application as ApplicationDocument)
  );
}

export async function listPendingApplications(
  kind?: ApplicationKind
): Promise<AdminApplicationRecord[]> {
  const applications = await ApplicationModel.find({
    status: "pending_review",
    ...(kind ? { kind } : {})
  })
    .sort({ createdAt: 1, _id: 1 })
    .limit(100)
    .lean()
    .exec();
  const applicantIds = applications.map((application) =>
    application.applicantAccountId.toString()
  );
  const accounts = await AccountModel.find({ _id: { $in: applicantIds } })
    .select("_id email displayName")
    .lean()
    .exec();
  const accountsById = new Map(
    accounts.map((account) => [
      account._id.toString(),
      { id: account._id.toString(), email: account.email, fullName: account.displayName }
    ])
  );

  return applications.map((application) => {
    const applicant = accountsById.get(
      application.applicantAccountId.toString()
    );
    if (!applicant) {
      throw new Error("An application references a missing applicant account.");
    }
    return {
      ...toApplicationRecord(application as ApplicationDocument),
      applicant
    };
  });
}

export async function decideApplication(
  applicationId: string,
  reviewerAccountId: string,
  input: ApplicationDecisionRequest,
  now: () => Date = () => new Date()
): Promise<ApplicationStatusRecord> {
  if (!isObjectId(applicationId) || !isObjectId(reviewerAccountId)) {
    throw notFound();
  }

  const session = await mongoose.startSession();
  let decidedApplication: ApplicationStatusRecord | undefined;

  try {
    await session.withTransaction(async () => {
      const application = await ApplicationModel.findOne({
        _id: applicationId,
        status: "pending_review"
      })
        .session(session)
        .exec();

      if (!application) {
        throw notFound();
      }

      assertApplicantCanBeReviewed(
        application.applicantAccountId.toString(),
        reviewerAccountId
      );

      const decidedAt = now();
      const update: {
        status: "approved" | "rejected";
        reviewedBy: Types.ObjectId;
        decidedAt: Date;
        rejectionReason?: string;
      } = {
        status: input.decision === "approve" ? "approved" : "rejected",
        reviewedBy: new Types.ObjectId(reviewerAccountId),
        decidedAt
      };
      if (input.decision === "reject") {
        const reason = input.rejectionReason?.trim();
        if (!reason) {
          throw new HttpError(
            400,
            "VALIDATION_ERROR",
            "A rejection reason is required."
          );
        }
        update.rejectionReason = reason;
      }

      if (input.decision === "approve") {
        const nextRole =
          application.kind === "instructor" ? "instructor" : "institution_admin";
        const accountFilter = {
          _id: application.applicantAccountId,
          role: "learner",
          status: { $in: ["active", "pending_verification"] },
          authVersion: { $lt: Number.MAX_SAFE_INTEGER },
        };
        const accountUpdate = await AccountModel.updateOne(
          accountFilter,
          {
            $set: { role: nextRole },
            $inc: { authVersion: 1 }
          },
          { session }
        ).exec();

        if (accountUpdate.modifiedCount !== 1) {
          throw conflict(
            "The applicant account is not eligible for this approval."
          );
        }

        if (application.kind === "institution") {
          if (!application.legalName) {
            throw conflict("The institution application is incomplete.");
          }
          const [institution] = await InstitutionModel.create(
            [{
              displayName: application.legalName,
              status: "approved",
              ...(application.institutionType
                ? { institutionType: application.institutionType }
                : {}),
              ...(application.location
                ? { location: application.location }
                : {}),
              ...(application.website
                ? { website: application.website }
                : {}),
              ...(application.description
                ? { description: application.description }
                : {}),
              ...(application.contactPhone
                ? { contactPhone: application.contactPhone }
                : {})
            }],
            { session }
          );
          if (!institution) {
            throw new Error("Institution persistence returned no document.");
          }

          await InstitutionMembershipModel.create(
            [{
              accountId: application.applicantAccountId,
              institutionId: institution._id,
              status: "active",
              permissions: [
                "institution.manage_members",
                "institution.manage_settings"
              ]
            }],
            { session }
          );
        }
      }

      const updatedApplication = await ApplicationModel.findOneAndUpdate(
        { _id: application._id, status: "pending_review" },
        { $set: update },
        { new: true, runValidators: true, session }
      ).exec();

      if (!updatedApplication) {
        throw conflict("The application has already been decided.");
      }

      await appendAdminAuditEvent(
        {
          actorAccountId: new Types.ObjectId(reviewerAccountId),
          action:
            input.decision === "approve"
              ? "application.approved"
              : "application.rejected",
          targetType: "application",
          targetId: application._id.toString(),
          occurredAt: decidedAt,
          ...(update.rejectionReason
            ? { reason: update.rejectionReason }
            : {})
        },
        session
      );

      decidedApplication = toApplicationRecord(
        updatedApplication as ApplicationDocument
      );
    });
  } finally {
    await session.endSession();
  }

  if (!decidedApplication) {
    throw new Error("Application decision transaction returned no result.");
  }
  return decidedApplication;
}

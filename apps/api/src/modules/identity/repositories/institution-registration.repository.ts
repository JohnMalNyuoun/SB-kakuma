import {
  INSTITUTION_SCOPED_PERMISSIONS,
  type InstitutionApplicationRequest,
  type InstitutionRegistrationRequest,
  type InstitutionWorkspaceRecord
} from "@skillbridge/shared";
import mongoose, { Types } from "mongoose";
import { AccountModel } from "../models/account.model.js";
import { createPublicInstitutionAccount } from "../services/account.factory.js";
import { InstitutionMembershipModel } from "../../membership/models/institution-membership.model.js";
import { InstitutionModel } from "../../institutions/models/institution.model.js";

type NewInstitutionAccount = Omit<InstitutionRegistrationRequest, "password"> & {
  passwordHash: string;
};

function isDuplicateNormalizedEmailError(error: unknown): boolean {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    !("keyPattern" in error)
  ) {
    return false;
  }

  const keyPattern = error.keyPattern;
  return (
    error.code === 11000 &&
    typeof keyPattern === "object" &&
    keyPattern !== null &&
    "normalizedEmail" in keyPattern
  );
}

function createInstitution(input: InstitutionApplicationRequest) {
  return new InstitutionModel({
    displayName: input.legalName,
    status: "approved",
    website: input.website,
    location: input.location,
    registrationIdentifier: input.registrationIdentifier,
    ...(input.institutionType ? { institutionType: input.institutionType } : {}),
    ...(input.description ? { description: input.description } : {}),
    ...(input.contactPhone ? { contactPhone: input.contactPhone } : {})
  });
}

function createMembership(accountId: Types.ObjectId, institutionId: Types.ObjectId) {
  return new InstitutionMembershipModel({
    accountId,
    institutionId,
    status: "active",
    permissions: [...INSTITUTION_SCOPED_PERMISSIONS]
  });
}

function toWorkspaceRecord(
  institution: InstanceType<typeof InstitutionModel>,
  membership: InstanceType<typeof InstitutionMembershipModel>
): InstitutionWorkspaceRecord {
  return {
    id: institution._id.toString(),
    displayName: institution.displayName,
    status: institution.status,
    permissions: membership.permissions,
    ...(institution.institutionType
      ? { institutionType: institution.institutionType }
      : {}),
    ...(institution.registrationIdentifier
      ? { registrationIdentifier: institution.registrationIdentifier }
      : {}),
    ...(institution.location ? { location: institution.location } : {}),
    ...(institution.website ? { website: institution.website } : {}),
    ...(institution.description ? { description: institution.description } : {}),
    ...(institution.contactPhone ? { contactPhone: institution.contactPhone } : {})
  };
}

export async function persistNewInstitutionAccount(
  input: NewInstitutionAccount
): Promise<boolean> {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const account = createPublicInstitutionAccount({
        email: input.email,
        displayName: input.fullName,
        passwordHash: input.passwordHash
      });
      await account.save({ session });

      const institution = createInstitution(input);
      await institution.save({ session });

      const membership = createMembership(account._id, institution._id);
      await membership.save({ session });
    });
    return true;
  } catch (error: unknown) {
    if (isDuplicateNormalizedEmailError(error)) {
      return false;
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

export async function registerInstitutionForLearner(
  accountId: string,
  input: InstitutionApplicationRequest
): Promise<InstitutionWorkspaceRecord | null> {
  const session = await mongoose.startSession();
  let workspace: InstitutionWorkspaceRecord | null = null;

  try {
    await session.withTransaction(async () => {
      const account = await AccountModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(accountId),
          role: "learner",
          status: { $in: ["active", "pending_verification"] },
          authVersion: { $lt: Number.MAX_SAFE_INTEGER }
        },
        {
          $set: { role: "institution_admin", status: "active" },
          $inc: { authVersion: 1 }
        },
        { new: true, session }
      ).exec();

      if (!account) {
        return;
      }

      const institution = createInstitution(input);
      await institution.save({ session });
      const membership = createMembership(account._id, institution._id);
      await membership.save({ session });
      workspace = toWorkspaceRecord(institution, membership);
    });
  } finally {
    await session.endSession();
  }

  return workspace;
}

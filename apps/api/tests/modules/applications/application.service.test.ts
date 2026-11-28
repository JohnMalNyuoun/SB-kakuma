import mongoose, { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApplicationModel } from "../../../src/modules/applications/models/application.model.js";
import {
  assertApplicantCanBeReviewed,
  decideApplication
} from "../../../src/modules/applications/services/application.service.js";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../../src/modules/membership/models/institution-membership.model.js";
import { AdminAuditEventModel } from "../../../src/modules/admin/models/admin-audit-event.model.js";

const applicantId = new Types.ObjectId();
const reviewerId = new Types.ObjectId();
const applicationId = new Types.ObjectId();
const occurredAt = new Date("2026-11-26T06:00:00.000Z");

function createApplication(kind: "instructor" | "institution" = "instructor") {
  return {
    _id: applicationId,
    applicantAccountId: applicantId,
    kind,
    status: "pending_review",
    professionalSummary: kind === "instructor" ? "Educator" : undefined,
    expertise: kind === "instructor" ? ["Math"] : undefined,
    qualifications: kind === "instructor" ? "Certificate" : undefined,
    legalName: kind === "institution" ? "Example College" : undefined,
    website: kind === "institution" ? "https://example.org" : undefined,
    location: kind === "institution" ? "Example City" : undefined,
    registrationIdentifier: kind === "institution" ? "REG-123" : undefined,
    createdAt: occurredAt
  };
}

function mockSession() {
  const session = {
    withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
    endSession: vi.fn(async () => {})
  };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
  vi.spyOn(AdminAuditEventModel, "create").mockResolvedValue([
    { _id: new Types.ObjectId() }
  ] as never);
  return session;
}

function mockApplicationQueries(
  application: ReturnType<typeof createApplication>,
  decided = false
) {
  const findQuery = {
    session: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(application)
  };
  const findOne = vi.spyOn(ApplicationModel, "findOne")
    .mockReturnValue(findQuery as never);
  const updatedApplication = {
    ...application,
    status: decided ? "approved" : "rejected",
    reviewedBy: reviewerId,
    decidedAt: occurredAt,
    ...(decided ? {} : { rejectionReason: "Insufficient evidence" })
  };
  const updateQuery = { exec: vi.fn().mockResolvedValue(updatedApplication) };
  const findOneAndUpdate = vi.spyOn(ApplicationModel, "findOneAndUpdate")
    .mockReturnValue(updateQuery as never);
  return { findOne, findOneAndUpdate, updatedApplication };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("application decision service", () => {
  it("prevents applicants from reviewing their own applications", () => {
    expect(() =>
      assertApplicantCanBeReviewed(applicantId.toString(), applicantId.toString())
    ).toThrow(/cannot review their own applications/i);
    expect(() =>
      assertApplicantCanBeReviewed(applicantId.toString(), reviewerId.toString())
    ).not.toThrow();
  });

  it("approves instructors with an atomic role and authVersion transition", async () => {
    mockSession();
    mockApplicationQueries(createApplication(), true);
    const accountUpdate = vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);

    const result = await decideApplication(
      applicationId.toString(),
      reviewerId.toString(),
      { decision: "approve" },
      () => occurredAt
    );

    expect(result.status).toBe("approved");
    expect(accountUpdate).toHaveBeenCalledWith(
      {
        _id: applicantId,
        role: "learner",
        status: { $in: ["active", "pending_verification"] },
        authVersion: { $lt: Number.MAX_SAFE_INTEGER }
      },
      {
        $set: { role: "instructor" },
        $inc: { authVersion: 1 }
      },
      expect.objectContaining({ session: expect.anything() })
    );
  });

  it.each(["instructor", "institution"] as const)(
    "allows an unverified %s applicant to be approved after administrator review",
    async (kind) => {
      mockSession();
      mockApplicationQueries(createApplication(kind), true);
      const accountUpdate = vi.spyOn(AccountModel, "updateOne").mockReturnValue({
        exec: async () => ({ modifiedCount: 1 })
      } as never);
      if (kind === "institution") {
        vi.spyOn(InstitutionModel, "create").mockResolvedValue([
          { _id: new Types.ObjectId() }
        ] as never);
        vi.spyOn(InstitutionMembershipModel, "create").mockResolvedValue(
          [] as never
        );
      }

      await decideApplication(
        applicationId.toString(),
        reviewerId.toString(),
        { decision: "approve" },
        () => occurredAt
      );

      expect(accountUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          status: { $in: ["active", "pending_verification"] }
        }),
        expect.anything(),
        expect.anything()
      );
    }
  );

  it("rejects applications with the recorded reason and does not change account role", async () => {
    mockSession();
    const { findOneAndUpdate } = mockApplicationQueries(createApplication());
    const accountUpdate = vi.spyOn(AccountModel, "updateOne");

    const result = await decideApplication(
      applicationId.toString(),
      reviewerId.toString(),
      { decision: "reject", rejectionReason: "  Insufficient evidence  " },
      () => occurredAt
    );

    expect(result.status).toBe("rejected");
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { _id: applicationId, status: "pending_review" },
      {
        $set: {
          status: "rejected",
          reviewedBy: reviewerId,
          decidedAt: occurredAt,
          rejectionReason: "Insufficient evidence"
        }
      },
      expect.objectContaining({ new: true, runValidators: true })
    );
    expect(accountUpdate).not.toHaveBeenCalled();
  });

  it("creates an approved institution and only institution-scoped memberships", async () => {
    mockSession();
    mockApplicationQueries(createApplication("institution"), true);
    const institutionId = new Types.ObjectId();
    const institutionCreate = vi.spyOn(InstitutionModel, "create")
      .mockResolvedValue([{ _id: institutionId }] as never);
    const membershipCreate = vi.spyOn(InstitutionMembershipModel, "create")
      .mockResolvedValue([] as never);
    vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);

    await decideApplication(
      applicationId.toString(),
      reviewerId.toString(),
      { decision: "approve" },
      () => occurredAt
    );

    expect(institutionCreate).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          displayName: "Example College",
          location: "Example City",
          website: "https://example.org",
          status: "approved"
        })
      ],
      expect.objectContaining({ session: expect.anything() })
    );
    expect(membershipCreate).toHaveBeenCalledWith(
      [{
        accountId: applicantId,
        institutionId,
        status: "active",
        permissions: [
          "institution.manage_members",
          "institution.manage_settings"
        ]
      }],
      expect.objectContaining({ session: expect.anything() })
    );
  });

  it("does not report institution approval when membership creation fails", async () => {
    const session = mockSession();
    mockApplicationQueries(createApplication("institution"), true);
    vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);
    vi.spyOn(InstitutionModel, "create")
      .mockResolvedValue([{ _id: new Types.ObjectId() }] as never);
    vi.spyOn(InstitutionMembershipModel, "create")
      .mockRejectedValue(new Error("membership persistence failed"));

    await expect(
      decideApplication(
        applicationId.toString(),
        reviewerId.toString(),
        { decision: "approve" },
        () => occurredAt
      )
    ).rejects.toThrow("membership persistence failed");
    expect(session.withTransaction).toHaveBeenCalledOnce();
  });

  it("does not report approval when the transaction commit fails", async () => {
    const session = mockSession();
    const commitError = new Error("transaction commit failed");
    session.withTransaction.mockImplementation(async (callback) => {
      await callback();
      throw commitError;
    });
    mockApplicationQueries(createApplication(), true);
    vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);

    await expect(
      decideApplication(
        applicationId.toString(),
        reviewerId.toString(),
        { decision: "approve" },
        () => occurredAt
      )
    ).rejects.toBe(commitError);
  });
});

import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { AdminAuditEventModel } from "../../../src/modules/admin/models/admin-audit-event.model.js";
import { getAdminApplication } from "../../../src/modules/admin/services/admin-application.service.js";
import { ApplicationModel } from "../../../src/modules/applications/models/application.model.js";

class QueryStub<T> {
  constructor(private readonly value: T) {}

  select(): this { return this; }
  sort(): this { return this; }
  limit(): this { return this; }
  maxTimeMS(): this { return this; }
  lean(): this { return this; }
  exec(): Promise<T> { return Promise.resolve(this.value); }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getAdminApplication", () => {
  it("returns decision history with reviewer identity and safe fields", async () => {
    const applicationId = new Types.ObjectId();
    const applicantId = new Types.ObjectId();
    const reviewerId = new Types.ObjectId();
    const eventId = new Types.ObjectId();
    vi.spyOn(ApplicationModel, "findById").mockReturnValue(
      new QueryStub({
        _id: applicationId,
        applicantAccountId: applicantId,
        reviewedBy: reviewerId,
        kind: "instructor",
        status: "rejected",
        professionalSummary: "Experienced educator",
        rejectionReason: "Please provide a current credential.",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        decidedAt: new Date("2026-01-02T00:00:00.000Z")
      }) as never
    );
    vi.spyOn(AdminAuditEventModel, "find").mockReturnValue(
      new QueryStub([
        {
          _id: eventId,
          actorAccountId: reviewerId,
          action: "application.rejected",
          targetType: "application",
          targetId: applicationId.toString(),
          occurredAt: new Date("2026-01-02T00:00:00.000Z"),
          reason: "Please provide a current credential."
        }
      ]) as never
    );
    vi.spyOn(AccountModel, "find").mockReturnValue(
      new QueryStub([
        {
          _id: applicantId,
          email: "applicant@example.org",
          displayName: "Applicant"
        },
        {
          _id: reviewerId,
          email: "reviewer@example.org",
          displayName: "Reviewer"
        }
      ]) as never
    );

    const result = await getAdminApplication(applicationId.toString());

    expect(result.id).toBe(applicationId.toString());
    expect(result.applicant.fullName).toBe("Applicant");
    expect(result.reviewer?.fullName).toBe("Reviewer");
    expect(result.reviewHistory).toEqual([
      {
        id: eventId.toString(),
        actor: { id: reviewerId.toString(), fullName: "Reviewer" },
        action: "application.rejected",
        targetType: "application",
        targetId: applicationId.toString(),
        occurredAt: "2026-01-02T00:00:00.000Z",
        reason: "Please provide a current credential."
      }
    ]);
  });
});

import mongoose, { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { AdminAuditEventModel } from "../../../src/modules/admin/models/admin-audit-event.model.js";
import {
  changeAdminUserStatus,
  changeInstitutionMembershipPermissions
} from "../../../src/modules/admin/services/admin-mutation.service.js";
import { PlatformAdminControlModel } from "../../../src/modules/admin/models/platform-admin-control.model.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../../src/modules/membership/models/institution-membership.model.js";

class QueryStub<T> {
  constructor(private readonly value: T) {}

  select(): this { return this; }
  session(): this { return this; }
  maxTimeMS(): this { return this; }
  lean(): this { return this; }
  exec(): Promise<T> { return Promise.resolve(this.value); }
}

const actorId = new Types.ObjectId();
const targetId = new Types.ObjectId();

afterEach(() => {
  vi.restoreAllMocks();
});

function mockTransaction() {
  const session = {
    withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
    endSession: vi.fn(async () => {})
  };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
  return session;
}

describe("administrator account status operations", () => {
  it("suspends an eligible account, advances authVersion, and records the actor and reason", async () => {
    const session = mockTransaction();
    const accountAfterChange = {
      _id: targetId,
      email: "learner@example.org",
      displayName: "Ada Learner",
      role: "learner",
      status: "suspended",
      emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-02-01T00:00:00.000Z")
    };
    vi.spyOn(AccountModel, "findById")
      .mockReturnValueOnce(
        new QueryStub({
          _id: targetId,
          role: "learner",
          status: "active",
          authVersion: 4
        }) as never
      )
      .mockReturnValueOnce(
        new QueryStub({
          _id: actorId,
          role: "platform_admin",
          status: "active"
        }) as never
      )
      .mockReturnValueOnce(new QueryStub(accountAfterChange) as never);
    const update = vi.spyOn(AccountModel, "updateOne").mockReturnValue(
      new QueryStub({ modifiedCount: 1 }) as never
    );
    const audit = vi.spyOn(AdminAuditEventModel, "create").mockResolvedValue([
      { _id: new Types.ObjectId() }
    ] as never);

    const result = await changeAdminUserStatus(
      targetId.toString(),
      actorId.toString(),
      { status: "suspended", reason: "Confirmed account abuse report." },
      () => new Date("2026-11-27T00:00:00.000Z")
    );

    expect(result.status).toBe("suspended");
    expect(update).toHaveBeenCalledWith(
      {
        _id: targetId,
        role: "learner",
        status: "active",
        authVersion: 4
      },
      {
        $set: { status: "suspended" },
        $inc: { authVersion: 1 }
      },
      expect.objectContaining({ session })
    );
    expect(audit).toHaveBeenCalledWith(
      [expect.objectContaining({
        actorAccountId: actorId,
        action: "account.suspended",
        targetType: "account",
        targetId: targetId.toString(),
        reason: "Confirmed account abuse report."
      })],
      { session }
    );
  });

  it("prevents self-suspension before opening a transaction", async () => {
    const startSession = vi.spyOn(mongoose, "startSession");

    await expect(
      changeAdminUserStatus(
        actorId.toString(),
        actorId.toString(),
        { status: "suspended", reason: "Reason with enough detail." }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    expect(startSession).not.toHaveBeenCalled();
  });

  it("requires a different persisted active Platform Admin as the status-change actor", async () => {
    mockTransaction();
    vi.spyOn(AccountModel, "findById")
      .mockReturnValueOnce(
        new QueryStub({
          _id: targetId,
          role: "learner",
          status: "active",
          authVersion: 4
        }) as never
      )
      .mockReturnValueOnce(
        new QueryStub({
          _id: actorId,
          role: "instructor",
          status: "active"
        }) as never
      );
    const update = vi.spyOn(AccountModel, "updateOne");
    const audit = vi.spyOn(AdminAuditEventModel, "create");

    await expect(
      changeAdminUserStatus(
        targetId.toString(),
        actorId.toString(),
        { status: "suspended", reason: "Confirmed account abuse report." }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    expect(update).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("allows another active administrator to suspend an admin and audits the serialized change", async () => {
    const session = mockTransaction();
    const accountAfterChange = {
      _id: targetId,
      email: "admin@example.org",
      displayName: "Target Admin",
      role: "platform_admin",
      status: "suspended",
      emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-02-01T00:00:00.000Z")
    };
    vi.spyOn(AccountModel, "findById")
      .mockReturnValueOnce(
        new QueryStub({
          _id: targetId,
          role: "platform_admin",
          status: "active",
          authVersion: 2
        }) as never
      )
      .mockReturnValueOnce(
        new QueryStub({
          _id: actorId,
          role: "platform_admin",
          status: "active"
        }) as never
      )
      .mockReturnValueOnce(new QueryStub(accountAfterChange) as never);
    const lock = vi.spyOn(
      PlatformAdminControlModel,
      "findOneAndUpdate"
    ).mockReturnValue(
      new QueryStub({ _id: "platform_admin_status", revision: 1 }) as never
    );
    const activeCount = vi.spyOn(AccountModel, "countDocuments").mockReturnValue(
      new QueryStub(2) as never
    );
    const update = vi.spyOn(AccountModel, "updateOne").mockReturnValue(
      new QueryStub({ modifiedCount: 1 }) as never
    );
    const audit = vi.spyOn(AdminAuditEventModel, "create").mockResolvedValue([
      { _id: new Types.ObjectId() }
    ] as never);

    const result = await changeAdminUserStatus(
      targetId.toString(),
      actorId.toString(),
      { status: "suspended", reason: "Compromised administrator account." }
    );

    expect(result.status).toBe("suspended");
    expect(lock).toHaveBeenCalledWith(
      { _id: "platform_admin_status" },
      { $inc: { revision: 1 } },
      expect.objectContaining({ session, upsert: true })
    );
    expect(activeCount).toHaveBeenCalledWith({
      role: "platform_admin",
      status: "active"
    });
    expect(update).toHaveBeenCalledWith(
      {
        _id: targetId,
        role: "platform_admin",
        status: "active",
        authVersion: 2
      },
      { $set: { status: "suspended" }, $inc: { authVersion: 1 } },
      expect.objectContaining({ session })
    );
    expect(audit).toHaveBeenCalledWith(
      [expect.objectContaining({
        actorAccountId: actorId,
        action: "account.suspended",
        targetId: targetId.toString(),
        reason: "Compromised administrator account."
      })],
      { session }
    );
  });

  it("fails closed if a Platform Admin suspension would leave no active administrator", async () => {
    const session = mockTransaction();
    vi.spyOn(AccountModel, "findById")
      .mockReturnValueOnce(
        new QueryStub({
          _id: targetId,
          role: "platform_admin",
          status: "active",
          authVersion: 2
        }) as never
      )
      .mockReturnValueOnce(
        new QueryStub({
          _id: actorId,
          role: "platform_admin",
          status: "active"
        }) as never
      );
    vi.spyOn(PlatformAdminControlModel, "findOneAndUpdate").mockReturnValue(
      new QueryStub({ _id: "platform_admin_status", revision: 1 }) as never
    );
    vi.spyOn(AccountModel, "countDocuments").mockReturnValue(
      new QueryStub(1) as never
    );
    const update = vi.spyOn(AccountModel, "updateOne");
    const audit = vi.spyOn(AdminAuditEventModel, "create");

    await expect(
      changeAdminUserStatus(
        targetId.toString(),
        actorId.toString(),
        { status: "suspended", reason: "Compromised administrator account." }
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });

    expect(update).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("keeps membership permission changes scoped to the path institution", async () => {
    mockTransaction();
    const institutionId = new Types.ObjectId();
    const membershipId = new Types.ObjectId();
    vi.spyOn(InstitutionModel, "findById").mockReturnValue(
      new QueryStub({ _id: institutionId, status: "approved" }) as never
    );
    const membershipLookup = vi.spyOn(
      InstitutionMembershipModel,
      "findOne"
    ).mockReturnValue(new QueryStub(null) as never);
    const update = vi.spyOn(InstitutionMembershipModel, "updateOne");
    const audit = vi.spyOn(AdminAuditEventModel, "create");

    await expect(
      changeInstitutionMembershipPermissions(
        institutionId.toString(),
        membershipId.toString(),
        actorId.toString(),
        {
          permissions: ["course.teach"],
          reason: "Restrict membership to approved teaching duties."
        }
      )
    ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });

    expect(membershipLookup).toHaveBeenCalledWith({
      _id: membershipId,
      institutionId
    });
    expect(update).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });
});

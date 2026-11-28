import mongoose, { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { PlatformAdminProvisioningEventModel } from "../../../src/modules/identity/models/platform-admin-provisioning-event.model.js";
import {
  provisionPlatformAdministrator
} from "../../../src/modules/identity/services/platform-admin-provisioning.service.js";

const initialDatabaseName = mongoose.connection.name;
const initialDatabaseNameDescriptor = Object.getOwnPropertyDescriptor(
  mongoose.connection,
  "name"
);
const initialDatabaseHost = mongoose.connection.host;
const initialDatabaseHostDescriptor = Object.getOwnPropertyDescriptor(
  mongoose.connection,
  "host"
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (initialDatabaseNameDescriptor) {
    Object.defineProperty(
      mongoose.connection,
      "name",
      initialDatabaseNameDescriptor
    );
  } else {
    Object.defineProperty(mongoose.connection, "name", {
      configurable: true,
      value: initialDatabaseName
    });
  }
  if (initialDatabaseHostDescriptor) {
    Object.defineProperty(
      mongoose.connection,
      "host",
      initialDatabaseHostDescriptor
    );
  } else {
    Object.defineProperty(mongoose.connection, "host", {
      configurable: true,
      value: initialDatabaseHost
    });
  }
});

describe("platform administrator provisioning", () => {
  function mockTargetDatabase(databaseName = "SkillBridge2") {
    Object.defineProperty(mongoose.connection, "name", {
      configurable: true,
      value: databaseName
    });
    Object.defineProperty(mongoose.connection, "host", {
      configurable: true,
      value: "127.0.0.1"
    });
  }

  it("atomically promotes only an active verified learner and records the operator audit", async () => {
    mockTargetDatabase();
    const accountId = new Types.ObjectId();
    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
      endSession: vi.fn(async () => {})
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    const accountUpdate = vi.spyOn(AccountModel, "findOneAndUpdate")
      .mockReturnValue({
        exec: async () => ({ _id: accountId })
      } as never);
    const auditCreate = vi.spyOn(PlatformAdminProvisioningEventModel, "create")
      .mockResolvedValue([] as never);

    await provisionPlatformAdministrator(
      "Admin@Example.org",
      "operator@host",
      "Approved bootstrap account",
      "SEC-1234",
      new Date("2026-11-26T06:00:00.000Z")
    );

    expect(accountUpdate).toHaveBeenCalledWith(
      {
        normalizedEmail: "admin@example.org",
        role: "learner",
        status: "active",
        authVersion: { $lt: Number.MAX_SAFE_INTEGER },
        emailVerifiedAt: {
          $type: "date",
          $lte: new Date("2026-11-26T06:00:00.000Z")
        }
      },
      {
        $set: { role: "platform_admin" },
        $inc: { authVersion: 1 }
      },
      expect.objectContaining({ new: true, session })
    );
    expect(auditCreate).toHaveBeenCalledWith(
      [{
        targetAccountId: accountId,
        operator: "operator@host",
        approvalReference: "SEC-1234",
        reason: "Approved bootstrap account",
        occurredAt: new Date("2026-11-26T06:00:00.000Z")
      }],
      { session }
    );
  });

  it("does not grant platform_admin to an unverified, pending, or non-learner account", async () => {
    mockTargetDatabase();
    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
      endSession: vi.fn(async () => {})
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    vi.spyOn(AccountModel, "findOneAndUpdate").mockReturnValue({
      exec: async () => null
    } as never);
    const auditCreate = vi.spyOn(PlatformAdminProvisioningEventModel, "create");

    await expect(
      provisionPlatformAdministrator(
        "learner@example.org",
        "operator@host",
        "Approved bootstrap account",
        "SEC-1234"
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it("allows an active unverified learner only under the explicitly enabled local-development bypass", async () => {
    mockTargetDatabase();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
      endSession: vi.fn(async () => {})
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    const accountUpdate = vi.spyOn(AccountModel, "findOneAndUpdate")
      .mockReturnValue({
        exec: async () => ({ _id: new Types.ObjectId() })
      } as never);
    vi.spyOn(PlatformAdminProvisioningEventModel, "create")
      .mockResolvedValue([] as never);

    await provisionPlatformAdministrator(
      "local-admin@example.org",
      "operator@host",
      "Approved local development administrator",
      "DEV-1234",
      new Date("2026-11-26T06:00:00.000Z"),
      true
    );

    expect(accountUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "learner",
        status: "active",
        $or: [
          { emailVerifiedAt: null },
          {
            emailVerifiedAt: {
              $type: "date",
              $lte: new Date("2026-11-26T06:00:00.000Z")
            }
          }
        ]
      }),
      expect.objectContaining({
        $set: { role: "platform_admin" },
        $inc: { authVersion: 1 }
      }),
      expect.anything()
    );
  });

  it("does not allow local unverified provisioning in production", async () => {
    mockTargetDatabase();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
      endSession: vi.fn(async () => {})
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    const accountUpdate = vi.spyOn(AccountModel, "findOneAndUpdate")
      .mockReturnValue({ exec: async () => null } as never);

    await expect(
      provisionPlatformAdministrator(
        "local-admin@example.org",
        "operator@host",
        "Approved local development administrator",
        "DEV-1234",
        new Date("2026-11-26T06:00:00.000Z"),
        true
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });

    expect(accountUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        emailVerifiedAt: {
          $type: "date",
          $lte: new Date("2026-11-26T06:00:00.000Z")
        }
      }),
      expect.anything(),
      expect.anything()
    );
  });

  it("rejects local unverified provisioning against a remote connection host", async () => {
    mockTargetDatabase();
    Object.defineProperty(mongoose.connection, "host", {
      configurable: true,
      value: "database.example.org"
    });
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    const startSession = vi.spyOn(mongoose, "startSession");

    await expect(
      provisionPlatformAdministrator(
        "local-admin@example.org",
        "operator@host",
        "Approved local development administrator",
        "DEV-1234",
        new Date("2026-11-26T06:00:00.000Z"),
        true
      )
    ).rejects.toThrow(/loopback MongoDB connection/);
    expect(startSession).not.toHaveBeenCalled();
  });

  it("rejects provisioning when the connected database is not SkillBridge2", async () => {
    mockTargetDatabase("another_database");
    const startSession = vi.spyOn(mongoose, "startSession");

    await expect(
      provisionPlatformAdministrator(
        "admin@example.org",
        "operator@host",
        "Approved bootstrap account",
        "SEC-1234"
      )
    ).rejects.toThrow("only on the existing SkillBridge2 database");

    expect(startSession).not.toHaveBeenCalled();
  });

  it("requires a meaningful reason and an approval reference", async () => {
    mockTargetDatabase();
    const startSession = vi.spyOn(mongoose, "startSession");

    await expect(
      provisionPlatformAdministrator(
        "admin@example.org",
        "operator@host",
        "approved",
        ""
      )
    ).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });

    expect(startSession).not.toHaveBeenCalled();
  });
});

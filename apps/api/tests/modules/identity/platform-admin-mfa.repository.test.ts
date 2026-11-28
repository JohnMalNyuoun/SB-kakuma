import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminAuditEventModel } from "../../../src/modules/admin/models/admin-audit-event.model.js";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import {
  completePlatformAdminMfaEnrollment,
  recordPlatformAdminMfaFailure,
  type PlatformAdminMfaAccount
} from "../../../src/modules/identity/repositories/platform-admin-mfa.repository.js";

const now = new Date("2026-11-25T10:00:00.000Z");
const account: PlatformAdminMfaAccount = {
  id: "65a1b2c3d4e5f67890123456",
  email: "admin@example.org",
  displayName: "Platform Admin",
  role: "platform_admin",
  status: "active",
  authVersion: 4,
  emailVerifiedAt: now,
  enabled: false,
  failedAttempts: 0,
  recoveryCodeHashes: []
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Platform Admin MFA persistence", () => {
  it("writes enrollment and its audit event in one transaction", async () => {
    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) =>
        callback()
      ),
      endSession: vi.fn(async () => {})
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    const accountUpdate = vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);
    const auditCreate = vi.spyOn(AdminAuditEventModel, "create")
      .mockResolvedValue([{ _id: "event" }] as never);

    await expect(
      completePlatformAdminMfaEnrollment({
        account,
        challengeId: "challenge-identifier-123456789012",
        now,
        step: 12,
        secretEncrypted: "v1.iv.tag.ciphertext",
        recoveryCodeHashes: ["a".repeat(64)]
      })
    ).resolves.toBe(true);

    expect(session.withTransaction).toHaveBeenCalledOnce();
    expect(accountUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: account.id,
        role: "platform_admin",
        status: "active",
        platformAdminMfaChallengeId: "challenge-identifier-123456789012"
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          platformAdminMfaEnabled: true,
          platformAdminMfaLastUsedStep: 12
        }),
        $inc: { authVersion: 1 }
      }),
      { session }
    );
    expect(auditCreate).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          actorAccountId: expect.any(mongoose.Types.ObjectId),
          action: "platform_admin.mfa_enrolled",
          targetType: "account",
          targetId: account.id,
          occurredAt: now
        })
      ],
      { session }
    );
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("atomically counts failed codes and starts a time-limited lockout at five", async () => {
    const update = vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);

    await recordPlatformAdminMfaFailure(
      account.id,
      "challenge-identifier-123456789012",
      now
    );

    const pipeline = Reflect.get(update.mock.calls[0] ?? [], 1);
    expect(pipeline).toEqual([
      expect.objectContaining({
        $set: expect.objectContaining({
          platformAdminMfaFailedAttempts: {
            $add: [
              { $ifNull: ["$platformAdminMfaFailedAttempts", 0] },
              1
            ]
          }
        })
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          platformAdminMfaLockedUntil: expect.objectContaining({
            $cond: [
              { $gte: ["$platformAdminMfaFailedAttempts", 5] },
              new Date(now.getTime() + 15 * 60 * 1000),
              "$platformAdminMfaLockedUntil"
            ]
          })
        })
      })
    ]);
  });
});

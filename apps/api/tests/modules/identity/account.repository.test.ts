import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import {
  activateLearnerAccountByVerificationToken,
  findAccountForAuthentication,
  renewLearnerEmailVerificationChallenge,
  savePublicLearnerAccount
} from "../../../src/modules/identity/repositories/account.repository.js";
import { afterEach, describe, expect, it, vi } from "vitest";

const accountInput = {
  email: "learner@example.org",
  displayName: "Learner",
  passwordHash: "$argon2id$v=19$m=65536,t=3,p=1$c2FsdA$ZGF0YQ"
};

describe("account repository", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("treats a normalized-email duplicate-key error as accepted registration", async () => {
    const duplicateEmailError = Object.assign(
      new Error("duplicate normalized email"),
      {
        code: 11000,
        keyPattern: { normalizedEmail: 1 }
      }
    );
    vi.spyOn(AccountModel.prototype, "save").mockRejectedValue(
      duplicateEmailError
    );

    await expect(savePublicLearnerAccount(accountInput)).resolves.toBe(false);
  });

  it("rethrows duplicate-key errors for unrelated indexes", async () => {
    const unrelatedDuplicateError = Object.assign(
      new Error("duplicate unrelated key"),
      {
        code: 11000,
        keyPattern: { externalId: 1 }
      }
    );
    vi.spyOn(AccountModel.prototype, "save").mockRejectedValue(
      unrelatedDuplicateError
    );

    await expect(savePublicLearnerAccount(accountInput)).rejects.toBe(
      unrelatedDuplicateError
    );
  });

  it("loads the persisted verification timestamp into the authenticated account record", async () => {
    const emailVerifiedAt = new Date("2025-01-01T00:00:00.000Z");
    const query = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue({
        _id: { toString: () => "65a1b2c3d4e5f67890123456" },
        email: "learner@example.org",
        displayName: "Learner",
        role: "learner",
        status: "active",
        authVersion: 4,
        emailVerifiedAt,
        platformAdminMfaEnabled: false
      })
    };
    const findById = vi.spyOn(AccountModel, "findById")
      .mockReturnValue(query as never);

    await expect(
      findAccountForAuthentication("65a1b2c3d4e5f67890123456")
    ).resolves.toEqual({
      id: "65a1b2c3d4e5f67890123456",
      email: "learner@example.org",
      displayName: "Learner",
      role: "learner",
      status: "active",
      authVersion: 4,
      emailVerifiedAt,
      platformAdminMfaEnabled: false
    });

    expect(findById).toHaveBeenCalledWith("65a1b2c3d4e5f67890123456");
    expect(query.select).toHaveBeenCalledWith(
      "_id email displayName role status authVersion emailVerifiedAt " +
        "+platformAdminMfaEnabled"
    );
  });

  it("activates only a matching pending email token and atomically revokes prior tokens", async () => {
    const now = new Date("2026-11-26T06:00:00.000Z");
    const updateOne = vi.spyOn(AccountModel, "updateOne")
      .mockReturnValueOnce({
        exec: async () => ({ modifiedCount: 1 })
      } as never);

    await expect(
      activateLearnerAccountByVerificationToken("a".repeat(64), now)
    ).resolves.toBe(true);

    expect(updateOne).toHaveBeenCalledWith(
      {
        emailVerificationTokenHash: "a".repeat(64),
        emailVerificationExpiresAt: { $gt: now },
        emailVerifiedAt: null,
        status: "pending_verification",
        authVersion: { $lt: Number.MAX_SAFE_INTEGER }
      },
      expect.objectContaining({
        $set: { emailVerifiedAt: now, status: "active" },
        $inc: { authVersion: 1 }
      })
    );
  });

  it("uses a database cooldown when renewing an existing pending verification", async () => {
    const sentAt = new Date("2026-11-26T06:00:00.000Z");
    const updateOne = vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);

    await expect(
      renewLearnerEmailVerificationChallenge(
        "65a1b2c3d4e5f67890123456",
        "b".repeat(64),
        new Date("2026-11-27T06:00:00.000Z"),
        sentAt
      )
    ).resolves.toBe(true);

    expect(updateOne).toHaveBeenCalledWith(
      {
        _id: "65a1b2c3d4e5f67890123456",
        emailVerifiedAt: null,
        status: "pending_verification",
        $or: [
          { emailVerificationLastSentAt: { $exists: false } },
          {
            emailVerificationLastSentAt: {
              $lte: new Date("2026-11-26T05:59:00.000Z")
            }
          }
        ]
      },
      {
        $set: {
          emailVerificationTokenHash: "b".repeat(64),
          emailVerificationExpiresAt: new Date("2026-11-27T06:00:00.000Z"),
          emailVerificationLastSentAt: sentAt
        }
      }
    );
  });

  it("normalizes an active legacy account to pending and revokes stale tokens on resend", async () => {
    const sentAt = new Date("2026-11-26T06:00:00.000Z");
    const updateOne = vi.spyOn(AccountModel, "updateOne")
      .mockReturnValueOnce({
        exec: async () => ({ modifiedCount: 0 })
      } as never)
      .mockReturnValueOnce({
        exec: async () => ({ modifiedCount: 1 })
      } as never);

    await expect(
      renewLearnerEmailVerificationChallenge(
        "65a1b2c3d4e5f67890123456",
        "c".repeat(64),
        new Date("2026-11-27T06:00:00.000Z"),
        sentAt
      )
    ).resolves.toBe(true);

    expect(updateOne).toHaveBeenNthCalledWith(
      2,
      {
        _id: "65a1b2c3d4e5f67890123456",
        emailVerifiedAt: null,
        status: "active",
        authVersion: { $lt: Number.MAX_SAFE_INTEGER },
        $or: [
          { emailVerificationLastSentAt: { $exists: false } },
          {
            emailVerificationLastSentAt: {
              $lte: new Date("2026-11-26T05:59:00.000Z")
            }
          }
        ]
      },
      {
        $set: {
          emailVerificationTokenHash: "c".repeat(64),
          emailVerificationExpiresAt: new Date("2026-11-27T06:00:00.000Z"),
          emailVerificationLastSentAt: sentAt,
          status: "pending_verification"
        },
        $inc: { authVersion: 1 }
      }
    );
  });
});

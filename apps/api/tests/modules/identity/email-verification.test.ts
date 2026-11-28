import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import {
  activateLearnerAccountByVerificationToken
} from "../../../src/modules/identity/repositories/account.repository.js";
import {
  createEmailVerificationResendService,
  createEmailVerificationService
} from "../../../src/modules/identity/services/email-verification.service.js";
import { createEmailVerificationLinkSender } from "../../../src/modules/identity/services/email-verification-link.sender.js";

describe("email verification", () => {
  it("activates only a pending account with a matching unexpired token and increments authVersion", async () => {
    const now = new Date("2026-11-26T06:00:00.000Z");
    const updateOne = vi.spyOn(AccountModel, "updateOne").mockReturnValue({
      exec: async () => ({ modifiedCount: 1 })
    } as never);
    const verify = createEmailVerificationService({
      activateAccount: activateLearnerAccountByVerificationToken,
      now: () => now
    });

    await verify("x".repeat(43));

    expect(updateOne).toHaveBeenCalledWith(
      {
        emailVerificationTokenHash: createHash("sha256")
          .update("x".repeat(43))
          .digest("hex"),
        emailVerificationExpiresAt: { $gt: now },
        emailVerifiedAt: null,
        status: "pending_verification",
        authVersion: { $lt: Number.MAX_SAFE_INTEGER }
      },
      {
        $set: { emailVerifiedAt: now, status: "active" },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpiresAt: 1,
          emailVerificationLastSentAt: 1
        },
        $inc: { authVersion: 1 }
      }
    );
  });

  it("rejects expired, reused, and unknown tokens without activating an account", async () => {
    const activateAccount = vi.fn(async () => false);
    const verify = createEmailVerificationService({
      activateAccount,
      now: () => new Date("2026-11-26T06:00:00.000Z")
    });

    await expect(verify("x".repeat(43))).rejects.toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR"
    });
    expect(activateAccount).toHaveBeenCalledOnce();
  });

  it("allows only one winner when verification requests race", async () => {
    let activated = false;
    const activateAccount = vi.fn(async () => {
      if (activated) {
        return false;
      }
      activated = true;
      return true;
    });
    const verify = createEmailVerificationService({
      activateAccount,
      now: () => new Date("2026-11-26T06:00:00.000Z")
    });

    const results = await Promise.allSettled([
      verify("x".repeat(43)),
      verify("x".repeat(43))
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(activateAccount).toHaveBeenCalledTimes(2);
  });

  it("renews a pending account challenge with a raw token sent only to the adapter", async () => {
    const sentAt = new Date("2026-11-26T06:00:00.000Z");
    const renewChallenge = vi.fn(async () => true);
    const sendVerificationEmail = vi.fn(async () => {});
    const resend = createEmailVerificationResendService({
      renewChallenge,
      sendVerificationEmail,
      now: () => sentAt,
      createToken: () => "y".repeat(43)
    });

    await resend({
      id: "65a1b2c3d4e5f67890123456",
      email: "learner@example.org",
      fullName: "Ada Learner"
    });

    expect(renewChallenge).toHaveBeenCalledWith(
      "65a1b2c3d4e5f67890123456",
      createHash("sha256").update("y".repeat(43)).digest("hex"),
      new Date("2026-11-27T06:00:00.000Z"),
      sentAt
    );
    expect(sendVerificationEmail).toHaveBeenCalledWith({
      email: "learner@example.org",
      displayName: "Ada Learner",
      token: "y".repeat(43),
      expiresAt: new Date("2026-11-27T06:00:00.000Z")
    });
  });

  it("does not deliver another verification message when the database cooldown blocks renewal", async () => {
    const sendVerificationEmail = vi.fn(async () => {});
    const resend = createEmailVerificationResendService({
      renewChallenge: async () => false,
      sendVerificationEmail,
      now: () => new Date("2026-11-26T06:00:00.000Z"),
      createToken: () => "z".repeat(43)
    });

    await expect(
      resend({
        id: "65a1b2c3d4e5f67890123456",
        email: "learner@example.org",
        fullName: "Ada Learner"
      })
    ).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("sends only one message when concurrent resends race through the cooldown", async () => {
    let renewed = false;
    const renewChallenge = vi.fn(async () => {
      if (renewed) {
        return false;
      }
      renewed = true;
      return true;
    });
    const sendVerificationEmail = vi.fn(async () => {});
    const resend = createEmailVerificationResendService({
      renewChallenge,
      sendVerificationEmail,
      now: () => new Date("2026-11-26T06:00:00.000Z"),
      createToken: () => "z".repeat(43)
    });
    const account = {
      id: "65a1b2c3d4e5f67890123456",
      email: "learner@example.org",
      fullName: "Ada Learner"
    };

    const results = await Promise.allSettled([resend(account), resend(account)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(sendVerificationEmail).toHaveBeenCalledOnce();
  });

  it("creates a verification link without invoking an email provider", async () => {
    const sendVerificationEmail = createEmailVerificationLinkSender(
      "https://demo.skillbridge.example"
    );
    const link = await sendVerificationEmail({
      email: "learner@demo.skillbridge.test",
      displayName: "Demo Learner",
      token: "single-use-demo-token",
      expiresAt: new Date("2026-11-27T06:00:00.000Z")
    });

    expect(link).toBe(
      "https://demo.skillbridge.example/verify-email?token=single-use-demo-token"
    );
  });
});

import { createHash, randomBytes } from "node:crypto";
import { HttpError } from "../../../middleware/errors.js";
import {
  activateLearnerAccountByVerificationToken,
  renewLearnerEmailVerificationChallenge
} from "../repositories/account.repository.js";
import type { EmailVerificationSender } from "./learner-registration.service.js";

export type ActivateLearnerAccount = (
  tokenHash: string,
  verifiedAt: Date
) => Promise<boolean>;

export interface EmailVerificationDependencies {
  activateAccount: ActivateLearnerAccount;
  now: () => Date;
}

export function createEmailVerificationService(
  dependencies: EmailVerificationDependencies
): (token: string) => Promise<void> {
  return async (token) => {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const verifiedAt = dependencies.now();
    const activated = await dependencies.activateAccount(tokenHash, verifiedAt);

    if (!activated) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "The verification token is invalid or expired."
      );
    }
  };
}

export const verifyLearnerEmail = createEmailVerificationService({
  activateAccount: activateLearnerAccountByVerificationToken,
  now: () => new Date()
});

export interface EmailVerificationResendDependencies {
  renewChallenge: (
    accountId: string,
    tokenHash: string,
    expiresAt: Date,
    sentAt: Date
  ) => Promise<boolean>;
  sendVerificationEmail?: EmailVerificationSender;
  now: () => Date;
  createToken: () => string;
}

export function createEmailVerificationResendService(
  dependencies: EmailVerificationResendDependencies
): (
  account: { id: string; email: string; fullName: string }
) => Promise<string | void> {
  return async (account) => {
    if (!dependencies.sendVerificationEmail) {
      throw new HttpError(
        503,
        "SERVICE_UNAVAILABLE",
        "Email verification delivery is not configured."
      );
    }

    const sentAt = dependencies.now();
    const expiresAt = new Date(sentAt.getTime() + 24 * 60 * 60 * 1000);
    const token = dependencies.createToken();
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const renewed = await dependencies.renewChallenge(
      account.id,
      tokenHash,
      expiresAt,
      sentAt
    );

    if (!renewed) {
      throw new HttpError(
        409,
        "CONFLICT",
        "The account is not eligible for another verification email yet."
      );
    }

    try {
      return await dependencies.sendVerificationEmail({
        email: account.email,
        displayName: account.fullName,
        token,
        expiresAt
      });
    } catch {
      throw new HttpError(
        503,
        "SERVICE_UNAVAILABLE",
        "Email verification could not be delivered."
      );
    }
  };
}

export const resendLearnerVerificationEmail =
  createEmailVerificationResendService({
    renewChallenge: renewLearnerEmailVerificationChallenge,
    now: () => new Date(),
    createToken: () => randomBytes(32).toString("base64url")
  });

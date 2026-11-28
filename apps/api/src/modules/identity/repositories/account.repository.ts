import type { AccountRole, AccountStatus } from "@skillbridge/shared";
import { AccountModel } from "../models/account.model.js";
import {
  createPublicLearnerAccount,
  createPublicInstructorAccount,
  type PublicInstructorAccountInput,
  type PublicLearnerAccountInput
} from "../services/account.factory.js";

export interface LoginCredentialRecord {
  id: string;
  email: string;
  displayName: string;
  role: AccountRole;
  status: AccountStatus;
  authVersion: number;
  passwordHash: string;
}

export interface AuthenticatedAccountRecord {
  id: string;
  email: string;
  displayName: string;
  role: AccountRole;
  status: AccountStatus;
  authVersion: unknown;
  emailVerifiedAt: unknown;
  platformAdminMfaEnabled?: boolean;
}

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

export async function savePublicLearnerAccount(
  input: PublicLearnerAccountInput
): Promise<boolean> {
  const account = createPublicLearnerAccount(input);

  try {
    await account.save();
    return true;
  } catch (error: unknown) {
    if (isDuplicateNormalizedEmailError(error)) {
      return false;
    }

    throw error;
  }
}

export async function savePublicInstructorAccount(
  input: PublicInstructorAccountInput
): Promise<boolean> {
  const account = createPublicInstructorAccount(input);

  try {
    await account.save();
    return true;
  } catch (error: unknown) {
    if (isDuplicateNormalizedEmailError(error)) {
      return false;
    }

    throw error;
  }
}

export async function activateLearnerAccountByVerificationToken(
  tokenHash: string,
  verifiedAt: Date
): Promise<boolean> {
  const result = await AccountModel.updateOne(
    {
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: verifiedAt },
      emailVerifiedAt: null,
      status: "pending_verification",
      authVersion: { $lt: Number.MAX_SAFE_INTEGER }
    },
    {
      $set: {
        emailVerifiedAt: verifiedAt,
        status: "active"
      },
      $unset: {
        emailVerificationTokenHash: 1,
        emailVerificationExpiresAt: 1,
        emailVerificationLastSentAt: 1
      },
      $inc: { authVersion: 1 }
    }
  ).exec();

  return result.modifiedCount === 1;
}

export async function renewLearnerEmailVerificationChallenge(
  accountId: string,
  tokenHash: string,
  expiresAt: Date,
  sentAt: Date
): Promise<boolean> {
  if (!/^[a-f\d]{24}$/i.test(accountId)) {
    return false;
  }

  const cooldownEndsAt = new Date(sentAt.getTime() - 60 * 1000);
  const cooldown = {
    $or: [
      { emailVerificationLastSentAt: { $exists: false } },
      { emailVerificationLastSentAt: { $lte: cooldownEndsAt } }
    ]
  };
  const challenge = {
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpiresAt: expiresAt,
    emailVerificationLastSentAt: sentAt
  };
  const pendingResult = await AccountModel.updateOne(
    {
      _id: accountId,
      emailVerifiedAt: null,
      status: "pending_verification",
      ...cooldown
    },
    {
      $set: challenge
    }
  ).exec();

  if (pendingResult.modifiedCount === 1) {
    return true;
  }

  const legacyActiveResult = await AccountModel.updateOne(
    {
      _id: accountId,
      emailVerifiedAt: null,
      status: "active",
      authVersion: { $lt: Number.MAX_SAFE_INTEGER },
      ...cooldown
    },
    {
      $set: {
        ...challenge,
        status: "pending_verification"
      },
      $inc: { authVersion: 1 }
    }
  ).exec();

  return legacyActiveResult.modifiedCount === 1;
}

export async function findAccountForLogin(
  normalizedEmail: string
): Promise<LoginCredentialRecord | null> {
  const account = await AccountModel.findOne({ normalizedEmail })
    .select("_id email displayName role status authVersion +passwordHash")
    .lean()
    .exec();

  if (!account) {
    return null;
  }

  return {
    id: account._id.toString(),
    email: account.email,
    displayName: account.displayName,
    role: account.role,
    status: account.status,
    authVersion: account.authVersion,
    passwordHash: account.passwordHash
  };
}

export async function findAccountForAuthentication(
  accountId: string
): Promise<AuthenticatedAccountRecord | null> {
  if (!/^[a-f\d]{24}$/i.test(accountId)) {
    return null;
  }

  const account = await AccountModel.findById(accountId)
    .select(
      "_id email displayName role status authVersion emailVerifiedAt " +
        "+platformAdminMfaEnabled"
    )
    .lean()
    .exec();

  if (!account) {
    return null;
  }

  return {
    id: account._id.toString(),
    email: account.email,
    displayName: account.displayName,
    role: account.role,
    status: account.status,
    authVersion: account.authVersion,
    emailVerifiedAt: account.emailVerifiedAt,
    platformAdminMfaEnabled: account.platformAdminMfaEnabled === true
  };
}

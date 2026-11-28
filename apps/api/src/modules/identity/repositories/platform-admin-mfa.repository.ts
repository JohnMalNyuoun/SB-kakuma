import mongoose from "mongoose";
import { AdminAuditEventModel } from "../../admin/models/admin-audit-event.model.js";
import { AccountModel } from "../models/account.model.js";

export interface PlatformAdminMfaAccount {
  id: string;
  email: string;
  displayName: string;
  role: string;
  status: string;
  authVersion: number;
  emailVerifiedAt: Date | null;
  enabled: boolean;
  secretEncrypted?: string;
  pendingSecretEncrypted?: string;
  challengeId?: string;
  challengeExpiresAt?: Date;
  failedAttempts: number;
  lockedUntil?: Date;
  recoveryCodeHashes: string[];
  lastUsedStep?: number;
}

export interface PlatformAdminMfaChallenge {
  accountId: string;
  authVersion: number;
  challengeId: string;
  expiresAt: Date;
  now: Date;
  failedAttempts: number;
  pendingSecretEncrypted?: string;
}

export async function findPlatformAdminMfaAccount(
  accountId: string
): Promise<PlatformAdminMfaAccount | null> {
  if (!/^[a-f\d]{24}$/i.test(accountId)) {
    return null;
  }

  const account = await AccountModel.findById(accountId)
    .select(
      "_id email displayName role status authVersion emailVerifiedAt " +
        "+platformAdminMfaEnabled +platformAdminMfaSecretEncrypted " +
        "+platformAdminMfaPendingSecretEncrypted +platformAdminMfaChallengeId " +
        "+platformAdminMfaChallengeExpiresAt +platformAdminMfaFailedAttempts " +
        "+platformAdminMfaRecoveryCodeHashes +platformAdminMfaLastUsedStep " +
        "+platformAdminMfaLockedUntil"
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
    enabled: account.platformAdminMfaEnabled === true,
    ...(account.platformAdminMfaSecretEncrypted
      ? { secretEncrypted: account.platformAdminMfaSecretEncrypted }
      : {}),
    ...(account.platformAdminMfaPendingSecretEncrypted
      ? { pendingSecretEncrypted: account.platformAdminMfaPendingSecretEncrypted }
      : {}),
    ...(account.platformAdminMfaChallengeId
      ? { challengeId: account.platformAdminMfaChallengeId }
      : {}),
    ...(account.platformAdminMfaChallengeExpiresAt
      ? { challengeExpiresAt: account.platformAdminMfaChallengeExpiresAt }
      : {}),
    failedAttempts: account.platformAdminMfaFailedAttempts ?? 0,
    ...(account.platformAdminMfaLockedUntil
      ? { lockedUntil: account.platformAdminMfaLockedUntil }
      : {}),
    recoveryCodeHashes: account.platformAdminMfaRecoveryCodeHashes ?? [],
    ...(typeof account.platformAdminMfaLastUsedStep === "number"
      ? { lastUsedStep: account.platformAdminMfaLastUsedStep }
      : {})
  };
}

export async function beginPlatformAdminMfaChallenge(
  challenge: PlatformAdminMfaChallenge,
  isSetup: boolean,
  resetFailures: boolean
): Promise<boolean> {
  const result = await AccountModel.updateOne(
    {
      _id: challenge.accountId,
      role: "platform_admin",
      status: "active",
      authVersion: challenge.authVersion,
      $and: [
        {
          $or: [
            { platformAdminMfaLockedUntil: { $exists: false } },
            { platformAdminMfaLockedUntil: { $lte: challenge.now } }
          ]
        },
        ...(resetFailures
          ? []
          : [
              {
                $or: [
                  { platformAdminMfaFailedAttempts: { $exists: false } },
                  { platformAdminMfaFailedAttempts: { $lt: 5 } }
                ]
              }
            ])
      ],
      ...(isSetup
        ? { platformAdminMfaEnabled: { $ne: true } }
        : { platformAdminMfaEnabled: true })
    },
    {
      $set: {
        platformAdminMfaChallengeId: challenge.challengeId,
        platformAdminMfaChallengeExpiresAt: challenge.expiresAt,
        platformAdminMfaFailedAttempts: resetFailures
          ? 0
          : challenge.failedAttempts,
        ...(resetFailures ? { platformAdminMfaLockedUntil: null } : {}),
        ...(isSetup
          ? {
              platformAdminMfaPendingSecretEncrypted:
                challenge.pendingSecretEncrypted
            }
          : {})
      }
    }
  ).exec();
  return result.modifiedCount === 1;
}

export async function recordPlatformAdminMfaFailure(
  accountId: string,
  challengeId: string,
  now: Date
): Promise<void> {
  await AccountModel.updateOne(
    {
      _id: accountId,
      role: "platform_admin",
      status: "active",
      platformAdminMfaChallengeId: challengeId,
      platformAdminMfaChallengeExpiresAt: { $gt: now },
      $and: [
        {
          $or: [
            { platformAdminMfaFailedAttempts: { $exists: false } },
            { platformAdminMfaFailedAttempts: { $lt: 5 } }
          ]
        },
        {
          $or: [
            { platformAdminMfaLockedUntil: { $exists: false } },
            { platformAdminMfaLockedUntil: { $lte: now } }
          ]
        }
      ]
    },
    [
      {
        $set: {
          platformAdminMfaFailedAttempts: {
            $add: [
              { $ifNull: ["$platformAdminMfaFailedAttempts", 0] },
              1
            ]
          }
        }
      },
      {
        $set: {
          platformAdminMfaLockedUntil: {
            $cond: [
              { $gte: ["$platformAdminMfaFailedAttempts", 5] },
              new Date(now.getTime() + 15 * 60 * 1000),
              "$platformAdminMfaLockedUntil"
            ]
          },
          platformAdminMfaChallengeId: {
            $cond: [
              { $gte: ["$platformAdminMfaFailedAttempts", 5] },
              null,
              "$platformAdminMfaChallengeId"
            ]
          },
          platformAdminMfaChallengeExpiresAt: {
            $cond: [
              { $gte: ["$platformAdminMfaFailedAttempts", 5] },
              null,
              "$platformAdminMfaChallengeExpiresAt"
            ]
          }
        }
      }
    ]
  ).exec();
}

function isStepAvailable(step: number): Record<string, unknown> {
  return {
    $or: [
      { platformAdminMfaLastUsedStep: { $exists: false } },
      { platformAdminMfaLastUsedStep: { $lt: step } }
    ]
  };
}

export async function completePlatformAdminMfaEnrollment(input: {
  account: PlatformAdminMfaAccount;
  challengeId: string;
  now: Date;
  step: number;
  secretEncrypted: string;
  recoveryCodeHashes: string[];
}): Promise<boolean> {
  const session = await mongoose.startSession();
  try {
    let completed = false;
    await session.withTransaction(async () => {
      const result = await AccountModel.updateOne(
        {
          _id: input.account.id,
          role: "platform_admin",
          status: "active",
          authVersion: {
            $eq: input.account.authVersion,
            $lt: Number.MAX_SAFE_INTEGER
          },
          platformAdminMfaEnabled: { $ne: true },
          platformAdminMfaChallengeId: input.challengeId,
          platformAdminMfaChallengeExpiresAt: { $gt: input.now },
          platformAdminMfaFailedAttempts: { $lt: 5 },
          platformAdminMfaPendingSecretEncrypted: input.secretEncrypted,
          ...isStepAvailable(input.step)
        },
        {
          $set: {
            platformAdminMfaEnabled: true,
            platformAdminMfaSecretEncrypted: input.secretEncrypted,
            platformAdminMfaRecoveryCodeHashes: input.recoveryCodeHashes,
            platformAdminMfaLastUsedStep: input.step,
            platformAdminMfaChallengeId: null,
            platformAdminMfaChallengeExpiresAt: null,
            platformAdminMfaFailedAttempts: 0,
            platformAdminMfaLockedUntil: null
          },
          $unset: {
            platformAdminMfaPendingSecretEncrypted: 1
          },
          $inc: { authVersion: 1 }
        },
        { session }
      ).exec();
      if (result.modifiedCount !== 1) {
        return;
      }

      await AdminAuditEventModel.create(
        [
          {
            actorAccountId: new mongoose.Types.ObjectId(input.account.id),
            action: "platform_admin.mfa_enrolled",
            targetType: "account",
            targetId: input.account.id,
            occurredAt: input.now
          }
        ],
        { session }
      );
      completed = true;
    });
    return completed;
  } finally {
    await session.endSession();
  }
}

export async function completePlatformAdminMfaLogin(input: {
  account: PlatformAdminMfaAccount;
  challengeId: string;
  now: Date;
  step?: number;
  recoveryCodeHash?: string;
}): Promise<boolean> {
  if (input.step === undefined && !input.recoveryCodeHash) {
    return false;
  }

  const filter = {
    _id: input.account.id,
    role: "platform_admin",
    status: "active",
    authVersion: input.account.authVersion,
    platformAdminMfaEnabled: true,
    platformAdminMfaChallengeId: input.challengeId,
    platformAdminMfaChallengeExpiresAt: { $gt: input.now },
    platformAdminMfaFailedAttempts: { $lt: 5 },
    ...(input.step !== undefined ? isStepAvailable(input.step) : {}),
    ...(input.recoveryCodeHash
      ? { platformAdminMfaRecoveryCodeHashes: input.recoveryCodeHash }
      : {})
  };
  const update = {
    $set: {
      platformAdminMfaChallengeId: null,
      platformAdminMfaChallengeExpiresAt: null,
      platformAdminMfaFailedAttempts: 0,
      platformAdminMfaLockedUntil: null,
      ...(input.step !== undefined
        ? { platformAdminMfaLastUsedStep: input.step }
        : {})
    },
    ...(input.recoveryCodeHash
      ? { $pull: { platformAdminMfaRecoveryCodeHashes: input.recoveryCodeHash } }
      : {})
  };

  if (input.recoveryCodeHash) {
    const session = await mongoose.startSession();
    try {
      let completed = false;
      await session.withTransaction(async () => {
        const result = await AccountModel.updateOne(filter, update, {
          session
        }).exec();
        if (result.modifiedCount !== 1) {
          return;
        }
        await AdminAuditEventModel.create(
          [
            {
              actorAccountId: new mongoose.Types.ObjectId(input.account.id),
              action: "platform_admin.mfa_recovery_used",
              targetType: "account",
              targetId: input.account.id,
              occurredAt: input.now
            }
          ],
          { session }
        );
        completed = true;
      });
      return completed;
    } finally {
      await session.endSession();
    }
  }

  const result = await AccountModel.updateOne(filter, update).exec();
  return result.modifiedCount === 1;
}

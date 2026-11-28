import mongoose from "mongoose";
import {
  assertMongoHostIsLoopback,
  assertSkillBridgeDatabaseName
} from "../../../config/env.js";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../models/account.model.js";
import { PlatformAdminProvisioningEventModel } from "../models/platform-admin-provisioning-event.model.js";
import { normalizeEmail } from "../utils/normalize-email.js";

export async function provisionPlatformAdministrator(
  email: string,
  operator: string,
  reason: string,
  approvalReference: string,
  occurredAt: Date = new Date(),
  allowUnverifiedLocalDevelopment = false
): Promise<void> {
  assertSkillBridgeDatabaseName(mongoose.connection.name);
  const normalizedEmail = normalizeEmail(email);
  const normalizedOperator = operator.trim();
  const normalizedReason = reason.trim();
  const normalizedApprovalReference = approvalReference.trim();
  const localUnverifiedProvisioningAllowed =
    allowUnverifiedLocalDevelopment &&
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS === "true";
  if (localUnverifiedProvisioningAllowed) {
    assertMongoHostIsLoopback(mongoose.connection.host);
  }

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !normalizedEmail ||
    normalizedOperator.length === 0 ||
    normalizedOperator.length > 200 ||
    normalizedReason.length < 20 ||
    normalizedReason.length > 1000 ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]{2,99}$/.test(
      normalizedApprovalReference
    )
  ) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Platform administrator provisioning input is invalid."
    );
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const account = await AccountModel.findOneAndUpdate(
        {
          normalizedEmail,
          role: "learner",
          status: "active",
          ...(localUnverifiedProvisioningAllowed
            ? {
                $or: [
                  { emailVerifiedAt: null },
                  {
                    emailVerifiedAt: {
                      $type: "date",
                      $lte: occurredAt
                    }
                  }
                ]
              }
            : {
                emailVerifiedAt: {
                  $type: "date" as const,
                  $lte: occurredAt
                }
              }),
          authVersion: { $lt: Number.MAX_SAFE_INTEGER }
        },
        {
          $set: { role: "platform_admin" },
          $inc: { authVersion: 1 }
        },
        { new: true, session }
      ).exec();

      if (!account) {
        throw new HttpError(
          409,
          "CONFLICT",
          "The target account is not an eligible active learner."
        );
      }

      await PlatformAdminProvisioningEventModel.create(
        [{
          targetAccountId: account._id,
          operator: normalizedOperator,
          approvalReference: normalizedApprovalReference,
          reason: normalizedReason,
          occurredAt
        }],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
}

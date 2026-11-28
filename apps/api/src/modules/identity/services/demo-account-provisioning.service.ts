import mongoose from "mongoose";
import {
  ACCOUNT_ROLES,
  INSTITUTION_SCOPED_PERMISSIONS,
  type AccountRole
} from "@skillbridge/shared";
import { InstitutionMembershipModel } from "../../membership/models/institution-membership.model.js";
import { InstitutionModel } from "../../institutions/models/institution.model.js";
import { AccountModel } from "../models/account.model.js";
import { PlatformAdminProvisioningEventModel } from "../models/platform-admin-provisioning-event.model.js";
import { DEMO_INSTITUTION_NAME } from "./demo-seed.service.js";

export const DEMO_ACCOUNT_INSTITUTION_NAME = DEMO_INSTITUTION_NAME;

export interface DemoAccountProvisioningInput {
  email: string;
  displayName: string;
  passwordHash: string;
  role: AccountRole;
  operator: string;
  platformAdminReason?: string;
  now?: Date;
}

export interface DemoAccountProvisioningResult {
  id: string;
  email: string;
  role: AccountRole;
}

export class DemoAccountProvisioningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoAccountProvisioningError";
  }
}

function validateInput(input: DemoAccountProvisioningInput): {
  email: string;
  displayName: string;
  operator: string;
  reason?: string;
} {
  const email = input.email.trim();
  const displayName = input.displayName.trim();
  const operator = input.operator.trim();
  const reason = input.platformAdminReason?.trim();

  if (
    !ACCOUNT_ROLES.includes(input.role) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 320 ||
    displayName.length < 1 ||
    displayName.length > 100 ||
    !input.passwordHash.startsWith("$argon2id$")
  ) {
    throw new DemoAccountProvisioningError(
      "Account details are invalid; check the role, email, name, and password."
    );
  }

  if (
    input.role === "platform_admin" &&
    (operator.length < 1 ||
      operator.length > 200 ||
      !reason ||
      reason.length < 5 ||
      reason.length > 1000)
  ) {
    throw new DemoAccountProvisioningError(
      "Platform administrator creation requires an operator and a 5-1000 character audit reason."
    );
  }

  return {
    email,
    displayName,
    operator,
    ...(reason ? { reason } : {})
  };
}

export async function provisionDemoAccount(
  input: DemoAccountProvisioningInput
): Promise<DemoAccountProvisioningResult> {
  const validated = validateInput(input);
  const now = input.now ?? new Date();
  const session = await mongoose.startSession();
  let createdAccount: DemoAccountProvisioningResult | undefined;

  try {
    await session.withTransaction(async () => {
      const [account] = await AccountModel.create(
        [
          {
            email: validated.email,
            displayName: validated.displayName,
            passwordHash: input.passwordHash,
            role: input.role,
            status: "active",
            authVersion: 0,
            emailVerifiedAt: now,
            passwordChangedAt: null
          }
        ],
        { session }
      );

      if (!account) {
        throw new Error("Demo account creation returned no account.");
      }

      if (input.role === "institution_admin") {
        const institutions = await InstitutionModel.find({
          displayName: DEMO_ACCOUNT_INSTITUTION_NAME
        })
          .limit(2)
          .session(session)
          .exec();

        if (institutions.length > 1) {
          throw new DemoAccountProvisioningError(
            "Multiple SkillBridge Demo Institute records exist; resolve the duplicate before creating an institution administrator."
          );
        }

        let institution = institutions[0];
        if (!institution) {
          institution = new InstitutionModel({
            displayName: DEMO_ACCOUNT_INSTITUTION_NAME,
            status: "approved"
          });
          await institution.save({ session });
        } else if (institution.status !== "approved") {
          throw new DemoAccountProvisioningError(
            "SkillBridge Demo Institute must be approved before adding an institution administrator."
          );
        }

        await InstitutionMembershipModel.create(
          [
            {
              accountId: account._id,
              institutionId: institution._id,
              status: "active",
              permissions: [...INSTITUTION_SCOPED_PERMISSIONS]
            }
          ],
          { session }
        );
      }

      if (input.role === "platform_admin") {
        if (!validated.reason) {
          throw new DemoAccountProvisioningError(
            "Platform administrator creation requires an audit reason."
          );
        }
        await PlatformAdminProvisioningEventModel.create(
          [
            {
              targetAccountId: account._id,
              operator: validated.operator,
              reason: validated.reason,
              occurredAt: now
            }
          ],
          { session }
        );
      }

      createdAccount = {
        id: account._id.toString(),
        email: account.email,
        role: account.role
      };
    });
  } finally {
    await session.endSession();
  }

  if (!createdAccount) {
    throw new Error("Demo account transaction completed without an account.");
  }

  return createdAccount;
}

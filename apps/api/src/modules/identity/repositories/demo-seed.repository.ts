import { AccountModel } from "../models/account.model.js";
import { InstitutionModel } from "../../institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../membership/models/institution-membership.model.js";
import { normalizeEmail } from "../utils/normalize-email.js";
import type { DemoSeedStore } from "../services/demo-seed.service.js";

export const demoSeedStore: DemoSeedStore = {
  async findAccount(email) {
    const account = await AccountModel.findOne({
      normalizedEmail: normalizeEmail(email)
    })
      .select("_id role status emailVerifiedAt")
      .exec();
    return account
      ? {
          id: account._id.toString(),
          role: account.role,
          status: account.status,
          emailVerifiedAt: account.emailVerifiedAt
        }
      : null;
  },

  async createAccount(input) {
    const account = await AccountModel.create(input);
    return {
      id: account._id.toString(),
      role: account.role,
      status: account.status,
      emailVerifiedAt: account.emailVerifiedAt
    };
  },

  async findInstitutionsByName(displayName) {
    const institutions = await InstitutionModel.find({ displayName })
      .limit(2)
      .exec();
    return institutions.map((institution) => ({
      id: institution._id.toString(),
      status: institution.status
    }));
  },

  async createInstitution(displayName) {
    const institution = await InstitutionModel.create({
      displayName,
      status: "approved"
    });
    return {
      id: institution._id.toString(),
      status: institution.status
    };
  },

  async findMembership(accountId, institutionId) {
    const membership = await InstitutionMembershipModel.findOne({
      accountId,
      institutionId
    }).exec();
    return membership
      ? {
          status: membership.status,
          permissions: membership.permissions
        }
      : null;
  },

  async createMembership(input) {
    await InstitutionMembershipModel.create(input);
  }
};

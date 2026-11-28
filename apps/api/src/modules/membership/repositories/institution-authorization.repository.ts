import type {
  InstitutionMembershipStatus,
  InstitutionScopedPermission,
  InstitutionStatus
} from "@skillbridge/shared";
import { InstitutionModel } from "../../institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../models/institution-membership.model.js";

export interface InstitutionAuthorizationContext {
  institutionStatus: InstitutionStatus;
  membershipStatus: InstitutionMembershipStatus;
  permissions: InstitutionScopedPermission[];
}

const objectIdPattern = /^[a-f\d]{24}$/i;

export async function findInstitutionAuthorizationContext(
  accountId: string,
  institutionId: string
): Promise<InstitutionAuthorizationContext | null> {
  if (
    !objectIdPattern.test(accountId) ||
    !objectIdPattern.test(institutionId)
  ) {
    return null;
  }

  const [membership, institution] = await Promise.all([
    InstitutionMembershipModel.findOne({ accountId, institutionId })
      .select("status permissions")
      .lean()
      .exec(),
    InstitutionModel.findById(institutionId)
      .select("status")
      .lean()
      .exec()
  ]);

  if (!membership || !institution) {
    return null;
  }

  return {
    institutionStatus: institution.status,
    membershipStatus: membership.status,
    permissions: membership.permissions
  };
}

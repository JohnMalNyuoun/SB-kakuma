import type { InstitutionWorkspaceRecord } from "@skillbridge/shared";
import { Types } from "mongoose";
import { InstitutionMembershipModel } from "../../membership/models/institution-membership.model.js";
import { InstitutionModel } from "../models/institution.model.js";

export async function listAccountInstitutions(
  accountId: string
): Promise<InstitutionWorkspaceRecord[]> {
  const memberships = await InstitutionMembershipModel.find({
    accountId: new Types.ObjectId(accountId),
    status: "active"
  })
    .sort({ createdAt: 1, _id: 1 })
    .limit(50)
    .lean()
    .exec();
  if (memberships.length === 0) {
    return [];
  }
  const institutions = await InstitutionModel.find({
    _id: { $in: memberships.map((membership) => membership.institutionId) },
    status: "approved"
  })
    .select(
      "displayName status institutionType registrationIdentifier location website description contactPhone"
    )
    .lean()
    .exec();
  const byId = new Map(
    institutions.map((institution) => [
      institution._id.toString(),
      institution
    ])
  );
  return memberships.flatMap((membership) => {
    const institution = byId.get(membership.institutionId.toString());
    if (!institution) {
      return [];
    }
    return [
      {
        id: institution._id.toString(),
        displayName: institution.displayName,
        status: institution.status,
        permissions: membership.permissions,
        ...(institution.institutionType
          ? { institutionType: institution.institutionType }
          : {}),
        ...(institution.registrationIdentifier
          ? { registrationIdentifier: institution.registrationIdentifier }
          : {}),
        ...(institution.location ? { location: institution.location } : {}),
        ...(institution.website ? { website: institution.website } : {}),
        ...(institution.description
          ? { description: institution.description }
          : {}),
        ...(institution.contactPhone
          ? { contactPhone: institution.contactPhone }
          : {})
      }
    ];
  });
}

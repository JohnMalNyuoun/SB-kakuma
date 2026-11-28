import type {
  AdminInstitutionStatusChangeRequest,
  AdminMembershipPermissionsRequest,
  AdminSettingsRecord,
  AdminSettingsUpdateRequest,
  AdminStatusChangeRequest,
  AdminUserRecord
} from "@skillbridge/shared";
import mongoose, { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../../identity/models/account.model.js";
import { CourseModel } from "../../courses/models/course.model.js";
import { InstitutionModel } from "../../institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../membership/models/institution-membership.model.js";
import { AdminAuditEventModel } from "../models/admin-audit-event.model.js";
import { PlatformAdminControlModel } from "../models/platform-admin-control.model.js";
import { PlatformSettingsModel } from "../models/platform-settings.model.js";
import { getAdminSettings, getAdminUser } from "./admin-query.service.js";

function notFound(message: string): HttpError {
  return new HttpError(404, "NOT_FOUND", message);
}

function conflict(message: string): HttpError {
  return new HttpError(409, "CONFLICT", message);
}

function requireObjectId(value: string, message: string): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value)) {
    throw notFound(message);
  }
  return new Types.ObjectId(value);
}

async function serializePlatformAdminStatusChange(
  session: mongoose.ClientSession
): Promise<void> {
  const control = await PlatformAdminControlModel.findOneAndUpdate(
    { _id: "platform_admin_status" },
    { $inc: { revision: 1 } },
    {
      upsert: true,
      new: true,
      session
    }
  )
    .maxTimeMS(3000)
    .exec();
  if (!control) {
    throw new Error("Platform Admin status lock could not be acquired.");
  }
}

export async function changeAdminUserStatus(
  accountId: string,
  actorAccountId: string,
  input: AdminStatusChangeRequest,
  now: () => Date = () => new Date()
): Promise<AdminUserRecord> {
  const targetId = requireObjectId(accountId, "Account was not found.");
  const actorId = requireObjectId(actorAccountId, "Administrator was not found.");
  if (targetId.equals(actorId)) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Administrators cannot suspend or reactivate their own account."
    );
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const target = await AccountModel.findById(targetId)
        .select("_id role status authVersion")
        .session(session)
        .exec();
      if (!target) {
        throw notFound("Account was not found.");
      }
      if (target.status !== "active" && target.status !== "suspended") {
        throw conflict(
          "Only active or suspended accounts can be changed through user management."
        );
      }
      const actor = await AccountModel.findById(actorId)
        .select("_id role status")
        .session(session)
        .exec();
      if (
        !actor ||
        actor.role !== "platform_admin" ||
        actor.status !== "active"
      ) {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "An active Platform Admin is required to change account status."
        );
      }
      if (target.status === input.status) {
        throw conflict("The account already has the requested status.");
      }
      if (target.role === "platform_admin") {
        await serializePlatformAdminStatusChange(session);
        if (target.status === "active" && input.status === "suspended") {
          const activeAdministrators = await AccountModel.countDocuments({
            role: "platform_admin",
            status: "active"
          })
            .session(session)
            .maxTimeMS(3000)
            .exec();
          if (activeAdministrators <= 1) {
            throw conflict(
              "Another active Platform Admin must remain available."
            );
          }
        }
      }
      if (target.authVersion >= Number.MAX_SAFE_INTEGER) {
        throw conflict("The account authentication version cannot be advanced.");
      }

      const occurredAt = now();
      const result = await AccountModel.updateOne(
        {
          _id: targetId,
          role: target.role,
          status: target.status,
          authVersion: target.authVersion
        },
        {
          $set: { status: input.status },
          $inc: { authVersion: 1 }
        },
        { session, runValidators: true }
      ).exec();
      if (result.modifiedCount !== 1) {
        throw conflict("The account changed before the status update was saved.");
      }

      await AdminAuditEventModel.create(
        [{
          actorAccountId: actorId,
          action:
            input.status === "suspended"
              ? "account.suspended"
              : "account.reactivated",
          targetType: "account",
          targetId: accountId,
          occurredAt,
          reason: input.reason
        }],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
  return getAdminUser(accountId);
}

export async function changeAdminInstitutionStatus(
  institutionId: string,
  actorAccountId: string,
  input: AdminInstitutionStatusChangeRequest,
  now: () => Date = () => new Date()
): Promise<void> {
  const targetId = requireObjectId(institutionId, "Institution was not found.");
  const actorId = requireObjectId(actorAccountId, "Administrator was not found.");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const institution = await InstitutionModel.findById(targetId)
        .select("_id status")
        .session(session)
        .exec();
      if (!institution) {
        throw notFound("Institution was not found.");
      }
      if (
        institution.status !== "approved" &&
        institution.status !== "suspended"
      ) {
        throw conflict(
          "Only approved or suspended institutions can be changed through institution management."
        );
      }
      if (institution.status === input.status) {
        throw conflict("The institution already has the requested status.");
      }
      const occurredAt = now();
      const result = await InstitutionModel.updateOne(
        { _id: targetId, status: institution.status },
        { $set: { status: input.status } },
        { session, runValidators: true }
      ).exec();
      if (result.modifiedCount !== 1) {
        throw conflict("The institution changed before the update was saved.");
      }
      await AdminAuditEventModel.create(
        [{
          actorAccountId: actorId,
          action:
            input.status === "suspended"
              ? "institution.suspended"
              : "institution.reactivated",
          targetType: "institution",
          targetId: institutionId,
          occurredAt,
          reason: input.reason
        }],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
}

export async function changeInstitutionMembershipPermissions(
  institutionId: string,
  membershipId: string,
  actorAccountId: string,
  input: AdminMembershipPermissionsRequest,
  now: () => Date = () => new Date()
): Promise<void> {
  const institutionObjectId = requireObjectId(
    institutionId,
    "Institution membership was not found."
  );
  const membershipObjectId = requireObjectId(
    membershipId,
    "Institution membership was not found."
  );
  const actorId = requireObjectId(actorAccountId, "Administrator was not found.");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const institution = await InstitutionModel.findById(institutionObjectId)
        .select("_id status")
        .session(session)
        .exec();
      const membership = await InstitutionMembershipModel.findOne({
        _id: membershipObjectId,
        institutionId: institutionObjectId
      })
        .select("_id permissions")
        .session(session)
        .exec();
      if (!institution || !membership) {
        throw notFound("Institution membership was not found.");
      }
      if (institution.status !== "approved") {
        throw conflict("Membership permissions require an approved institution.");
      }
      const occurredAt = now();
      const result = await InstitutionMembershipModel.updateOne(
        {
          _id: membershipObjectId,
          institutionId: institutionObjectId
        },
        { $set: { permissions: input.permissions } },
        { session, runValidators: true }
      ).exec();
      if (result.modifiedCount !== 1) {
        throw conflict("The institution membership changed before saving.");
      }
      await AdminAuditEventModel.create(
        [{
          actorAccountId: actorId,
          action: "membership.permissions_changed",
          targetType: "membership",
          targetId: membershipId,
          occurredAt,
          reason: input.reason
        }],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
}

export async function updatePlatformSettings(
  actorAccountId: string,
  input: AdminSettingsUpdateRequest,
  now: () => Date = () => new Date()
): Promise<AdminSettingsRecord> {
  const actorId = requireObjectId(actorAccountId, "Administrator was not found.");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [usedCategories, usedLevels] = await Promise.all([
        CourseModel.distinct("category").session(session).exec(),
        CourseModel.distinct("level").session(session).exec()
      ]);
      const categories = new Set(
        input.categories.map((value) => value.toLocaleLowerCase())
      );
      const levels = new Set(
        input.learningLevels.map((value) => value.toLocaleLowerCase())
      );
      const removesUsedCategory = usedCategories.some(
        (value) => !categories.has(String(value).toLocaleLowerCase())
      );
      const removesUsedLevel = usedLevels.some(
        (value) => !levels.has(String(value).toLocaleLowerCase())
      );
      if (removesUsedCategory || removesUsedLevel) {
        throw conflict(
          "Settings cannot remove a category or learning level used by an existing course."
        );
      }

      const occurredAt = now();
      const settings = await PlatformSettingsModel.findOneAndUpdate(
        { key: "global" },
        {
          $set: {
            categories: input.categories,
            learningLevels: input.learningLevels,
            updatedBy: actorId
          }
        },
        {
          new: true,
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
          session
        }
      ).exec();
      if (!settings) {
        throw new Error("Platform settings update returned no document.");
      }
      await AdminAuditEventModel.create(
        [{
          actorAccountId: actorId,
          action: "platform_settings.updated",
          targetType: "platform_settings",
          targetId: "global",
          occurredAt,
          reason: input.reason
        }],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
  return getAdminSettings();
}

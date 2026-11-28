import type {
  AccountProfileRecord,
  CurrentUserAccount,
  InstructorProfileUpdate
} from "@skillbridge/shared";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../../identity/models/account.model.js";
import {
  hashPassword,
  verifyPassword
} from "../../identity/services/password-hasher.js";

function currentUserAccount(account: {
  _id: { toString: () => string };
  email: string;
  displayName: string;
  role: CurrentUserAccount["role"];
  status: CurrentUserAccount["status"];
  emailVerifiedAt: Date | null;
}): CurrentUserAccount {
  return {
    id: account._id.toString(),
    email: account.email,
    fullName: account.displayName,
    role: account.role,
    status: account.status,
    emailVerified: account.emailVerifiedAt instanceof Date
  };
}

export async function updateLearnerProfile(
  accountId: string,
  fullName: string
): Promise<CurrentUserAccount> {
  const account = await AccountModel.findOneAndUpdate(
    {
      _id: accountId,
      role: "learner",
      status: { $in: ["active", "pending_verification"] }
    },
    { $set: { displayName: fullName.trim() } },
    { new: true, runValidators: true }
  )
    .select("_id email displayName role status emailVerifiedAt")
    .exec();
  if (!account) {
    throw new HttpError(404, "NOT_FOUND", "Learner profile was not found.");
  }
  return currentUserAccount(account);
}

function accountProfileRecord(account: {
  _id: { toString: () => string };
  email: string;
  displayName: string;
  role: CurrentUserAccount["role"];
  status: CurrentUserAccount["status"];
  emailVerifiedAt: Date | null;
  professionalTitle?: string;
  biography?: string;
  teachingExperience?: string;
  teachingSubjects?: string[];
}): AccountProfileRecord {
  return {
    ...currentUserAccount(account),
    ...(account.role === "instructor"
      ? {
          professionalTitle: account.professionalTitle ?? "",
          biography: account.biography ?? "",
          teachingExperience: account.teachingExperience ?? "",
          teachingSubjects: account.teachingSubjects ?? []
        }
      : {})
  };
}

export async function getAccountProfile(
  accountId: string,
  role: CurrentUserAccount["role"]
): Promise<AccountProfileRecord> {
  const account = await AccountModel.findOne({
    _id: accountId,
    role,
    status: { $in: ["active", "pending_verification"] }
  })
    .select(
      "_id email displayName role status emailVerifiedAt professionalTitle biography teachingExperience teachingSubjects"
    )
    .exec();
  if (!account) {
    throw new HttpError(404, "NOT_FOUND", "Account profile was not found.");
  }
  return accountProfileRecord(account);
}

export async function updateInstructorProfile(
  accountId: string,
  input: InstructorProfileUpdate
): Promise<AccountProfileRecord> {
  const account = await AccountModel.findOneAndUpdate(
    {
      _id: accountId,
      role: "instructor",
      status: { $in: ["active", "pending_verification"] }
    },
    {
      $set: {
        displayName: input.fullName.trim(),
        professionalTitle: input.professionalTitle.trim(),
        biography: input.biography.trim(),
        teachingExperience: input.teachingExperience?.trim() ?? "",
        teachingSubjects: input.teachingSubjects.map((subject) => subject.trim())
      }
    },
    { new: true, runValidators: true }
  )
    .select(
      "_id email displayName role status emailVerifiedAt professionalTitle biography teachingExperience teachingSubjects"
    )
    .exec();
  if (!account) {
    throw new HttpError(404, "NOT_FOUND", "Instructor profile was not found.");
  }
  return accountProfileRecord(account);
}

export async function changeLearnerPassword(
  accountId: string,
  currentPassword: string,
  newPassword: string,
  now: () => Date = () => new Date()
): Promise<void> {
  const account = await AccountModel.findOne({
    _id: accountId,
    role: { $in: ["learner", "instructor"] },
    status: { $in: ["active", "pending_verification"] }
  })
    .select("+passwordHash authVersion")
    .exec();
  if (!account) {
    throw new HttpError(404, "NOT_FOUND", "Learner account was not found.");
  }
  if (!(await verifyPassword(account.passwordHash, currentPassword))) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Current password is incorrect."
    );
  }
  if (
    typeof account.authVersion !== "number" ||
    !Number.isSafeInteger(account.authVersion) ||
    account.authVersion >= Number.MAX_SAFE_INTEGER
  ) {
    throw new HttpError(
      409,
      "CONFLICT",
      "Password cannot be changed for this account right now."
    );
  }

  const passwordHash = await hashPassword(newPassword);
  const result = await AccountModel.updateOne(
    {
      _id: account._id,
      role: { $in: ["learner", "instructor"] },
      status: { $in: ["active", "pending_verification"] },
      passwordHash: account.passwordHash,
      authVersion: account.authVersion
    },
    {
      $set: {
        passwordHash,
        passwordChangedAt: now()
      },
      $inc: { authVersion: 1 }
    },
    { runValidators: true }
  ).exec();
  if (result.modifiedCount !== 1) {
    throw new HttpError(
      409,
      "CONFLICT",
      "Account credentials changed; sign in again and retry."
    );
  }
}

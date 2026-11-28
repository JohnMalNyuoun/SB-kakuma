import { AccountModel, type AccountDocument } from "../models/account.model.js";

interface PublicLearnerAccountInputBase {
  email: string;
  displayName: string;
  passwordHash: string;
}

export interface PublicInstructorAccountInputBase
  extends PublicLearnerAccountInputBase {
  professionalTitle: string;
  biography: string;
  teachingExperience?: string;
  teachingSubjects: string[];
}

export type PublicLearnerAccountInput = PublicLearnerAccountInputBase;

export type PublicInstructorAccountInput = PublicInstructorAccountInputBase;

export type PublicInstitutionAccountInput = PublicLearnerAccountInputBase;

export function createPublicLearnerAccount(
  input: PublicLearnerAccountInput
): AccountDocument {
  return new AccountModel({
    email: input.email,
    displayName: input.displayName,
    passwordHash: input.passwordHash,
    role: "learner",
    status: "active",
    authVersion: 0,
    emailVerifiedAt: null,
    passwordChangedAt: null
  });
}

export function createPublicInstructorAccount(
  input: PublicInstructorAccountInput
): AccountDocument {
  return new AccountModel({
    email: input.email,
    displayName: input.displayName,
    passwordHash: input.passwordHash,
    role: "instructor",
    status: "active",
    authVersion: 0,
    emailVerifiedAt: null,
    professionalTitle: input.professionalTitle,
    biography: input.biography,
    ...(input.teachingExperience
      ? { teachingExperience: input.teachingExperience }
      : {}),
    teachingSubjects: input.teachingSubjects,
    passwordChangedAt: null
  });
}

export function createPublicInstitutionAccount(
  input: PublicInstitutionAccountInput
): AccountDocument {
  return new AccountModel({
    email: input.email,
    displayName: input.displayName,
    passwordHash: input.passwordHash,
    role: "institution_admin",
    status: "active",
    authVersion: 0,
    emailVerifiedAt: null,
    passwordChangedAt: null
  });
}

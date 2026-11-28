import type { InstructorRegistrationRequest } from "@skillbridge/shared";
import {
  savePublicInstructorAccount
} from "../repositories/account.repository.js";
import type { PublicInstructorAccountInput } from "./account.factory.js";
import type { PasswordHasher } from "./learner-registration.service.js";
import { hashPassword } from "./password-hasher.js";

export type RegisterInstructor = (
  input: InstructorRegistrationRequest
) => Promise<void>;

export type InstructorAccountPersister = (
  input: PublicInstructorAccountInput
) => Promise<boolean | void>;

export interface InstructorRegistrationDependencies {
  hashPassword: PasswordHasher;
  persistInstructor: InstructorAccountPersister;
}

export function createInstructorRegistrationService(
  dependencies: InstructorRegistrationDependencies
): RegisterInstructor {
  return async (input) => {
    const profile = {
      email: input.email,
      displayName: input.fullName,
      professionalTitle: input.professionalTitle,
      biography: input.biography,
      ...(input.teachingExperience
        ? { teachingExperience: input.teachingExperience }
        : {}),
      teachingSubjects: input.teachingSubjects
    };

    const passwordHash = await dependencies.hashPassword(input.password);
    await dependencies.persistInstructor({
      ...profile,
      passwordHash
    });
  };
}

export const registerInstructor = createInstructorRegistrationService({
  hashPassword,
  persistInstructor: savePublicInstructorAccount
});

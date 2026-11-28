import type {
  InstitutionApplicationRequest,
  InstitutionRegistrationRequest,
  InstitutionWorkspaceRecord
} from "@skillbridge/shared";
import { HttpError } from "../../../middleware/errors.js";
import {
  persistNewInstitutionAccount,
  registerInstitutionForLearner as persistInstitutionForLearner
} from "../repositories/institution-registration.repository.js";
import { hashPassword } from "./password-hasher.js";
import type { PasswordHasher } from "./learner-registration.service.js";

type PersistNewInstitutionInput = Omit<
  InstitutionRegistrationRequest,
  "password"
> & { passwordHash: string };

export type RegisterInstitution = (
  input: InstitutionRegistrationRequest
) => Promise<void>;

export interface InstitutionRegistrationDependencies {
  hashPassword: PasswordHasher;
  persistInstitution: (
    input: PersistNewInstitutionInput
  ) => Promise<boolean | void>;
}

export function createInstitutionRegistrationService(
  dependencies: InstitutionRegistrationDependencies
): RegisterInstitution {
  return async (input) => {
    const passwordHash = await dependencies.hashPassword(input.password);
    await dependencies.persistInstitution({
      ...input,
      passwordHash
    });
  };
}

export const registerInstitution = createInstitutionRegistrationService({
  hashPassword,
  persistInstitution: persistNewInstitutionAccount
});

export async function registerInstitutionForExistingLearner(
  accountId: string,
  input: InstitutionApplicationRequest
): Promise<InstitutionWorkspaceRecord> {
  const workspace = await persistInstitutionForLearner(accountId, input);
  if (!workspace) {
    throw new HttpError(
      409,
      "CONFLICT",
      "This account cannot be converted to an institution account. Sign in again and check its current role."
    );
  }
  return workspace;
}

export type InstitutionWorkspaceRegistrar = (
  accountId: string,
  input: InstitutionApplicationRequest
) => Promise<InstitutionWorkspaceRecord>;
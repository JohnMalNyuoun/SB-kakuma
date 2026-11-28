import type {
  AccountStatus,
  LoginRequest,
  LoginAccount
} from "@skillbridge/shared";
import { ACCOUNT_ROLES } from "@skillbridge/shared";
import { HttpError } from "../../../middleware/errors.js";
import {
  findAccountForLogin,
  type LoginCredentialRecord
} from "../repositories/account.repository.js";
import { normalizeEmail } from "../utils/normalize-email.js";
import {
  DUMMY_PASSWORD_HASH,
  verifyPassword
} from "./password-hasher.js";

export type LoginAccountFinder = (
  normalizedEmail: string
) => Promise<LoginCredentialRecord | null>;

export type PasswordVerifier = (
  passwordHash: string,
  password: string
) => Promise<boolean>;

export interface LoginServiceDependencies {
  findAccount: LoginAccountFinder;
  verifyPassword: PasswordVerifier;
  dummyPasswordHash: string;
}

export interface VerifiedLogin {
  account: LoginAccount;
  authVersion: number;
}

export type Login = (input: LoginRequest) => Promise<VerifiedLogin>;

function isLoginAllowedStatus(status: AccountStatus): boolean {
  return status === "pending_verification" || status === "active";
}

function createInvalidCredentialsError(): HttpError {
  return new HttpError(401, "UNAUTHORIZED", "Invalid email or password.");
}

export function createLoginService(
  dependencies: LoginServiceDependencies
): Login {
  return async (input) => {
    const account = await dependencies.findAccount(
      normalizeEmail(input.email)
    );
    const passwordMatches = await dependencies.verifyPassword(
      account?.passwordHash ?? dependencies.dummyPasswordHash,
      input.password
    );

    if (
      !account ||
      !passwordMatches ||
      !isLoginAllowedStatus(account.status)
    ) {
      throw createInvalidCredentialsError();
    }

    if (
      !ACCOUNT_ROLES.includes(account.role) ||
      account.id.length === 0
    ) {
      throw new Error("Stored account identity data is invalid.");
    }

    return {
      account: {
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: account.role,
        status: account.status
      },
      authVersion: account.authVersion
    };
  };
}

export const login = createLoginService({
  findAccount: findAccountForLogin,
  verifyPassword,
  dummyPasswordHash: DUMMY_PASSWORD_HASH
});

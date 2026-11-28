import type { LoginAccount } from "@skillbridge/shared";
import { ACCOUNT_ROLES } from "@skillbridge/shared";
import type { RequestHandler } from "express";
import type { AccessTokenVerifier } from "../modules/identity/services/access-token-verification.service.js";
import type { AuthenticatedAccountRecord } from "../modules/identity/repositories/account.repository.js";
import { HttpError } from "./errors.js";

declare module "express-serve-static-core" {
  interface Request {
    authenticatedUser?: AuthenticatedUserContext;
  }
}

export interface AuthenticatedUserContext extends LoginAccount {
  emailVerifiedAt: unknown;
}

export type AuthenticatedAccountFinder = (
  accountId: string
) => Promise<AuthenticatedAccountRecord | null>;

export interface AuthenticationMiddlewareDependencies {
  verifyAccessToken: AccessTokenVerifier | undefined;
  findAccount: AuthenticatedAccountFinder;
  isDatabaseConnected: () => boolean;
}

function unauthorized(): HttpError {
  return new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
}

function serviceUnavailable(): HttpError {
  return new HttpError(
    503,
    "SERVICE_UNAVAILABLE",
    "Authentication is temporarily unavailable."
  );
}

function isAllowedAccount(
  account: AuthenticatedAccountRecord
): boolean {
  return (
    ACCOUNT_ROLES.includes(account.role) &&
    (account.role !== "platform_admin" ||
      account.platformAdminMfaEnabled === true) &&
    typeof account.authVersion === "number" &&
    Number.isSafeInteger(account.authVersion) &&
    account.authVersion >= 0 &&
    (account.status === "active" ||
      account.status === "pending_verification")
  );
}

export function createAuthenticationMiddleware(
  dependencies: AuthenticationMiddlewareDependencies
): RequestHandler {
  return async (request, _response, next) => {
    const authorization = request.get("authorization");
    const bearerMatch =
      typeof authorization === "string"
        ? /^Bearer ([^\s]+)$/i.exec(authorization)
        : null;

    if (!bearerMatch?.[1]) {
      next(unauthorized());
      return;
    }

    if (!dependencies.verifyAccessToken) {
      next(serviceUnavailable());
      return;
    }

    let claims;
    try {
      claims = await dependencies.verifyAccessToken(bearerMatch[1]);
    } catch {
      next(unauthorized());
      return;
    }

    if (!dependencies.isDatabaseConnected()) {
      next(serviceUnavailable());
      return;
    }

    let account: AuthenticatedAccountRecord | null;
    try {
      account = await dependencies.findAccount(claims.subject);
    } catch {
      next(serviceUnavailable());
      return;
    }

    if (
      !account ||
      !isAllowedAccount(account) ||
      account.role !== claims.role ||
      account.authVersion !== claims.authVersion
    ) {
      next(unauthorized());
      return;
    }

    request.authenticatedUser = {
      id: account.id,
      email: account.email,
      fullName: account.displayName,
      role: account.role,
      status: account.status,
      emailVerifiedAt: account.emailVerifiedAt
    };
    next();
  };
}

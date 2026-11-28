import { ACCOUNT_ROLES } from "@skillbridge/shared";
import type { AccountRole } from "@skillbridge/shared";
import type { Request, RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import type { AuthenticatedUserContext } from "../../../middleware/authentication.js";

export function hasPersistedEmailVerification(
  emailVerifiedAt: unknown
): boolean {
  return (
    emailVerifiedAt instanceof Date &&
    Number.isFinite(emailVerifiedAt.getTime()) &&
    emailVerifiedAt.getTime() <= Date.now()
  );
}

export function getAuthenticatedUser(
  request: Request
): AuthenticatedUserContext | undefined {
  const user = request.authenticatedUser;

  if (
    !user ||
    typeof user.id !== "string" ||
    user.id.length === 0 ||
    !ACCOUNT_ROLES.includes(user.role) ||
    (user.status !== "active" &&
      user.status !== "pending_verification")
  ) {
    return undefined;
  }

  return user;
}

function unauthorized(): HttpError {
  return new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
}

function forbidden(): HttpError {
  return new HttpError(403, "FORBIDDEN", "Access is forbidden.");
}

export function requireAuthentication(): RequestHandler {
  return (request, _response, next) => {
    if (!getAuthenticatedUser(request)) {
      next(unauthorized());
      return;
    }

    next();
  };
}

export function requireAnyRole(
  ...allowedRoles: readonly AccountRole[]
): RequestHandler {
  return (request, _response, next) => {
    const user = getAuthenticatedUser(request);

    if (!user) {
      next(unauthorized());
      return;
    }

    if (!allowedRoles.includes(user.role)) {
      next(forbidden());
      return;
    }

    next();
  };
}

export function requireRole(role: AccountRole): RequestHandler {
  return requireAnyRole(role);
}


import type { InstitutionScopedPermission } from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import {
  findInstitutionAuthorizationContext,
  type InstitutionAuthorizationContext
} from "../../membership/repositories/institution-authorization.repository.js";
import {
  getAuthenticatedUser
} from "./identity-authorization.js";

export type FindInstitutionAuthorizationContext = (
  accountId: string,
  institutionId: string
) => Promise<InstitutionAuthorizationContext | null>;

export interface InstitutionPermissionPolicyDependencies {
  findAuthorizationContext?: FindInstitutionAuthorizationContext;
  allowUnverifiedLocalDevelopment?: boolean;
}

function unauthorized(): HttpError {
  return new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
}

function forbidden(): HttpError {
  return new HttpError(403, "FORBIDDEN", "Access is forbidden.");
}

function serviceUnavailable(): HttpError {
  return new HttpError(
    503,
    "SERVICE_UNAVAILABLE",
    "Authorization is temporarily unavailable."
  );
}

export function requireInstitutionPermission(
  permission: InstitutionScopedPermission,
  dependencies: InstitutionPermissionPolicyDependencies = {}
): RequestHandler {
  const findAuthorizationContext =
    dependencies.findAuthorizationContext ??
    findInstitutionAuthorizationContext;

  return async (request, _response, next) => {
    const user = getAuthenticatedUser(request);
    if (!user) {
      next(unauthorized());
      return;
    }

    if (user.status !== "active" && user.status !== "pending_verification") {
      next(unauthorized());
      return;
    }

    const institutionId = request.params.institutionId;
    if (typeof institutionId !== "string" || institutionId.length === 0) {
      next(forbidden());
      return;
    }

    let authorizationContext: InstitutionAuthorizationContext | null;
    try {
      authorizationContext = await findAuthorizationContext(
        user.id,
        institutionId
      );
    } catch {
      next(serviceUnavailable());
      return;
    }

    if (
      !authorizationContext ||
      authorizationContext.institutionStatus !== "approved" ||
      authorizationContext.membershipStatus !== "active" ||
      !Array.isArray(authorizationContext.permissions) ||
      !authorizationContext.permissions.includes(permission)
    ) {
      next(forbidden());
      return;
    }

    next();
  };
}

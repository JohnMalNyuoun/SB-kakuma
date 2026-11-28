import type {
  InstitutionWorkspaceRecord
} from "@skillbridge/shared";
import { Router, type Request, type RequestHandler } from "express";
import type {
  AuthenticatedAccountFinder,
  AuthenticatedUserContext
} from "../../../middleware/authentication.js";
import { createAuthenticationMiddleware } from "../../../middleware/authentication.js";
import { createAuthenticationReadinessMiddleware } from "../../../middleware/authenticationReadiness.js";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import {
  requireAnyRole,
  requireRole
} from "../../authorization/policies/identity-authorization.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import {
  registerInstitutionForExistingLearner,
  type InstitutionWorkspaceRegistrar
} from "../../identity/services/institution-registration.service.js";
import { institutionApplicationSchema } from "../../applications/validators/application.schema.js";
import { listAccountInstitutions } from "../services/institution-workspace.service.js";

export interface InstitutionWorkspaceServices {
  list: (accountId: string) => Promise<InstitutionWorkspaceRecord[]>;
  register?: InstitutionWorkspaceRegistrar;
}

export interface InstitutionRouteAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  isTransactionSupportReady?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
}

function currentAccount(request: Request): AuthenticatedUserContext {
  const account = request.authenticatedUser;
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function listHandler(services: InstitutionWorkspaceServices): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    response.status(200).json({
      success: true,
      data: await services.list(account.id),
      meta: createApiMeta(response)
    });
  };
}

function registerHandler(
  register: InstitutionWorkspaceRegistrar
): RequestHandler {
  return async (request, response) => {
    const result = institutionApplicationSchema.safeParse(request.body);
    if (!result.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Institution details are invalid.",
        {
          fields: result.error.issues.map((issue) => ({
            field: issue.path.length ? issue.path.map(String).join(".") : "body",
            message: issue.message,
            code: issue.code
          }))
        }
      );
    }

    const account = currentAccount(request);
    const workspace = await register(account.id, result.data);
    response.status(201).json({
      success: true,
      data: workspace,
      meta: createApiMeta(response)
    });
  };
}

export function createInstitutionRouter(
  authentication: InstitutionRouteAuthentication,
  services: InstitutionWorkspaceServices = {
    list: listAccountInstitutions
  }
): Router {
  const router = Router();
  const isDatabaseConnected =
    authentication.isDatabaseConnected ?? (() => false);
  router.use(
    createAuthenticationReadinessMiddleware(
      authentication.authenticationEnabled ?? false,
      authentication.isAuthenticationMigrationReady
    ),
    createAuthenticationMiddleware({
      verifyAccessToken: authentication.verifyAccessToken,
      findAccount: authentication.findAuthenticatedAccount ?? (async () => null),
      isDatabaseConnected
    })
  );
  router.post(
    "/register",
    requireRole("learner"),
    (_request, _response, next) => {
      if (!(authentication.isTransactionSupportReady ?? (() => false))()) {
        next(
          new HttpError(
            503,
            "SERVICE_UNAVAILABLE",
            "Institution registration is unavailable because database transaction support has not been verified."
          )
        );
        return;
      }
      next();
    },
    registerHandler(
      services.register ?? registerInstitutionForExistingLearner
    )
  );
  router.get(
    "/me",
    requireAnyRole("instructor", "institution_admin"),
    listHandler(services)
  );
  return router;
}

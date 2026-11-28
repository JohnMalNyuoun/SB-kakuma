import type { CertificateRecord } from "@skillbridge/shared";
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
  requireRole
} from "../../authorization/policies/identity-authorization.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import {
  findCertificateForVerification,
  listLearnerCertificates
} from "../services/certificate.service.js";

export interface CertificateRouteServices {
  list: (learnerAccountId: string) => Promise<CertificateRecord[]>;
  verify: (verificationId: string) => Promise<CertificateRecord | null>;
}

export interface CertificateRouteAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  localDevelopmentEmailVerificationBypass?: boolean;
}

const defaultServices: CertificateRouteServices = {
  list: listLearnerCertificates,
  verify: findCertificateForVerification
};

function currentAccount(request: Request): AuthenticatedUserContext {
  const account = request.authenticatedUser;
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function createListHandler(services: CertificateRouteServices): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    response.status(200).json({
      success: true,
      data: await services.list(account.id),
      meta: createApiMeta(response)
    });
  };
}

function createVerificationHandler(
  services: CertificateRouteServices
): RequestHandler {
  return async (request, response) => {
    const verificationId = request.params.verificationId;
    if (typeof verificationId !== "string") {
      throw new HttpError(404, "NOT_FOUND", "Certificate was not found.");
    }
    const certificate = await services.verify(verificationId);
    if (!certificate) {
      throw new HttpError(404, "NOT_FOUND", "Certificate was not found.");
    }
    response.status(200).json({
      success: true,
      data: certificate,
      meta: createApiMeta(response)
    });
  };
}

export function createCertificateRouter(
  authentication: CertificateRouteAuthentication,
  services: CertificateRouteServices = defaultServices
): Router {
  const router = Router();
  const isDatabaseConnected =
    authentication.isDatabaseConnected ?? (() => false);
  const authenticate = createAuthenticationMiddleware({
    verifyAccessToken: authentication.verifyAccessToken,
    findAccount: authentication.findAuthenticatedAccount ?? (async () => null),
    isDatabaseConnected
  });

  router.get(
    "/verify/:verificationId",
    createVerificationHandler(services)
  );
  router.use(
    createAuthenticationReadinessMiddleware(
      authentication.authenticationEnabled ?? false,
      authentication.isAuthenticationMigrationReady
    ),
    authenticate,
    requireRole("learner")
  );
  router.get("/me", createListHandler(services));
  return router;
}

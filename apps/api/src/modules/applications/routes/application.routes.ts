import { Router } from "express";
import { HttpError } from "../../../middleware/errors.js";
import {
  createAuthenticationMiddleware,
  type AuthenticatedAccountFinder
} from "../../../middleware/authentication.js";
import { createAuthenticationReadinessMiddleware } from "../../../middleware/authenticationReadiness.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import type {
  ApplicationDecisionRequest,
  ApplicationKind,
  ApplicationStatusRecord,
  InstitutionApplicationRequest,
  InstructorApplicationRequest
} from "@skillbridge/shared";
import type { AdminApplicationRecord } from "@skillbridge/shared";
import {
  requireRole
} from "../../authorization/policies/identity-authorization.js";
import { findAccountForAuthentication } from "../../identity/repositories/account.repository.js";
import {
  createApplicationDecisionController,
  createInstructorApplicationController,
  createOwnApplicationsController,
  createPendingApplicationsController
} from "../controllers/application.controller.js";
import {
  decideApplication,
  listOwnApplications,
  listPendingApplications,
  submitInstitutionApplication,
  submitInstructorApplication
} from "../services/application.service.js";

export interface ApplicationRouteServices {
  submitInstructor: (
    accountId: string,
    input: InstructorApplicationRequest
  ) => Promise<ApplicationStatusRecord>;
  submitInstitution: (
    accountId: string,
    input: InstitutionApplicationRequest
  ) => Promise<ApplicationStatusRecord>;
  listOwn: (accountId: string) => Promise<ApplicationStatusRecord[]>;
  listPending: (
    kind?: ApplicationKind
  ) => Promise<AdminApplicationRecord[]>;
  decide: (
    applicationId: string,
    reviewerAccountId: string,
    input: ApplicationDecisionRequest
  ) => Promise<ApplicationStatusRecord>;
}

const defaultApplicationServices: ApplicationRouteServices = {
  submitInstructor: submitInstructorApplication,
  submitInstitution: submitInstitutionApplication,
  listOwn: listOwnApplications,
  listPending: listPendingApplications,
  decide: (applicationId, reviewerAccountId, input) =>
    decideApplication(
      applicationId,
      reviewerAccountId,
      input,
      undefined
    )
};

export function createApplicationRouter(
  verifyAccessToken: AccessTokenVerifier | undefined,
  authenticationEnabled = false,
  isAuthenticationMigrationReady: (() => boolean) | undefined = () => false,
  isDatabaseConnected: () => boolean = () => false,
  findAuthenticatedAccount: AuthenticatedAccountFinder = findAccountForAuthentication,
  services: ApplicationRouteServices = defaultApplicationServices,
  _localDevelopmentEmailVerificationBypass = false,
  isTransactionSupportReady: () => boolean = () => false
): Router {
  const router = Router();
  const readiness = createAuthenticationReadinessMiddleware(
    authenticationEnabled,
    isAuthenticationMigrationReady
  );
  const authenticate = createAuthenticationMiddleware({
    verifyAccessToken,
    isDatabaseConnected,
    findAccount: findAuthenticatedAccount
  });
  router.use(readiness);
  router.use(authenticate);
  router.post(
    "/instructor",
    requireRole("learner"),
    createInstructorApplicationController(services.submitInstructor)
  );
  router.post(
    "/institution",
    requireRole("learner"),
    (_request, _response, next) => {
      next(
        new HttpError(
          409,
          "CONFLICT",
          "Institution registration now grants access immediately. Use the institution registration endpoint instead."
        )
      );
    }
  );
  router.get(
    "/me",
    createOwnApplicationsController(services.listOwn)
  );
  router.get(
    "/admin",
    requireRole("platform_admin"),
    createPendingApplicationsController(services.listPending)
  );
  router.post(
    "/admin/:applicationId/decision",
    requireRole("platform_admin"),
    (_request, _response, next) => {
      if (!isTransactionSupportReady()) {
        next(
          new HttpError(
            503,
            "SERVICE_UNAVAILABLE",
            "Application decisions are unavailable because MongoDB transaction support has not been verified."
          )
        );
        return;
      }
      next();
    },
    createApplicationDecisionController(services.decide)
  );

  return router;
}

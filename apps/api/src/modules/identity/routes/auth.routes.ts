import { Router } from "express";
import {
  createAuthenticationMiddleware,
  type AuthenticatedAccountFinder
} from "../../../middleware/authentication.js";
import { createAuthenticationReadinessMiddleware } from "../../../middleware/authenticationReadiness.js";
import {
  createInstructorRegistrationController,
  createInstitutionRegistrationController,
  createRegistrationController
} from "../controllers/auth.controller.js";
import { currentUserController } from "../controllers/current-user.controller.js";
import { createEmailVerificationController } from "../controllers/email-verification.controller.js";
import { createLoginController } from "../controllers/login.controller.js";
import { createPlatformAdminMfaVerificationController } from "../controllers/platform-admin-mfa.controller.js";
import { findAccountForAuthentication } from "../repositories/account.repository.js";
import {
  registerLearner,
  type RegisterLearner
} from "../services/learner-registration.service.js";
import {
  registerInstructor,
  type RegisterInstructor
} from "../services/instructor-registration.service.js";
import {
  registerInstitution,
  type RegisterInstitution
} from "../services/institution-registration.service.js";
import {
  verifyLearnerEmail
} from "../services/email-verification.service.js";
import { login, type Login } from "../services/login.service.js";
import type { AccessTokenService } from "../services/access-token.service.js";
import type { AccessTokenVerifier } from "../services/access-token-verification.service.js";
import type { PlatformAdminMfaService } from "../services/platform-admin-mfa.service.js";
import { HttpError } from "../../../middleware/errors.js";

export function createAuthRouter(
  registerLearnerService: RegisterLearner = registerLearner,
  loginService: Login = login,
  authenticationEnabled = false,
  isAuthenticationMigrationReady: (() => boolean) | undefined = () => false,
  accessTokenService?: AccessTokenService,
  verifyAccessToken?: AccessTokenVerifier,
  isDatabaseConnected: () => boolean = () => false,
  findAuthenticatedAccount: AuthenticatedAccountFinder = findAccountForAuthentication,
  verifyEmail: (token: string) => Promise<void> = verifyLearnerEmail,
  localDevelopmentEmailVerificationBypass = false,
  platformAdminMfaService?: PlatformAdminMfaService,
  registerInstructorService: RegisterInstructor = registerInstructor,
  registerInstitutionService: RegisterInstitution = registerInstitution,
  isTransactionSupportReady: () => boolean = () => false
): Router {
  const router = Router();

  router.post(
    "/login",
    createAuthenticationReadinessMiddleware(
      authenticationEnabled,
      isAuthenticationMigrationReady
    ),
    createLoginController(
      loginService,
      accessTokenService,
      authenticationEnabled,
      platformAdminMfaService
    )
  );
  router.post(
    "/platform-admin/mfa/verify",
    createAuthenticationReadinessMiddleware(
      authenticationEnabled,
      isAuthenticationMigrationReady
    ),
    createPlatformAdminMfaVerificationController(platformAdminMfaService)
  );
  router.get(
    "/me",
    createAuthenticationReadinessMiddleware(
      authenticationEnabled,
      isAuthenticationMigrationReady
    ),
    createAuthenticationMiddleware({
      verifyAccessToken,
      isDatabaseConnected,
      findAccount: findAuthenticatedAccount
    }),
    currentUserController
  );
  router.post(
    "/register",
    createRegistrationController(registerLearnerService)
  );
  router.post(
    "/register/instructor",
    createInstructorRegistrationController(registerInstructorService)
  );
  router.post(
    "/register/institution",
    (_request, _response, next) => {
      if (!isTransactionSupportReady()) {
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
    createInstitutionRegistrationController(registerInstitutionService)
  );
  if (!localDevelopmentEmailVerificationBypass) {
    router.post(
      "/verify-email",
      createAuthenticationReadinessMiddleware(
        authenticationEnabled,
        isAuthenticationMigrationReady
      ),
      createEmailVerificationController(verifyEmail)
    );
  }

  return router;
}

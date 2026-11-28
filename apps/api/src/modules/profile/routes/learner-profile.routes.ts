import { Router, type Request, type RequestHandler } from "express";
import type {
  AccountProfileRecord,
  CurrentUserAccount,
  InstructorProfileUpdate
} from "@skillbridge/shared";
import { z } from "zod";
import type {
  AuthenticatedAccountFinder,
  AuthenticatedUserContext
} from "../../../middleware/authentication.js";
import { createAuthenticationMiddleware } from "../../../middleware/authentication.js";
import { createAuthenticationReadinessMiddleware } from "../../../middleware/authenticationReadiness.js";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import {
  requireAnyRole
} from "../../authorization/policies/identity-authorization.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import {
  changeLearnerPassword,
  getAccountProfile,
  updateInstructorProfile,
  updateLearnerProfile
} from "../services/learner-profile.service.js";

export interface LearnerProfileRouteServices {
  updateProfile: (
    accountId: string,
    fullName: string
  ) => Promise<CurrentUserAccount>;
  changePassword: (
    accountId: string,
    currentPassword: string,
    newPassword: string
  ) => Promise<void>;
  getProfile: (
    accountId: string,
    role: CurrentUserAccount["role"]
  ) => Promise<AccountProfileRecord>;
  updateInstructorProfile: (
    accountId: string,
    input: InstructorProfileUpdate
  ) => Promise<AccountProfileRecord>;
}

export interface LearnerProfileRouteAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  localDevelopmentEmailVerificationBypass?: boolean;
}

const defaultServices: LearnerProfileRouteServices = {
  updateProfile: updateLearnerProfile,
  changePassword: changeLearnerPassword,
  getProfile: getAccountProfile,
  updateInstructorProfile
};

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100)
}).strict();
const instructorProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  professionalTitle: z.string().trim().min(2).max(200),
  biography: z.string().trim().min(10).max(2000),
  teachingExperience: z.string().trim().max(2000).optional(),
  teachingSubjects: z.array(
    z.string().trim().min(1).max(100)
  ).min(1).max(20)
}).strict();

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128)
}).strict().refine(
  (value) => value.currentPassword !== value.newPassword,
  {
    message: "Choose a new password different from your current password.",
    path: ["newPassword"]
  }
);

function currentAccount(request: Request): AuthenticatedUserContext {
  const account = request.authenticatedUser;
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function createProfileHandler(
  services: LearnerProfileRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    if (account.role === "instructor") {
      const instructorProfile = instructorProfileSchema.safeParse(request.body);
      if (!instructorProfile.success) {
        throw new HttpError(400, "VALIDATION_ERROR", "Profile details are invalid.");
      }
      response.status(200).json({
        success: true,
        data: await services.updateInstructorProfile(
          account.id,
          instructorProfile.data
        ),
        meta: createApiMeta(response)
      });
      return;
    }
    const parsed = profileSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Profile details are invalid.");
    }
    response.status(200).json({
      success: true,
      data: await services.updateProfile(account.id, parsed.data.fullName),
      meta: createApiMeta(response)
    });
  };
}

function createGetProfileHandler(
  services: LearnerProfileRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    response.status(200).json({
      success: true,
      data: await services.getProfile(account.id, account.role),
      meta: createApiMeta(response)
    });
  };
}

function createPasswordHandler(
  services: LearnerProfileRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    const parsed = passwordSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Password details are invalid.");
    }
    await services.changePassword(
      account.id,
      parsed.data.currentPassword,
      parsed.data.newPassword
    );
    response.status(200).json({
      success: true,
      data: { changed: true },
      meta: createApiMeta(response)
    });
  };
}

export function createLearnerProfileRouter(
  authentication: LearnerProfileRouteAuthentication,
  services: LearnerProfileRouteServices = defaultServices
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
    }),
    requireAnyRole("learner", "instructor")
  );
  router.get("/me", createGetProfileHandler(services));
  router.patch("/me", createProfileHandler(services));
  router.post("/password", createPasswordHandler(services));
  return router;
}

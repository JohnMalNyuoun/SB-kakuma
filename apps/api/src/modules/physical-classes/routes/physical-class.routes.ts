import type {
  AttendanceCheckInResult,
  PhysicalClassCreateRequest,
  PhysicalClassCreateResult,
  PhysicalClassRecord
} from "@skillbridge/shared";
import { Router, type Request, type RequestHandler } from "express";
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
  requireRole
} from "../../authorization/policies/identity-authorization.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import {
  checkInLearnerToPhysicalClass,
  createInstructorPhysicalClass,
  listInstructorPhysicalClasses,
  listLearnerPhysicalClasses
} from "../services/physical-class.service.js";

export interface PhysicalClassRouteServices {
  listForLearner: (learnerAccountId: string) => Promise<PhysicalClassRecord[]>;
  listForInstructor: (instructorAccountId: string) => Promise<PhysicalClassRecord[]>;
  create: (
    instructorAccountId: string,
    input: PhysicalClassCreateRequest
  ) => Promise<PhysicalClassCreateResult>;
  checkIn: (
    learnerAccountId: string,
    code: string
  ) => Promise<AttendanceCheckInResult>;
}

export interface PhysicalClassRouteAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  localDevelopmentEmailVerificationBypass?: boolean;
}

const defaultServices: PhysicalClassRouteServices = {
  listForLearner: listLearnerPhysicalClasses,
  listForInstructor: listInstructorPhysicalClasses,
  create: createInstructorPhysicalClass,
  checkIn: checkInLearnerToPhysicalClass
};

const classCreateSchema = z.object({
  courseId: z.string().regex(/^[a-f\d]{24}$/i),
  title: z.string().trim().min(1).max(160),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  location: z.string().trim().min(1).max(300)
}).strict();

const checkInSchema = z.object({
  code: z.string().trim().min(16).max(128)
}).strict();

function currentAccount(request: Request): AuthenticatedUserContext {
  const account = request.authenticatedUser;
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function createListHandler(
  list: (accountId: string) => Promise<PhysicalClassRecord[]>
): RequestHandler {
  return async (request, response) => {
    response.status(200).json({
      success: true,
      data: await list(currentAccount(request).id),
      meta: createApiMeta(response)
    });
  };
}

function createClassHandler(
  services: PhysicalClassRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    const parsed = classCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Class details are invalid.");
    }
    response.status(201).json({
      success: true,
      data: await services.create(
        account.id,
        parsed.data
      ),
      meta: createApiMeta(response)
    });
  };
}

function createCheckInHandler(
  services: PhysicalClassRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    const parsed = checkInSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Attendance code is invalid.");
    }
    response.status(200).json({
      success: true,
      data: await services.checkIn(account.id, parsed.data.code),
      meta: createApiMeta(response)
    });
  };
}

export function createPhysicalClassRouter(
  authentication: PhysicalClassRouteAuthentication,
  services: PhysicalClassRouteServices = defaultServices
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
  router.get(
    "/me",
    requireRole("learner"),
    createListHandler(services.listForLearner)
  );
  router.post(
    "/check-in",
    requireRole("learner"),
    createCheckInHandler(services)
  );
  router.get(
    "/teaching/me",
    requireRole("instructor"),
    createListHandler(services.listForInstructor)
  );
  router.post(
    "/",
    requireRole("instructor"),
    createClassHandler(services)
  );
  return router;
}

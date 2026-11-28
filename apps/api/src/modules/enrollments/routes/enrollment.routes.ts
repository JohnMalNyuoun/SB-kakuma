import type {
  CourseEnrollmentRecord,
  LessonCompletionResult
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
  requireRole
} from "../../authorization/policies/identity-authorization.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import {
  completeLearnerLesson,
  enrollLearnerInCourse,
  listLearnerEnrollments,
  updateLearnerEnrollmentProgress
} from "../services/enrollment.service.js";
import { z } from "zod";

export interface EnrollmentRouteServices {
  list: (accountId: string) => Promise<CourseEnrollmentRecord[]>;
  enroll: (accountId: string, courseId: string) => Promise<CourseEnrollmentRecord>;
  updateProgress: (
    accountId: string,
    enrollmentId: string,
    completedObjectives: number[]
  ) => Promise<CourseEnrollmentRecord>;
  completeLesson: (
    accountId: string,
    enrollmentId: string,
    lessonId: string
  ) => Promise<LessonCompletionResult>;
}

function createCompleteLessonHandler(
  services: EnrollmentRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    const lessonId = request.params.lessonId;
    if (typeof lessonId !== "string" || !/^[a-f\d]{24}$/i.test(lessonId)) {
      throw new HttpError(404, "NOT_FOUND", "Lesson was not found.");
    }
    response.status(200).json({
      success: true,
      data: await services.completeLesson(
        account.id,
        parseEnrollmentId(request),
        lessonId
      ),
      meta: createApiMeta(response)
    });
  };
}

export interface EnrollmentRouteAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  localDevelopmentEmailVerificationBypass?: boolean;
}

const defaultServices: EnrollmentRouteServices = {
  list: listLearnerEnrollments,
  enroll: enrollLearnerInCourse,
  updateProgress: updateLearnerEnrollmentProgress,
  completeLesson: completeLearnerLesson
};

const createEnrollmentSchema = z.object({
  courseId: z.string().regex(/^[a-f\d]{24}$/i)
}).strict();

const progressSchema = z.object({
  completedObjectives: z.array(z.number().int().nonnegative()).max(20)
}).strict();

function currentAccount(request: Request): AuthenticatedUserContext {
  const account = request.authenticatedUser;
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function parseEnrollmentId(request: Request): string {
  const value = request.params.enrollmentId;
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    throw new HttpError(404, "NOT_FOUND", "Enrollment was not found.");
  }
  return value;
}

function createListHandler(services: EnrollmentRouteServices): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    response.status(200).json({
      success: true,
      data: await services.list(account.id),
      meta: createApiMeta(response)
    });
  };
}

function createEnrollmentHandler(
  services: EnrollmentRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    const parsed = createEnrollmentSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Course selection is invalid.");
    }
    response.status(200).json({
      success: true,
      data: await services.enroll(account.id, parsed.data.courseId),
      meta: createApiMeta(response)
    });
  };
}

function createProgressHandler(
  services: EnrollmentRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    const parsed = progressSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Learning progress is invalid.");
    }
    response.status(200).json({
      success: true,
      data: await services.updateProgress(
        account.id,
        parseEnrollmentId(request),
        parsed.data.completedObjectives
      ),
      meta: createApiMeta(response)
    });
  };
}

export function createEnrollmentRouter(
  authentication: EnrollmentRouteAuthentication,
  services: EnrollmentRouteServices = defaultServices
): Router {
  const router = Router();
  const isDatabaseConnected =
    authentication.isDatabaseConnected ?? (() => false);
  const authenticate = createAuthenticationMiddleware({
    verifyAccessToken: authentication.verifyAccessToken,
    findAccount: authentication.findAuthenticatedAccount ?? (async () => null),
    isDatabaseConnected
  });

  router.use(
    createAuthenticationReadinessMiddleware(
      authentication.authenticationEnabled ?? false,
      authentication.isAuthenticationMigrationReady
    ),
    authenticate,
    requireRole("learner")
  );
  router.get("/me", createListHandler(services));
  router.post("/", createEnrollmentHandler(services));
  router.post(
    "/:enrollmentId/lessons/:lessonId/complete",
    createCompleteLessonHandler(services)
  );
  router.patch("/:enrollmentId/progress", createProgressHandler(services));
  return router;
}

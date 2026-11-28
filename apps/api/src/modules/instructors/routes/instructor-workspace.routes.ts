import type {
  InstructorAttendanceRecord,
  InstructorOverview,
  InstructorStudentRecord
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
  getInstructorOverview,
  listInstructorAttendance,
  listInstructorStudents
} from "../services/instructor-workspace.service.js";

export interface InstructorWorkspaceServices {
  getOverview: (instructorAccountId: string) => Promise<InstructorOverview>;
  listStudents: (
    instructorAccountId: string,
    courseId?: string
  ) => Promise<InstructorStudentRecord[]>;
  listAttendance: (
    instructorAccountId: string
  ) => Promise<InstructorAttendanceRecord[]>;
}

export interface InstructorWorkspaceAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  localDevelopmentEmailVerificationBypass?: boolean;
}

const defaultServices: InstructorWorkspaceServices = {
  getOverview: getInstructorOverview,
  listStudents: listInstructorStudents,
  listAttendance: listInstructorAttendance
};

function currentAccount(request: Request): AuthenticatedUserContext {
  const account = request.authenticatedUser;
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function createHandler<T>(
  getData: (account: AuthenticatedUserContext, request: Request) => Promise<T>
): RequestHandler {
  return async (request, response) => {
    response.status(200).json({
      success: true,
      data: await getData(currentAccount(request), request),
      meta: createApiMeta(response)
    });
  };
}

export function createInstructorWorkspaceRouter(
  authentication: InstructorWorkspaceAuthentication,
  services: InstructorWorkspaceServices = defaultServices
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
    requireRole("instructor")
  );

  router.get(
    "/overview",
    createHandler((account) => services.getOverview(account.id))
  );
  router.get(
    "/students",
    createHandler((account, request) => {
      const courseId = request.query.courseId;
      if (courseId !== undefined && typeof courseId !== "string") {
        throw new HttpError(400, "VALIDATION_ERROR", "Course filter is invalid.");
      }
      return services.listStudents(account.id, courseId);
    })
  );
  router.get(
    "/attendance",
    createHandler((account) => services.listAttendance(account.id))
  );
  return router;
}

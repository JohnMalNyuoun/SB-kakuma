import type { StudentNotificationRecord } from "@skillbridge/shared";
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
  listStudentNotifications,
  markAllStudentNotificationsRead,
  markStudentNotificationRead
} from "../services/student-notification.service.js";

export interface StudentNotificationRouteServices {
  list: (
    learnerAccountId: string
  ) => Promise<{ items: StudentNotificationRecord[]; unreadCount: number }>;
  markRead: (
    learnerAccountId: string,
    notificationId: string
  ) => Promise<StudentNotificationRecord>;
  markAllRead: (learnerAccountId: string) => Promise<void>;
}

export interface StudentNotificationRouteAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  localDevelopmentEmailVerificationBypass?: boolean;
}

const defaultServices: StudentNotificationRouteServices = {
  list: listStudentNotifications,
  markRead: markStudentNotificationRead,
  markAllRead: markAllStudentNotificationsRead
};

function currentAccount(request: Request): AuthenticatedUserContext {
  const account = request.authenticatedUser;
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function createListHandler(
  services: StudentNotificationRouteServices
): RequestHandler {
  return async (request, response) => {
    const result = await services.list(currentAccount(request).id);
    response.status(200).json({
      success: true,
      data: result,
      meta: createApiMeta(response)
    });
  };
}

function createMarkReadHandler(
  services: StudentNotificationRouteServices
): RequestHandler {
  return async (request, response) => {
    const account = currentAccount(request);
    const notificationId = request.params.notificationId;
    if (
      typeof notificationId !== "string" ||
      !/^[a-f\d]{24}$/i.test(notificationId)
    ) {
      throw new HttpError(404, "NOT_FOUND", "Notification was not found.");
    }
    response.status(200).json({
      success: true,
      data: await services.markRead(account.id, notificationId),
      meta: createApiMeta(response)
    });
  };
}

function createMarkAllReadHandler(
  services: StudentNotificationRouteServices
): RequestHandler {
  return async (request, response) => {
    await services.markAllRead(currentAccount(request).id);
    response.status(200).json({
      success: true,
      data: { updated: true },
      meta: createApiMeta(response)
    });
  };
}

export function createStudentNotificationRouter(
  authentication: StudentNotificationRouteAuthentication,
  services: StudentNotificationRouteServices = defaultServices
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
  router.patch("/me/:notificationId/read", createMarkReadHandler(services));
  router.post("/me/read-all", createMarkAllReadHandler(services));
  return router;
}

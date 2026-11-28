import type {
  AdminActivityQuery,
  AdminActivityRecord,
  AdminApplicationDetail,
  AdminApplicationPage,
  AdminApplicationQuery,
  AdminCourseDetail,
  AdminCourseQuery,
  AdminCourseRecord,
  AdminCourseReviewRequest,
  AdminDashboardData,
  AdminInstitutionDetail,
  AdminInstitutionMembershipQuery,
  AdminInstitutionQuery,
  AdminInstitutionRecord,
  AdminInstitutionStatusChangeRequest,
  AdminMembershipPermissionsRequest,
  AdminSettingsRecord,
  AdminSettingsUpdateRequest,
  AdminStatusChangeRequest,
  AdminUserQuery,
  AdminUserRecord,
  ApplicationDecisionRequest,
  ApplicationStatusRecord,
  PaginatedResponse
} from "@skillbridge/shared";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import type { AuthenticatedAccountFinder, AuthenticatedUserContext } from "../../../middleware/authentication.js";
import { createAuthenticationMiddleware } from "../../../middleware/authentication.js";
import { createAuthenticationReadinessMiddleware } from "../../../middleware/authenticationReadiness.js";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import {
  getAuthenticatedUser,
  requireRole
} from "../../authorization/policies/identity-authorization.js";
import { findAccountForAuthentication } from "../../identity/repositories/account.repository.js";
import { decideApplication } from "../../applications/services/application.service.js";
import { reviewAdminCourse } from "../services/course-moderation.service.js";
import {
  changeAdminInstitutionStatus,
  changeAdminUserStatus,
  changeInstitutionMembershipPermissions,
  updatePlatformSettings
} from "../services/admin-mutation.service.js";
import {
  getAdminCourse,
  getAdminDashboard,
  getAdminInstitution,
  getAdminSettings,
  getAdminUser,
  listAdminActivity,
  listAdminCourses,
  listAdminInstitutions,
  listAdminUsers
} from "../services/admin-query.service.js";
import {
  getAdminApplication,
  listAdminApplications
} from "../services/admin-application.service.js";
import {
  adminActivityQuerySchema,
  adminApplicationQuerySchema,
  adminCourseQuerySchema,
  adminCourseReviewSchema,
  adminInstitutionQuerySchema,
  adminInstitutionMembershipQuerySchema,
  adminInstitutionStatusChangeSchema,
  adminMembershipPermissionsSchema,
  adminObjectIdSchema,
  adminSettingsUpdateSchema,
  adminStatusChangeSchema,
  adminUserQuerySchema
} from "../validators/admin.schema.js";

type AdminPage<T> = PaginatedResponse<T>;

export interface AdminRouteServices {
  dashboard: (transactionsReady: boolean) => Promise<AdminDashboardData>;
  listApplications: (query: AdminApplicationQuery) => Promise<AdminApplicationPage>;
  getApplication: (id: string) => Promise<AdminApplicationDetail>;
  decideApplication: (
    id: string,
    actorId: string,
    input: ApplicationDecisionRequest,
    allowLocalBypass: boolean
  ) => Promise<ApplicationStatusRecord>;
  listCourses: (query: AdminCourseQuery) => Promise<AdminPage<AdminCourseRecord>>;
  getCourse: (id: string) => Promise<AdminCourseDetail>;
  reviewCourse: (
    id: string,
    actor: AuthenticatedUserContext,
    input: AdminCourseReviewRequest,
    allowLocalBypass: boolean
  ) => Promise<AdminCourseDetail>;
  listUsers: (query: AdminUserQuery) => Promise<AdminPage<AdminUserRecord>>;
  getUser: (id: string) => Promise<AdminUserRecord>;
  changeUserStatus: (
    id: string,
    actorId: string,
    input: AdminStatusChangeRequest
  ) => Promise<AdminUserRecord>;
  listInstitutions: (
    query: AdminInstitutionQuery
  ) => Promise<AdminPage<AdminInstitutionRecord>>;
  getInstitution: (
    id: string,
    query?: AdminInstitutionMembershipQuery
  ) => Promise<AdminInstitutionDetail>;
  changeInstitutionStatus: (
    id: string,
    actorId: string,
    input: AdminInstitutionStatusChangeRequest
  ) => Promise<void>;
  changeMembershipPermissions: (
    institutionId: string,
    membershipId: string,
    actorId: string,
    input: AdminMembershipPermissionsRequest
  ) => Promise<void>;
  listActivity: (
    query: AdminActivityQuery
  ) => Promise<AdminPage<AdminActivityRecord>>;
  getSettings: () => Promise<AdminSettingsRecord>;
  updateSettings: (
    actorId: string,
    input: AdminSettingsUpdateRequest
  ) => Promise<AdminSettingsRecord>;
}

const defaultServices: AdminRouteServices = {
  dashboard: getAdminDashboard,
  listApplications: listAdminApplications,
  getApplication: getAdminApplication,
  decideApplication: (id, actorId, input) =>
    decideApplication(id, actorId, input),
  listCourses: listAdminCourses,
  getCourse: getAdminCourse,
  reviewCourse: reviewAdminCourse,
  listUsers: listAdminUsers,
  getUser: getAdminUser,
  changeUserStatus: changeAdminUserStatus,
  listInstitutions: listAdminInstitutions,
  getInstitution: getAdminInstitution,
  changeInstitutionStatus: changeAdminInstitutionStatus,
  changeMembershipPermissions: changeInstitutionMembershipPermissions,
  listActivity: listAdminActivity,
  getSettings: getAdminSettings,
  updateSettings: updatePlatformSettings
};

function response<T>(res: Response, data: T): {
  success: true;
  data: T;
  meta: ReturnType<typeof createApiMeta>;
} {
  return { success: true, data, meta: createApiMeta(res) };
}

function parseOrThrow<T>(
  schema: z.ZodType<T>,
  value: unknown,
  message: string
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, "VALIDATION_ERROR", message);
  }
  return parsed.data;
}

function getAccountId(request: Request): string {
  const account = getAuthenticatedUser(request);
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account.id;
}

function getPathId(request: Request, key: string, label: string): string {
  const value = request.params[key];
  if (
    typeof value !== "string" ||
    !adminObjectIdSchema.safeParse(value).success
  ) {
    throw new HttpError(404, "NOT_FOUND", `${label} was not found.`);
  }
  return value;
}

function createTransactionRequirement(
  isTransactionSupportReady: () => boolean
): RequestHandler {
  return (_request, _response, next) => {
    if (!isTransactionSupportReady()) {
      next(
        new HttpError(
          503,
          "SERVICE_UNAVAILABLE",
          "Administrative changes are unavailable because MongoDB transaction support has not been verified."
        )
      );
      return;
    }
    next();
  };
}

export function createAdminRouter(
  verifyAccessToken: AccessTokenVerifier | undefined,
  authenticationEnabled = false,
  isAuthenticationMigrationReady: (() => boolean) | undefined = () => false,
  isDatabaseConnected: () => boolean = () => false,
  findAuthenticatedAccount: AuthenticatedAccountFinder = findAccountForAuthentication,
  services: AdminRouteServices = defaultServices,
  localDevelopmentEmailVerificationBypass = false,
  isTransactionSupportReady: () => boolean = () => false
): Router {
  const router = Router();
  const transactionRequirement = createTransactionRequirement(
    isTransactionSupportReady
  );
  router.use(
    createAuthenticationReadinessMiddleware(
      authenticationEnabled,
      isAuthenticationMigrationReady
    ),
    createAuthenticationMiddleware({
      verifyAccessToken,
      isDatabaseConnected,
      findAccount: findAuthenticatedAccount
    }),
    requireRole("platform_admin")
  );

  router.get("/dashboard", async (_request, res) => {
    res.status(200).json(
      response(res, await services.dashboard(isTransactionSupportReady()))
    );
  });

  router.get("/applications", async (req, res) => {
    const query = parseOrThrow(
      adminApplicationQuerySchema,
      req.query,
      "Application query is invalid."
    );
    res.status(200).json(response(res, await services.listApplications(query)));
  });
  router.get("/applications/:applicationId", async (req, res) => {
    const id = getPathId(req, "applicationId", "Application");
    res.status(200).json(response(res, await services.getApplication(id)));
  });
  router.post(
    "/applications/:applicationId/decision",
    transactionRequirement,
    async (req, res) => {
      const id = getPathId(req, "applicationId", "Application");
      const input = parseOrThrow(
        z.discriminatedUnion("decision", [
          z.object({ decision: z.literal("approve") }).strict(),
          z.object({
            decision: z.literal("reject"),
            rejectionReason: z.string().trim().min(1).max(1000)
          }).strict()
        ]),
        req.body,
        "Application decision is invalid."
      );
      const result = await services.decideApplication(
        id,
        getAccountId(req),
        input,
        localDevelopmentEmailVerificationBypass
      );
      res.status(200).json(response(res, { application: result }));
    }
  );

  router.get("/courses", async (req, res) => {
    const query = parseOrThrow(adminCourseQuerySchema, req.query, "Course query is invalid.");
    res.status(200).json(response(res, await services.listCourses(query)));
  });
  router.get("/courses/:courseId", async (req, res) => {
    const id = getPathId(req, "courseId", "Course");
    res.status(200).json(response(res, await services.getCourse(id)));
  });
  router.post(
    "/courses/:courseId/review",
    transactionRequirement,
    async (req, res) => {
      const id = getPathId(req, "courseId", "Course");
      const input = parseOrThrow(
        adminCourseReviewSchema,
        req.body,
        "Course review request is invalid."
      );
      const actor = req.authenticatedUser;
      if (!actor) {
        throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
      }
      res.status(200).json(
        response(
          res,
          await services.reviewCourse(
            id,
            actor,
            input,
            localDevelopmentEmailVerificationBypass
          )
        )
      );
    }
  );

  router.get("/users", async (req, res) => {
    const query = parseOrThrow(adminUserQuerySchema, req.query, "User query is invalid.");
    res.status(200).json(response(res, await services.listUsers(query)));
  });
  router.get("/users/:accountId", async (req, res) => {
    const id = getPathId(req, "accountId", "Account");
    res.status(200).json(response(res, await services.getUser(id)));
  });
  router.patch(
    "/users/:accountId/status",
    transactionRequirement,
    async (req, res) => {
      const id = getPathId(req, "accountId", "Account");
      const input = parseOrThrow(
        adminStatusChangeSchema,
        req.body,
        "Account status request is invalid."
      );
      res.status(200).json(
        response(res, await services.changeUserStatus(id, getAccountId(req), input))
      );
    }
  );

  router.get("/institutions", async (req, res) => {
    const query = parseOrThrow(
      adminInstitutionQuerySchema,
      req.query,
      "Institution query is invalid."
    );
    res.status(200).json(
      response(res, await services.listInstitutions(query))
    );
  });
  router.get("/institutions/:institutionId", async (req, res) => {
    const id = getPathId(req, "institutionId", "Institution");
    const query = parseOrThrow(
      adminInstitutionMembershipQuerySchema,
      req.query,
      "Institution membership query is invalid."
    );
    res.status(200).json(response(res, await services.getInstitution(id, query)));
  });
  router.patch(
    "/institutions/:institutionId/status",
    transactionRequirement,
    async (req, res) => {
      const id = getPathId(req, "institutionId", "Institution");
      const input = parseOrThrow(
        adminInstitutionStatusChangeSchema,
        req.body,
        "Institution status request is invalid."
      );
      await services.changeInstitutionStatus(id, getAccountId(req), input);
      res.status(200).json(response(res, await services.getInstitution(id)));
    }
  );
  router.patch(
    "/institutions/:institutionId/members/:membershipId/permissions",
    transactionRequirement,
    async (req, res) => {
      const institutionId = getPathId(req, "institutionId", "Institution");
      const membershipId = getPathId(req, "membershipId", "Membership");
      const input = parseOrThrow(
        adminMembershipPermissionsSchema,
        req.body,
        "Membership permission request is invalid."
      );
      await services.changeMembershipPermissions(
        institutionId,
        membershipId,
        getAccountId(req),
        input
      );
      res.status(200).json(
        response(res, await services.getInstitution(institutionId))
      );
    }
  );

  router.get("/activity", async (req, res) => {
    const query = parseOrThrow(
      adminActivityQuerySchema,
      req.query,
      "Activity query is invalid."
    );
    res.status(200).json(response(res, await services.listActivity(query)));
  });
  router.get("/settings", async (_req, res) => {
    res.status(200).json(response(res, await services.getSettings()));
  });
  router.patch(
    "/settings",
    transactionRequirement,
    async (req, res) => {
      const input = parseOrThrow(
        adminSettingsUpdateSchema,
        req.body,
        "Platform settings are invalid."
      );
      res.status(200).json(
        response(res, await services.updateSettings(getAccountId(req), input))
      );
    }
  );

  return router;
}

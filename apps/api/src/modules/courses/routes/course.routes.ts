import type {
  CourseCreateRequest,
  CourseAnnouncementRecord,
  CourseFeedQuery,
  CourseUpdateRequest,
  ManagedCourse,
  PaginatedResponse,
  PublicCourse
} from "@skillbridge/shared";
import { Router } from "express";
import type {
  AuthenticatedAccountFinder,
  AuthenticatedUserContext
} from "../../../middleware/authentication.js";
import { createAuthenticationMiddleware } from "../../../middleware/authentication.js";
import { createAuthenticationReadinessMiddleware } from "../../../middleware/authenticationReadiness.js";
import { HttpError } from "../../../middleware/errors.js";
import {
  requireAnyRole,
  requireAuthentication,
  requireRole
} from "../../authorization/policies/identity-authorization.js";
import { requireInstitutionPermission } from "../../authorization/policies/institution-permission.js";
import type { AccessTokenVerifier } from "../../identity/services/access-token-verification.service.js";
import {
  createInstitutionCourseController,
  createInstitutionCourseActionController,
  createInstitutionCourseUpdateController,
  createInstitutionCoursesController,
  createInstructorCourseController,
  createInstructorCourseActionController,
  createInstructorCourseUpdateController,
  createMyCoursesController
} from "../controllers/course-management.controller.js";
import {
  createCourseAnnouncementController,
  createCourseAnnouncementListController
} from "../controllers/course-announcement.controller.js";
import {
  createCourseFeedController,
  createPublicCourseDetailsController
} from "../controllers/course-feed.controller.js";
import {
  getPublicCourse,
  listPublicCourses
} from "../services/course-feed.service.js";
import {
  archiveInstructorCourse,
  createInstructorCourse,
  createInstitutionCourse,
  listInstructorCourses,
  listInstitutionCourses,
  publishInstructorCourse,
  publishInstitutionCourse,
  updateInstructorCourse,
  updateInstitutionCourse
} from "../services/course-management.service.js";
import {
  listInstructorCourseAnnouncements,
  publishCourseAnnouncement
} from "../../notifications/services/student-notification.service.js";

export interface CourseRouteServices {
  listPublished: (
    query: CourseFeedQuery
  ) => Promise<PaginatedResponse<PublicCourse>>;
  getPublished: (courseId: string) => Promise<PublicCourse | null>;
}

export interface CourseManagementRouteServices {
  listInstructor: (
    account: AuthenticatedUserContext
  ) => Promise<ManagedCourse[]>;
  createInstructor: (
    account: AuthenticatedUserContext,
    input: CourseCreateRequest
  ) => Promise<ManagedCourse>;
  updateInstructor: (
    account: AuthenticatedUserContext,
    courseId: string,
    input: CourseUpdateRequest
  ) => Promise<ManagedCourse>;
  publishInstructor: (
    account: AuthenticatedUserContext,
    courseId: string
  ) => Promise<ManagedCourse>;
  archiveInstructor: (
    account: AuthenticatedUserContext,
    courseId: string
  ) => Promise<ManagedCourse>;
  listInstructorAnnouncements: (
    accountId: string,
    courseId: string
  ) => Promise<CourseAnnouncementRecord[]>;
  listInstitution: (
    account: AuthenticatedUserContext,
    institutionId: string
  ) => Promise<ManagedCourse[]>;
  createInstitution: (
    account: AuthenticatedUserContext,
    institutionId: string,
    input: CourseCreateRequest
  ) => Promise<ManagedCourse>;
  updateInstitution: (
    account: AuthenticatedUserContext,
    institutionId: string,
    courseId: string,
    input: CourseUpdateRequest
  ) => Promise<ManagedCourse>;
  publishInstitution: (
    account: AuthenticatedUserContext,
    institutionId: string,
    courseId: string
  ) => Promise<ManagedCourse>;
  publishAnnouncement: (
    accountId: string,
    courseId: string,
    title: string,
    message: string,
    institutionId?: string
  ) => Promise<number>;
}

export interface CourseRouteAuthentication {
  verifyAccessToken?: AccessTokenVerifier;
  authenticationEnabled?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  isDatabaseConnected?: () => boolean;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  localDevelopmentEmailVerificationBypass?: boolean;
}

const defaultCourseRouteServices: CourseRouteServices = {
  listPublished: listPublicCourses,
  getPublished: getPublicCourse
};

function createDefaultCourseManagementServices(
  localDevelopmentEmailVerificationBypass: boolean
): CourseManagementRouteServices {
  return {
    listInstructor: listInstructorCourses,
    createInstructor: (account, input) =>
      createInstructorCourse(
        account,
        input,
        localDevelopmentEmailVerificationBypass
      ),
    updateInstructor: (account, courseId, input) =>
      updateInstructorCourse(
        account,
        courseId,
        input,
        localDevelopmentEmailVerificationBypass
      ),
    publishInstructor: (account, courseId) =>
      publishInstructorCourse(
        account,
        courseId,
        localDevelopmentEmailVerificationBypass
      ),
    archiveInstructor: (account, courseId) =>
      archiveInstructorCourse(
        account,
        courseId,
        localDevelopmentEmailVerificationBypass
      ),
    listInstructorAnnouncements: listInstructorCourseAnnouncements,
    listInstitution: listInstitutionCourses,
    createInstitution: (account, institutionId, input) =>
      createInstitutionCourse(account, institutionId, input),
    updateInstitution: (account, institutionId, courseId, input) =>
      updateInstitutionCourse(account, institutionId, courseId, input),
    publishInstitution: publishInstitutionCourse,
    publishAnnouncement: publishCourseAnnouncement
  };
}

export function createCourseRouter(
  isDatabaseConnected: () => boolean,
  services: CourseRouteServices = defaultCourseRouteServices,
  authentication: CourseRouteAuthentication = {},
  managementServices?: CourseManagementRouteServices
): Router {
  const router = Router();
  const resolvedManagementServices =
    managementServices ??
    createDefaultCourseManagementServices(
      authentication.localDevelopmentEmailVerificationBypass ?? false
    );

  router.use((_request, _response, next) => {
    if (!isDatabaseConnected()) {
      next(
        new HttpError(
          503,
          "SERVICE_UNAVAILABLE",
          "The course catalogue is temporarily unavailable."
        )
      );
      return;
    }
    next();
  });

  const authenticationReadiness =
    createAuthenticationReadinessMiddleware(
      authentication.authenticationEnabled ?? false,
      authentication.isAuthenticationMigrationReady
    );
  const authenticate = createAuthenticationMiddleware({
    verifyAccessToken: authentication.verifyAccessToken,
    isDatabaseConnected:
      authentication.isDatabaseConnected ?? isDatabaseConnected,
    findAccount: authentication.findAuthenticatedAccount ??
      (async () => null)
  });
  const requireInstitutionCoursePermission = (
    permission: "course.create" | "course.edit"
  ) =>
    requireInstitutionPermission(permission, {
      allowUnverifiedLocalDevelopment:
        authentication.localDevelopmentEmailVerificationBypass ?? false
    });

  router.get(
    "/mine",
    authenticationReadiness,
    authenticate,
    requireRole("instructor"),
    createMyCoursesController(resolvedManagementServices.listInstructor)
  );
  router.post(
    "/mine",
    authenticationReadiness,
    authenticate,
    requireRole("instructor"),
    createInstructorCourseController((account, input) =>
      resolvedManagementServices.createInstructor(account, input)
    )
  );
  router.patch(
    "/mine/:courseId",
    authenticationReadiness,
    authenticate,
    requireRole("instructor"),
    createInstructorCourseUpdateController(
      resolvedManagementServices.updateInstructor
    )
  );
  router.post(
    "/mine/:courseId/publish",
    authenticationReadiness,
    authenticate,
    requireRole("instructor"),
    createInstructorCourseActionController(
      resolvedManagementServices.publishInstructor
    )
  );
  router.post(
    "/mine/:courseId/archive",
    authenticationReadiness,
    authenticate,
    requireRole("instructor"),
    createInstructorCourseActionController(
      resolvedManagementServices.archiveInstructor
    )
  );
  router.get(
    "/mine/:courseId/announcements",
    authenticationReadiness,
    authenticate,
    requireRole("instructor"),
    createCourseAnnouncementListController(
      resolvedManagementServices.listInstructorAnnouncements
    )
  );
  router.post(
    "/mine/:courseId/announcements",
    authenticationReadiness,
    authenticate,
    requireRole("instructor"),
    createCourseAnnouncementController(
      resolvedManagementServices.publishAnnouncement
    )
  );

  router.get(
    "/institutions/:institutionId/courses",
    authenticationReadiness,
    authenticate,
    requireAnyRole("instructor", "institution_admin"),
    requireInstitutionCoursePermission("course.edit"),
    createInstitutionCoursesController((account, institutionId) => {
      if (!institutionId) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Institution association is required."
        );
      }
      return resolvedManagementServices.listInstitution(account, institutionId);
    })
  );
  router.post(
    "/institutions/:institutionId/courses",
    authenticationReadiness,
    authenticate,
    requireAnyRole("instructor", "institution_admin"),
    requireInstitutionCoursePermission("course.create"),
    createInstitutionCourseController((account, input, institutionId) => {
      if (!institutionId) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Institution association is required."
        );
      }
      return resolvedManagementServices.createInstitution(
        account,
        institutionId,
        input
      );
    })
  );
  router.patch(
    "/institutions/:institutionId/courses/:courseId",
    authenticationReadiness,
    authenticate,
    requireAnyRole("instructor", "institution_admin"),
    requireInstitutionCoursePermission("course.edit"),
    createInstitutionCourseUpdateController(
      (account, courseId, input, institutionId) => {
        if (!institutionId) {
          throw new HttpError(
            400,
            "VALIDATION_ERROR",
            "Institution association is required."
          );
        }
        return resolvedManagementServices.updateInstitution(
          account,
          institutionId,
          courseId,
          input
        );
      }
    )
  );
  router.post(
    "/institutions/:institutionId/courses/:courseId/publish",
    authenticationReadiness,
    authenticate,
    requireAnyRole("instructor", "institution_admin"),
    requireInstitutionCoursePermission("course.edit"),
    createInstitutionCourseActionController(
      resolvedManagementServices.publishInstitution
    )
  );
  router.post(
    "/institutions/:institutionId/courses/:courseId/announcements",
    authenticationReadiness,
    authenticate,
    requireAnyRole("instructor", "institution_admin"),
    requireInstitutionCoursePermission("course.edit"),
    createCourseAnnouncementController(
      resolvedManagementServices.publishAnnouncement,
      (request) => {
        const id = request.params.institutionId;
        if (typeof id !== "string") {
          throw new HttpError(
            400,
            "VALIDATION_ERROR",
            "Institution association is required."
          );
        }
        return id;
      }
    )
  );

  router.get(
    "/",
    authenticationReadiness,
    authenticate,
    requireAuthentication(),
    createCourseFeedController(services.listPublished)
  );
  router.get(
    "/:courseId",
    authenticationReadiness,
    authenticate,
    requireAuthentication(),
    createPublicCourseDetailsController(services.getPublished)
  );

  return router;
}

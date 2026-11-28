import type { Express } from "express";
import { errorHandler, notFoundHandler } from "../middleware/errors.js";
import type { AccessTokenService } from "../modules/identity/services/access-token.service.js";
import type { AccessTokenVerifier } from "../modules/identity/services/access-token-verification.service.js";
import type { Login } from "../modules/identity/services/login.service.js";
import type { PlatformAdminMfaService } from "../modules/identity/services/platform-admin-mfa.service.js";
import type { AuthenticatedAccountFinder } from "../middleware/authentication.js";
import type { RegisterLearner } from "../modules/identity/services/learner-registration.service.js";
import type { RegisterInstructor } from "../modules/identity/services/instructor-registration.service.js";
import type { RegisterInstitution } from "../modules/identity/services/institution-registration.service.js";
import type { VerifyEmail } from "../modules/identity/controllers/email-verification.controller.js";
import { createAuthRouter } from "../modules/identity/routes/auth.routes.js";
import {
  createApplicationRouter,
  type ApplicationRouteServices
} from "../modules/applications/routes/application.routes.js";
import { createHealthRouter } from "./health.routes.js";
import {
  createCourseRouter,
  type CourseRouteServices
} from "../modules/courses/routes/course.routes.js";
import {
  createAdminRouter,
  type AdminRouteServices
} from "../modules/admin/routes/admin.routes.js";
import {
  createEnrollmentRouter,
  type EnrollmentRouteAuthentication,
  type EnrollmentRouteServices
} from "../modules/enrollments/routes/enrollment.routes.js";
import {
  createInstitutionRouter,
  type InstitutionRouteAuthentication,
  type InstitutionWorkspaceServices
} from "../modules/institutions/routes/institution.routes.js";
import {
  createCertificateRouter,
  type CertificateRouteServices
} from "../modules/certificates/routes/certificate.routes.js";
import {
  createStudentNotificationRouter,
  type StudentNotificationRouteServices
} from "../modules/notifications/routes/student-notification.routes.js";
import {
  createPhysicalClassRouter,
  type PhysicalClassRouteServices
} from "../modules/physical-classes/routes/physical-class.routes.js";
import {
  createLearnerProfileRouter,
  type LearnerProfileRouteServices
} from "../modules/profile/routes/learner-profile.routes.js";
import {
  createInstructorWorkspaceRouter,
  type InstructorWorkspaceServices
} from "../modules/instructors/routes/instructor-workspace.routes.js";

export interface ApiRouteDependencies {
  isDatabaseConnected: () => boolean;
  AUTHENTICATION_ENABLED?: boolean;
  DEMO_MODE?: boolean;
  LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS?: boolean;
  isAuthenticationMigrationReady?: () => boolean;
  registerLearner?: RegisterLearner;
  registerInstructor?: RegisterInstructor;
  registerInstitution?: RegisterInstitution;
  login?: Login;
  platformAdminMfaService?: PlatformAdminMfaService;
  accessTokenService?: AccessTokenService;
  verifyAccessToken?: AccessTokenVerifier;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  verifyEmail?: VerifyEmail;
  applicationServices?: ApplicationRouteServices;
  courseServices?: CourseRouteServices;
  adminServices?: AdminRouteServices;
  enrollmentServices?: EnrollmentRouteServices;
  institutionWorkspaceServices?: InstitutionWorkspaceServices;
  certificateServices?: CertificateRouteServices;
  studentNotificationServices?: StudentNotificationRouteServices;
  physicalClassServices?: PhysicalClassRouteServices;
  learnerProfileServices?: LearnerProfileRouteServices;
  instructorWorkspaceServices?: InstructorWorkspaceServices;
  isTransactionSupportReady?: () => boolean;
}

export function registerRoutes(
  app: Express,
  dependencies: ApiRouteDependencies
): void {
  app.use(
    "/api/v1/health",
    createHealthRouter(
      dependencies.isDatabaseConnected,
      dependencies.AUTHENTICATION_ENABLED ?? false,
      dependencies.isAuthenticationMigrationReady,
      dependencies.DEMO_MODE ?? false,
      dependencies.isTransactionSupportReady
    )
  );
  app.use(
    "/api/v1/auth",
    createAuthRouter(
      dependencies.registerLearner,
      dependencies.login,
      dependencies.AUTHENTICATION_ENABLED ?? false,
      dependencies.isAuthenticationMigrationReady,
      dependencies.accessTokenService,
      dependencies.verifyAccessToken,
      dependencies.isDatabaseConnected,
      dependencies.findAuthenticatedAccount,
      dependencies.verifyEmail,
      dependencies.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS ?? false,
      dependencies.platformAdminMfaService,
      dependencies.registerInstructor,
      dependencies.registerInstitution,
      dependencies.isTransactionSupportReady
    )
  );
  app.use(
    "/api/v1/applications",
    createApplicationRouter(
      dependencies.verifyAccessToken,
      dependencies.AUTHENTICATION_ENABLED ?? false,
      dependencies.isAuthenticationMigrationReady,
      dependencies.isDatabaseConnected,
      dependencies.findAuthenticatedAccount,
      dependencies.applicationServices,
      dependencies.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS ?? false,
      dependencies.isTransactionSupportReady
    )
  );
  app.use(
    "/api/v1/admin",
    createAdminRouter(
      dependencies.verifyAccessToken,
      dependencies.AUTHENTICATION_ENABLED ?? false,
      dependencies.isAuthenticationMigrationReady,
      dependencies.isDatabaseConnected,
      dependencies.findAuthenticatedAccount,
      dependencies.adminServices,
      dependencies.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS ?? false,
      dependencies.isTransactionSupportReady
    )
  );
  app.use(
    "/api/v1/courses",
    createCourseRouter(
      dependencies.isDatabaseConnected,
      dependencies.courseServices,
      {
        ...(dependencies.verifyAccessToken
          ? { verifyAccessToken: dependencies.verifyAccessToken }
          : {}),
        authenticationEnabled:
          dependencies.AUTHENTICATION_ENABLED ?? false,
        ...(dependencies.isAuthenticationMigrationReady
          ? {
              isAuthenticationMigrationReady:
                dependencies.isAuthenticationMigrationReady
            }
          : {}),
        isDatabaseConnected: dependencies.isDatabaseConnected,
        ...(dependencies.findAuthenticatedAccount
          ? { findAuthenticatedAccount: dependencies.findAuthenticatedAccount }
          : {}),
        localDevelopmentEmailVerificationBypass:
          dependencies.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS ?? false
      }
    )
  );
  const enrollmentAuthentication: EnrollmentRouteAuthentication = {
    ...(dependencies.verifyAccessToken
      ? { verifyAccessToken: dependencies.verifyAccessToken }
      : {}),
    authenticationEnabled: dependencies.AUTHENTICATION_ENABLED ?? false,
    ...(dependencies.isAuthenticationMigrationReady
      ? { isAuthenticationMigrationReady: dependencies.isAuthenticationMigrationReady }
      : {}),
    isDatabaseConnected: dependencies.isDatabaseConnected,
    ...(dependencies.findAuthenticatedAccount
      ? { findAuthenticatedAccount: dependencies.findAuthenticatedAccount }
      : {}),
    localDevelopmentEmailVerificationBypass:
      dependencies.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS ?? false
  };
  app.use(
    "/api/v1/enrollments",
    createEnrollmentRouter(enrollmentAuthentication, dependencies.enrollmentServices)
  );
  app.use(
    "/api/v1/certificates",
    createCertificateRouter(enrollmentAuthentication, dependencies.certificateServices)
  );
  app.use(
    "/api/v1/notifications",
    createStudentNotificationRouter(
      enrollmentAuthentication,
      dependencies.studentNotificationServices
    )
  );
  app.use(
    "/api/v1/physical-classes",
    createPhysicalClassRouter(
      enrollmentAuthentication,
      dependencies.physicalClassServices
    )
  );
  app.use(
    "/api/v1/profile",
    createLearnerProfileRouter(
      enrollmentAuthentication,
      dependencies.learnerProfileServices
    )
  );
  app.use(
    "/api/v1/instructor",
    createInstructorWorkspaceRouter(
      enrollmentAuthentication,
      dependencies.instructorWorkspaceServices
    )
  );
  const institutionAuthentication: InstitutionRouteAuthentication = {
    ...(dependencies.verifyAccessToken
      ? { verifyAccessToken: dependencies.verifyAccessToken }
      : {}),
    authenticationEnabled: dependencies.AUTHENTICATION_ENABLED ?? false,
    ...(dependencies.isAuthenticationMigrationReady
      ? {
          isAuthenticationMigrationReady:
            dependencies.isAuthenticationMigrationReady
        }
      : {}),
    isDatabaseConnected: dependencies.isDatabaseConnected,
    ...(dependencies.isTransactionSupportReady
      ? {
          isTransactionSupportReady:
            dependencies.isTransactionSupportReady
        }
      : {}),
    ...(dependencies.findAuthenticatedAccount
      ? { findAuthenticatedAccount: dependencies.findAuthenticatedAccount }
      : {})
  };
  app.use(
    "/api/v1/institutions",
    createInstitutionRouter(
      institutionAuthentication,
      dependencies.institutionWorkspaceServices
    )
  );
  app.use("/api/v1", notFoundHandler);
  app.use(notFoundHandler);
  app.use(errorHandler);
}

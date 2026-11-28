import cors from "cors";
import { existsSync } from "node:fs";
import express, {
  type Express,
  type Request,
  type Response
} from "express";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import type { AccessTokenService } from "./modules/identity/services/access-token.service.js";
import type { AccessTokenVerifier } from "./modules/identity/services/access-token-verification.service.js";
import type { Login } from "./modules/identity/services/login.service.js";
import type { PlatformAdminMfaService } from "./modules/identity/services/platform-admin-mfa.service.js";
import type { AuthenticatedAccountFinder } from "./middleware/authentication.js";
import type { AppConfig } from "./config/env.js";
import { createLogger, serializeSafeError } from "./logging/logger.js";
import type { RegisterLearner } from "./modules/identity/services/learner-registration.service.js";
import type { RegisterInstructor } from "./modules/identity/services/instructor-registration.service.js";
import type { RegisterInstitution } from "./modules/identity/services/institution-registration.service.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { registerRoutes } from "./routes/index.js";
import {
  registerLearner as defaultRegisterLearner
} from "./modules/identity/services/learner-registration.service.js";
import {
  registerInstructor as defaultRegisterInstructor
} from "./modules/identity/services/instructor-registration.service.js";
import {
  registerInstitution as defaultRegisterInstitution
} from "./modules/identity/services/institution-registration.service.js";
import {
  findAccountForAuthentication
} from "./modules/identity/repositories/account.repository.js";
import type { VerifyEmail } from "./modules/identity/controllers/email-verification.controller.js";
import type { ApplicationRouteServices } from "./modules/applications/routes/application.routes.js";
import type { CourseRouteServices } from "./modules/courses/routes/course.routes.js";
import type { AdminRouteServices } from "./modules/admin/routes/admin.routes.js";
import type { EnrollmentRouteServices } from "./modules/enrollments/routes/enrollment.routes.js";
import type { InstitutionWorkspaceServices } from "./modules/institutions/routes/institution.routes.js";
import type { CertificateRouteServices } from "./modules/certificates/routes/certificate.routes.js";
import type { StudentNotificationRouteServices } from "./modules/notifications/routes/student-notification.routes.js";
import type { PhysicalClassRouteServices } from "./modules/physical-classes/routes/physical-class.routes.js";
import type { LearnerProfileRouteServices } from "./modules/profile/routes/learner-profile.routes.js";
import type { InstructorWorkspaceServices } from "./modules/instructors/routes/instructor-workspace.routes.js";

const webDistDirectory = fileURLToPath(
  new URL("../../web/dist/", import.meta.url)
);
const webIndexFile = fileURLToPath(
  new URL("../../web/dist/index.html", import.meta.url)
);

export interface AppDependencies {
  config: Pick<
    AppConfig,
    | "NODE_ENV"
    | "CORS_ORIGIN"
    | "AUTHENTICATION_ENABLED"
  > &
    Partial<
      Pick<
        AppConfig,
        "DEMO_MODE" | "LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS"
      >
    >;
  isDatabaseConnected: () => boolean;
  isAuthenticationMigrationReady?: () => boolean;
  registerLearner?: RegisterLearner;
  registerInstructor?: RegisterInstructor;
  registerInstitution?: RegisterInstitution;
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
  login?: Login;
  platformAdminMfaService?: PlatformAdminMfaService;
  accessTokenService?: AccessTokenService;
  verifyAccessToken?: AccessTokenVerifier;
  findAuthenticatedAccount?: AuthenticatedAccountFinder;
  logger?: Logger;
}

function serializeRequest(request: Request): {
  id: string;
  method: string;
  route: string;
} {
  const route = request.route?.path;
  const requestPath = typeof request.url === "string"
    ? (request.url.split("?", 1)[0] ?? "")
    : "";
  const pathSegments = requestPath.split("/").filter(Boolean);
  const apiSection =
    pathSegments[0] === "api" && pathSegments[1] === "v1"
      ? pathSegments[2]
      : undefined;
  const safeApiSection =
    apiSection === "auth" || apiSection === "health" ? apiSection : undefined;

  return {
    id: typeof request.id === "string" ? request.id : "",
    method: request.method,
    route:
      typeof route === "string"
        ? route
        : safeApiSection
          ? `/api/v1/${safeApiSection}`
          : apiSection
            ? "/api/v1/<other>"
            : "<unmatched>"
  };
}

function serializeResponse(response: Response): { statusCode: number } {
  return { statusCode: response.statusCode };
}

export function createHttpLogger(logger: Logger) {
  return pinoHttp<Request, Response>({
    logger,
    genReqId: (_request, response) => {
      const requestId = response.getHeader("X-Request-Id");

      if (typeof requestId !== "string") {
        throw new Error("Request ID middleware must run before HTTP logging.");
      }

      return requestId;
    },
    customAttributeKeys: {
      reqId: "requestId"
    },
    serializers: {
      req: serializeRequest,
      res: serializeResponse,
      err: serializeSafeError
    },
    quietReqLogger: true,
    quietResLogger: true,
    customSuccessObject: (request, response, successObject) => ({
      req: request,
      res: response,
      responseTime: successObject.responseTime
    }),
    customErrorObject: (request, response, error, errorObject) => ({
      req: request,
      res: response,
      responseTime: errorObject.responseTime,
      errorType: serializeSafeError(error).type
    })
  });
}

export function createApp(dependencies: AppDependencies): Express {
  const app = express();
  const localDevelopmentAuthBypass =
    dependencies.config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS ?? false;
  const logger =
    dependencies.logger ?? createLogger(dependencies.config.NODE_ENV);

  app.disable("x-powered-by");
  app.use(requestIdMiddleware);
  app.use(createHttpLogger(logger));
  app.use(helmet());
  app.use(
    cors({
      origin: dependencies.config.CORS_ORIGIN,
      credentials: true
    })
  );
  app.use(express.json({ limit: "1mb" }));
  if (existsSync(webIndexFile)) {
    const serveWebAssets = express.static(webDistDirectory, { index: false });
    app.use((request, response, next) => {
      if (request.path === "/api" || request.path.startsWith("/api/")) {
        next();
        return;
      }

      serveWebAssets(request, response, next);
    });
    app.use((request, response, next) => {
      if (
        (request.method !== "GET" && request.method !== "HEAD") ||
        request.path === "/api" ||
        request.path.startsWith("/api/") ||
        !request.accepts("html")
      ) {
        next();
        return;
      }

      response.sendFile(webIndexFile, (error) => {
        if (error) {
          next(error);
        }
      });
    });
  }
  const registerLearner =
    dependencies.registerLearner ?? defaultRegisterLearner;
  const registerInstructor =
    dependencies.registerInstructor ?? defaultRegisterInstructor;
  const registerInstitution =
    dependencies.registerInstitution ?? defaultRegisterInstitution;

  registerRoutes(app, {
    ...dependencies,
    registerLearner,
    registerInstructor,
    registerInstitution,
    findAuthenticatedAccount:
      dependencies.findAuthenticatedAccount ?? findAccountForAuthentication,
    AUTHENTICATION_ENABLED: dependencies.config.AUTHENTICATION_ENABLED,
    DEMO_MODE: dependencies.config.DEMO_MODE ?? false,
    LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS:
      localDevelopmentAuthBypass,
    isAuthenticationMigrationReady:
      dependencies.isAuthenticationMigrationReady ?? (() => false)
  });

  return app;
}

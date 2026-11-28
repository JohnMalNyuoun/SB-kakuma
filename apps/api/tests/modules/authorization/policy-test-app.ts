import express, {
  type Express,
  type RequestHandler
} from "express";
import type { Logger } from "pino";
import { createHttpLogger } from "../../../src/app.js";
import { createLogger } from "../../../src/logging/logger.js";
import { errorHandler } from "../../../src/middleware/errors.js";
import { requestIdMiddleware } from "../../../src/middleware/requestId.js";

export function createPolicyTestApp(
  authenticatedUser: unknown,
  policies: RequestHandler[],
  routePath = "/protected",
  logger?: Logger
): Express {
  const app = express();
  const setAuthenticatedUser: RequestHandler = (
    request,
    _response,
    next
  ) => {
    if (authenticatedUser !== undefined) {
      Reflect.set(request, "authenticatedUser", authenticatedUser);
    }
    next();
  };

  app.use(requestIdMiddleware);
  app.use(createHttpLogger(logger ?? createLogger("test")));
  app.use(express.json());
  app.all(
    routePath,
    setAuthenticatedUser,
    ...policies,
    (_request, response) => {
      response.status(204).end();
    }
  );
  app.use(errorHandler);

  return app;
}

export function createAuthenticatedPolicyTestApp(
  authentication: RequestHandler,
  policies: RequestHandler[],
  routePath = "/protected",
  logger?: Logger
): Express {
  const app = express();

  app.use(requestIdMiddleware);
  app.use(createHttpLogger(logger ?? createLogger("test")));
  app.use(express.json());
  app.all(
    routePath,
    authentication,
    ...policies,
    (_request, response) => {
      response.status(204).end();
    }
  );
  app.use(errorHandler);

  return app;
}

import type { RequestHandler } from "express";
import { HttpError } from "./errors.js";

export function createAuthenticationReadinessMiddleware(
  authenticationEnabled: boolean,
  isAuthenticationMigrationReady: (() => boolean) | undefined = () => false
): RequestHandler {
  return (_request, _response, next) => {
    if (
      authenticationEnabled &&
      !isAuthenticationMigrationReady()
    ) {
      next(
        new HttpError(
          503,
          "SERVICE_UNAVAILABLE",
          "Authentication is not ready."
        )
      );
      return;
    }

    next();
  };
}

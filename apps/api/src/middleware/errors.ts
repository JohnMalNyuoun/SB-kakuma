import type {
  ApiErrorCode,
  ApiErrorDetails,
  ApiErrorResponse
} from "@skillbridge/shared";
import type {
  ErrorRequestHandler,
  RequestHandler
} from "express";
import { createApiMeta } from "../utils/apiResponse.js";

function classifyError(error: unknown): string {
  if (isMalformedJsonError(error)) {
    return "MalformedJsonError";
  }

  if (error instanceof HttpError) {
    return "HttpError";
  }

  return error instanceof Error ? "UnexpectedError" : "UnknownError";
}

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly details: ApiErrorDetails | undefined;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: ApiErrorDetails
  ) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const notFoundHandler: RequestHandler = (_request, _response, next) => {
  next(new HttpError(404, "NOT_FOUND", "API route not found."));
};

function isMalformedJsonError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "type" in error &&
    error.type === "entity.parse.failed"
  );
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  request,
  response,
  next
) => {
  void next;
  const normalizedError = isMalformedJsonError(error)
    ? new HttpError(
        400,
        "VALIDATION_ERROR",
        "Request body must contain valid JSON."
      )
    : error instanceof HttpError
      ? error
      : new HttpError(
          500,
          "INTERNAL_ERROR",
          "An unexpected error occurred."
        );
  const requestId = response.getHeader("X-Request-Id");
  const diagnosticFields = {
    errorCode: normalizedError.code,
    errorType: classifyError(error),
    statusCode: normalizedError.statusCode,
    ...(typeof requestId === "string" ? { requestId } : {})
  };

  if (normalizedError.statusCode >= 500) {
    request.log.error(diagnosticFields, "API request failed.");
  } else {
    request.log.warn(diagnosticFields, "API request rejected.");
  }

  const body: ApiErrorResponse = {
    success: false,
    error: {
      code: normalizedError.code,
      message: normalizedError.message,
      ...(normalizedError.details ? { details: normalizedError.details } : {})
    },
    meta: createApiMeta(response)
  };

  response.status(normalizedError.statusCode).json(body);
};

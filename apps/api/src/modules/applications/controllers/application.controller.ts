import type {
  ApiSuccessResponse,
  ApplicationDecisionRequest,
  ApplicationDecisionResult,
  ApplicationStatusRecord,
  InstitutionApplicationRequest,
  InstructorApplicationRequest
} from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../../../middleware/errors.js";
import { getAuthenticatedUser } from "../../authorization/policies/identity-authorization.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import {
  applicationDecisionSchema,
  institutionApplicationSchema,
  instructorApplicationSchema
} from "../validators/application.schema.js";
import {
  decideApplication,
  listOwnApplications,
  listPendingApplications,
  submitInstitutionApplication,
  submitInstructorApplication
} from "../services/application.service.js";

function applicationListResponse<T>(
  response: Parameters<RequestHandler>[1],
  data: T
): ApiSuccessResponse<T> {
  return {
    success: true,
    data,
    meta: createApiMeta(response)
  };
}

function getAccountId(request: Parameters<RequestHandler>[0]): string {
  const account = getAuthenticatedUser(request);
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account.id;
}

export function createInstructorApplicationController(
  submit = submitInstructorApplication
): RequestHandler {
  return async (request, response) => {
    const parsed = instructorApplicationSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Instructor application is invalid.");
    }

    const data: InstructorApplicationRequest = parsed.data;
    const application = await submit(getAccountId(request), data);
    response.status(201).json(applicationListResponse(response, application));
  };
}

export function createInstitutionApplicationController(
  submit = submitInstitutionApplication
): RequestHandler {
  return async (request, response) => {
    const parsed = institutionApplicationSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Institution application is invalid.");
    }

    const data: InstitutionApplicationRequest = parsed.data;
    const application = await submit(getAccountId(request), data);
    response.status(201).json(applicationListResponse(response, application));
  };
}

export function createOwnApplicationsController(
  list = listOwnApplications
): RequestHandler {
  return async (request, response) => {
    const applications: ApplicationStatusRecord[] = await list(getAccountId(request));
    response.status(200).json(applicationListResponse(response, applications));
  };
}

export function createPendingApplicationsController(
  list = listPendingApplications
): RequestHandler {
  return async (request, response) => {
    const kind = request.query.kind;
    if (
      kind !== undefined &&
      kind !== "instructor" &&
      kind !== "institution"
    ) {
      throw new HttpError(400, "VALIDATION_ERROR", "Application filter is invalid.");
    }

    const applications = await list(kind);
    response.status(200).json(applicationListResponse(response, applications));
  };
}

export function createApplicationDecisionController(
  decide = decideApplication
): RequestHandler {
  return async (request, response) => {
    const applicationId =
      typeof request.params.applicationId === "string"
        ? request.params.applicationId
        : "";
    if (!z.string().regex(/^[a-f\d]{24}$/i).safeParse(applicationId).success) {
      throw new HttpError(404, "NOT_FOUND", "Application was not found.");
    }

    const parsed = applicationDecisionSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Application decision is invalid."
      );
    }

    const decision: ApplicationDecisionRequest = parsed.data;
    const application = await decide(
      applicationId,
      getAccountId(request),
      decision
    );
    const data: ApplicationDecisionResult = { application };
    response.status(200).json(applicationListResponse(response, data));
  };
}

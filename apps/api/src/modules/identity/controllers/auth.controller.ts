import type {
  ApiErrorDetails,
  ApiFieldError,
  ApiSuccessResponse,
  LearnerRegistrationAccepted
} from "@skillbridge/shared";
import type { RequestHandler, Response } from "express";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import type { RegisterInstructor } from "../services/instructor-registration.service.js";
import type { RegisterLearner } from "../services/learner-registration.service.js";
import type { RegisterInstitution } from "../services/institution-registration.service.js";
import { institutionRegistrationSchema } from "../validators/institution-registration.schema.js";
import { instructorRegistrationSchema } from "../validators/instructor-registration.schema.js";
import { learnerRegistrationSchema } from "../validators/learner-registration.schema.js";

function createValidationDetails(issues: readonly {
  path: PropertyKey[];
  message: string;
  code: string;
}[]): ApiErrorDetails {
  const fields: ApiFieldError[] = issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join(".") : "body",
    message: issue.message,
    code: issue.code
  }));

  return { fields };
}

function acceptedResponse(
  response: Response
): ApiSuccessResponse<LearnerRegistrationAccepted> {
  return {
    success: true,
    data: { accepted: true },
    meta: createApiMeta(response)
  };
}

export function createRegistrationController(
  registerLearner: RegisterLearner
): RequestHandler {
  return async (request, response) => {
    const result = learnerRegistrationSchema.safeParse(request.body);

    if (!result.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Registration request is invalid.",
        createValidationDetails(result.error.issues)
      );
    }

    await registerLearner(result.data);
    response.status(202).json(acceptedResponse(response));
  };
}

export function createInstructorRegistrationController(
  registerInstructor: RegisterInstructor
): RequestHandler {
  return async (request, response) => {
    const result = instructorRegistrationSchema.safeParse(request.body);

    if (!result.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Instructor registration details are invalid.",
        createValidationDetails(result.error.issues)
      );
    }

    await registerInstructor(result.data);
    response.status(202).json(acceptedResponse(response));
  };
}

export function createInstitutionRegistrationController(
  registerInstitution: RegisterInstitution
): RequestHandler {
  return async (request, response) => {
    const result = institutionRegistrationSchema.safeParse(request.body);

    if (!result.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Institution registration details are invalid.",
        createValidationDetails(result.error.issues)
      );
    }

    await registerInstitution(result.data);
    response.status(202).json(acceptedResponse(response));
  };
}

import type {
  ApiErrorDetails,
  ApiFieldError,
  ApiSuccessResponse,
  PlatformAdminMfaVerificationResult
} from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import type { PlatformAdminMfaService } from "../services/platform-admin-mfa.service.js";
import { platformAdminMfaVerificationSchema } from "../validators/platform-admin-mfa.schema.js";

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

export function createPlatformAdminMfaVerificationController(
  mfaService: PlatformAdminMfaService | undefined
): RequestHandler {
  return async (request, response) => {
    const result = platformAdminMfaVerificationSchema.safeParse(request.body);
    if (!result.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Platform Admin verification request is invalid.",
        createValidationDetails(result.error.issues)
      );
    }
    if (!mfaService) {
      throw new HttpError(
        503,
        "SERVICE_UNAVAILABLE",
        "Platform Admin authentication is not ready."
      );
    }

    const data: PlatformAdminMfaVerificationResult =
      await mfaService.verify(
        result.data.challengeToken,
        result.data.code
      );
    const body: ApiSuccessResponse<PlatformAdminMfaVerificationResult> = {
      success: true,
      data,
      meta: createApiMeta(response)
    };
    response.status(200).json(body);
  };
}

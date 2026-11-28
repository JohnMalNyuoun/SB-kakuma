import type {
  ApiSuccessResponse,
  EmailVerificationRequest,
  EmailVerificationResult
} from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import { z } from "zod";

const emailVerificationSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
}).strict();

export type VerifyEmail = (token: string) => Promise<void>;

export function createEmailVerificationController(
  verifyEmail: VerifyEmail
): RequestHandler {
  return async (request, response) => {
    const result = emailVerificationSchema.safeParse(request.body);

    if (!result.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Email verification request is invalid."
      );
    }

    const bodyData: EmailVerificationRequest = result.data;
    await verifyEmail(bodyData.token);

    const body: ApiSuccessResponse<EmailVerificationResult> = {
      success: true,
      data: { verified: true },
      meta: createApiMeta(response)
    };

    response.status(200).json(body);
  };
}

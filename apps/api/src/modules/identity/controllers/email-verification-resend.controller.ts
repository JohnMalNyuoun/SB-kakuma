import type {
  ApiSuccessResponse,
  EmailVerificationResendResult
} from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import { getAuthenticatedUser } from "../../authorization/policies/identity-authorization.js";

export type ResendVerificationEmail = (account: {
  id: string;
  email: string;
  fullName: string;
}) => Promise<string | void>;

export function createEmailVerificationResendController(
  resend: ResendVerificationEmail
): RequestHandler {
  return async (request, response) => {
    const account = getAuthenticatedUser(request);
    if (!account) {
      throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
    }

    const delivery = await resend({
      id: account.id,
      email: account.email,
      fullName: account.fullName
    });

    const body: ApiSuccessResponse<EmailVerificationResendResult> = {
      success: true,
      data: {
        accepted: true,
        ...(typeof delivery === "string"
          ? { demoVerificationUrl: delivery }
          : {})
      },
      meta: createApiMeta(response)
    };
    response.status(202).json(body);
  };
}

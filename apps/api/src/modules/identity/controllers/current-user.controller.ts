import type {
  ApiSuccessResponse,
  CurrentUserResult
} from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import { hasPersistedEmailVerification } from "../../authorization/policies/identity-authorization.js";

export const currentUserController: RequestHandler = (
  request,
  response
) => {
  if (!request.authenticatedUser) {
    throw new HttpError(
      401,
      "UNAUTHORIZED",
      "Authentication is required."
    );
  }

  const { id, email, fullName, role, status, emailVerifiedAt } =
    request.authenticatedUser;
  const body: ApiSuccessResponse<CurrentUserResult> = {
    success: true,
    data: {
      account: {
        id,
        email,
        fullName,
        role,
        status,
        emailVerified: hasPersistedEmailVerification(emailVerifiedAt)
      }
    },
    meta: createApiMeta(response)
  };

  response.status(200).json(body);
};

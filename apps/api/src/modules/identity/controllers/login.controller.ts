import type {
  ApiErrorDetails,
  ApiFieldError,
  ApiSuccessResponse,
  LoginResponse
} from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import type { AccessTokenService } from "../services/access-token.service.js";
import type { Login } from "../services/login.service.js";
import type { PlatformAdminMfaService } from "../services/platform-admin-mfa.service.js";
import { loginSchema } from "../validators/login.schema.js";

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

export function createLoginController(
  loginService: Login,
  accessTokenService: AccessTokenService | undefined,
  authenticationEnabled: boolean,
  platformAdminMfaService?: PlatformAdminMfaService
): RequestHandler {
  return async (request, response) => {
    const result = loginSchema.safeParse(request.body);

    if (!result.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Login request is invalid.",
        createValidationDetails(result.error.issues)
      );
    }

    if (authenticationEnabled && !accessTokenService) {
      throw new HttpError(
        503,
        "SERVICE_UNAVAILABLE",
        "Authentication is not ready."
      );
    }

    const verifiedLogin = await loginService(result.data);
    let data: LoginResponse;
    if (authenticationEnabled) {
      if (!accessTokenService) {
        throw new HttpError(
          503,
          "SERVICE_UNAVAILABLE",
          "Authentication is not ready."
        );
      }

      if (verifiedLogin.account.role === "platform_admin") {
        if (!platformAdminMfaService) {
          throw new HttpError(
            503,
            "SERVICE_UNAVAILABLE",
            "Platform Admin authentication is not ready."
          );
        }
        data = await platformAdminMfaService.begin(verifiedLogin);
      } else {
        data = {
          accessToken: await accessTokenService.issue(verifiedLogin),
          tokenType: "Bearer",
          expiresInSeconds: accessTokenService.expiresInSeconds,
          account: verifiedLogin.account
        };
      }
    } else {
      data = { account: verifiedLogin.account };
    }

    const body: ApiSuccessResponse<LoginResponse> = {
      success: true,
      data,
      meta: createApiMeta(response)
    };

    response.status(200).json(body);
  };
}

import type { AppConfig } from "../../../config/env.js";
import { createEmailVerificationLinkSender } from "./email-verification-link.sender.js";
import { createConfiguredResendEmailVerificationSender } from "./resend-email-verification.sender.js";
import type { EmailVerificationSender } from "./learner-registration.service.js";

type EmailVerificationSenderConfig = Pick<
  AppConfig,
  | "DEMO_MODE"
  | "DEMO_WEB_APP_ORIGIN"
  | "CORS_ORIGIN"
  | "NODE_ENV"
  | "RESEND_API_KEY"
  | "RESEND_FROM"
  | "WEB_APP_ORIGIN"
>;

const LOCAL_WEB_APP_ORIGIN = "http://localhost:5173";

export function createEmailVerificationSender(
  config: EmailVerificationSenderConfig
): EmailVerificationSender | undefined {
  if (config.DEMO_MODE) {
    return config.DEMO_WEB_APP_ORIGIN
      ? createEmailVerificationLinkSender(config.DEMO_WEB_APP_ORIGIN)
      : undefined;
  }

  const configuredSender =
    createConfiguredResendEmailVerificationSender(config);
  if (configuredSender) {
    return configuredSender;
  }

  if (config.NODE_ENV === "development") {
    return createEmailVerificationLinkSender(
      config.WEB_APP_ORIGIN ??
        config.CORS_ORIGIN[0] ??
        LOCAL_WEB_APP_ORIGIN
    );
  }

  return undefined;
}

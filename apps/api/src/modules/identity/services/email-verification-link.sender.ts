import type {
  EmailVerificationSender,
  VerificationEmail
} from "./learner-registration.service.js";

export function createEmailVerificationLinkSender(
  webAppOrigin: string
): EmailVerificationSender {
  return async (message: VerificationEmail) => {
    const verificationUrl = new URL("/verify-email", webAppOrigin);
    verificationUrl.searchParams.set("token", message.token);
    return verificationUrl.toString();
  };
}

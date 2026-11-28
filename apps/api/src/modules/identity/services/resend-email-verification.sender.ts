import type {
  EmailVerificationSender,
  VerificationEmail
} from "./learner-registration.service.js";

const RESEND_EMAILS_URL = "https://api.resend.com/emails";

export interface ResendEmailVerificationConfiguration {
  apiKey: string;
  from: string;
  webAppOrigin: string;
}

export interface ResendEmailVerificationSettings {
  RESEND_API_KEY: string | undefined;
  RESEND_FROM: string | undefined;
  WEB_APP_ORIGIN: string | undefined;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function createResendEmailVerificationSender(
  configuration: ResendEmailVerificationConfiguration,
  send: typeof fetch = fetch
): EmailVerificationSender {
  return async (message: VerificationEmail) => {
    const verificationUrl = new URL("/verify-email", configuration.webAppOrigin);
    verificationUrl.searchParams.set("token", message.token);
    const safeName = escapeHtml(message.displayName);
    const safeUrl = escapeHtml(verificationUrl.toString());
    const expiry = message.expiresAt.toISOString();

    const response = await send(RESEND_EMAILS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${configuration.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: configuration.from,
        to: [message.email],
        subject: "Verify your SkillBridge email",
        text:
          `Hello ${message.displayName},\n\n` +
          `Verify your SkillBridge account: ${verificationUrl.toString()}\n\n` +
          `This link expires at ${expiry}.`,
        html:
          `<p>Hello ${safeName},</p>` +
          `<p><a href="${safeUrl}">Verify your SkillBridge account</a></p>` +
          `<p>This link expires at ${escapeHtml(expiry)}.</p>`
      }),
      signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok) {
      throw new Error(`Resend email delivery failed with HTTP ${response.status}.`);
    }
  };
}

export function createConfiguredResendEmailVerificationSender(
  settings: ResendEmailVerificationSettings,
  send: typeof fetch = fetch
): EmailVerificationSender | undefined {
  const { RESEND_API_KEY, RESEND_FROM, WEB_APP_ORIGIN } = settings;
  if (!RESEND_API_KEY || !RESEND_FROM || !WEB_APP_ORIGIN) {
    return undefined;
  }

  return createResendEmailVerificationSender(
    {
      apiKey: RESEND_API_KEY,
      from: RESEND_FROM,
      webAppOrigin: WEB_APP_ORIGIN
    },
    send
  );
}

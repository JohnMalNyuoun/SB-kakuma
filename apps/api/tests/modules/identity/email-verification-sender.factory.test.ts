import { describe, expect, it } from "vitest";
import { createEmailVerificationSender } from "../../../src/modules/identity/services/email-verification-sender.factory.js";

const verificationMessage = {
  email: "learner@example.org",
  displayName: "Ada Learner",
  token: "one-time-verification-token",
  expiresAt: new Date("2026-11-27T00:00:00.000Z")
};

describe("email verification sender configuration", () => {
  it("creates local verification links without email settings", async () => {
    const sender = createEmailVerificationSender({
      NODE_ENV: "development",
      DEMO_MODE: false,
      DEMO_WEB_APP_ORIGIN: undefined,
      CORS_ORIGIN: ["http://localhost:5173"],
      RESEND_API_KEY: undefined,
      RESEND_FROM: undefined,
      WEB_APP_ORIGIN: undefined
    });
    if (!sender) {
      throw new Error("Expected local development verification sender.");
    }
    await expect(sender(verificationMessage)).resolves.toBe(
      "http://localhost:5173/verify-email?token=one-time-verification-token"
    );
  });

  it("does not expose local verification links outside development or demo mode", () => {
    const sender = createEmailVerificationSender({
      NODE_ENV: "production",
      DEMO_MODE: false,
      DEMO_WEB_APP_ORIGIN: undefined,
      CORS_ORIGIN: ["http://localhost:5173"],
      RESEND_API_KEY: undefined,
      RESEND_FROM: undefined,
      WEB_APP_ORIGIN: undefined
    });

    expect(sender).toBeUndefined();
  });

  it("keeps the configured demo origin for demo verification links", async () => {
    const sender = createEmailVerificationSender({
      NODE_ENV: "demo",
      DEMO_MODE: true,
      DEMO_WEB_APP_ORIGIN: "https://demo.skillbridge.example",
      CORS_ORIGIN: ["https://demo.skillbridge.example"],
      RESEND_API_KEY: undefined,
      RESEND_FROM: undefined,
      WEB_APP_ORIGIN: undefined
    });

    await expect(sender?.(verificationMessage)).resolves.toBe(
      "https://demo.skillbridge.example/verify-email?token=one-time-verification-token"
    );
  });
});

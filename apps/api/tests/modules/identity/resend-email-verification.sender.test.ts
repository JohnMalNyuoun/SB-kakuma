import { describe, expect, it, vi } from "vitest";
import {
  createConfiguredResendEmailVerificationSender,
  createResendEmailVerificationSender
} from "../../../src/modules/identity/services/resend-email-verification.sender.js";

describe("Resend email verification sender", () => {
  it("sends a verification link through Resend with safely escaped HTML", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 200 })
    );
    const sender = createResendEmailVerificationSender({
      apiKey: "test-api-key",
      from: "SkillBridge <verify@example.org>",
      webAppOrigin: "https://learn.example.org"
    }, send);

    await sender({
      email: "learner@example.org",
      displayName: "Ada <Learner>",
      token: "secret-verification-token",
      expiresAt: new Date("2026-11-27T06:00:00.000Z")
    });

    expect(send).toHaveBeenCalledOnce();
    const [url, options] = send.mock.calls[0] ?? [];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(options?.headers).get("Authorization"))
      .toBe("Bearer test-api-key");
    const body = JSON.parse(String(options?.body)) as {
      from: string;
      to: string[];
      html: string;
      text: string;
    };
    expect(body.from).toBe("SkillBridge <verify@example.org>");
    expect(body.to).toEqual(["learner@example.org"]);
    expect(body.html).toContain("Ada &lt;Learner&gt;");
    expect(body.html).toContain(
      "https://learn.example.org/verify-email?token=secret-verification-token"
    );
    expect(body.text).toContain("secret-verification-token");
  });

  it("reports provider rejection without reading or exposing the response body", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("sensitive provider details", { status: 503 })
    );
    const sender = createResendEmailVerificationSender({
      apiKey: "test-api-key",
      from: "verify@example.org",
      webAppOrigin: "https://learn.example.org"
    }, send);

    await expect(sender({
      email: "learner@example.org",
      displayName: "Ada",
      token: "secret-token",
      expiresAt: new Date("2026-11-27T06:00:00.000Z")
    })).rejects.toThrow("HTTP 503");
  });

  it("only composes a sender when every provider setting is configured", () => {
    expect(createConfiguredResendEmailVerificationSender({
      RESEND_API_KEY: undefined,
      RESEND_FROM: undefined,
      WEB_APP_ORIGIN: undefined
    })).toBeUndefined();
    expect(createConfiguredResendEmailVerificationSender({
      RESEND_API_KEY: "test-api-key",
      RESEND_FROM: "verify@example.org",
      WEB_APP_ORIGIN: "https://learn.example.org"
    })).toBeTypeOf("function");
  });
});

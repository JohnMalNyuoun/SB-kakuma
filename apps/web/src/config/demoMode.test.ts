import { describe, expect, it } from "vitest";
import { getVerificationPath } from "./demoMode";

describe("verification link handling", () => {
  it("keeps a verification token on the current origin", () => {
    expect(
      getVerificationPath(
        `${window.location.origin}/verify-email?token=demo-token`
      )
    ).toBe("/verify-email?token=demo-token");
  });

  it("rejects links that could navigate away from the current origin", () => {
    expect(
      getVerificationPath(
        "https://attacker.example/verify-email?token=demo-token"
      )
    ).toBeNull();
    expect(
      getVerificationPath(
        `${window.location.origin}/not-verify?token=demo-token`
      )
    ).toBeNull();
  });
});

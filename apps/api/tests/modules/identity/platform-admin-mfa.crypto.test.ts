import { describe, expect, it } from "vitest";
import {
  createAuthenticatorUri,
  createRecoveryCode,
  createTotpCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode
} from "../../../src/modules/identity/services/platform-admin-mfa.crypto.js";

const encryptionKey = Buffer.from(
  "0123456789abcdef0123456789abcdef"
);

describe("Platform Admin MFA cryptography", () => {
  it("matches the RFC 6238 SHA-1 test vector and validates the adjacent time window", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const now = new Date(59_000);

    expect(createTotpCode(secret, now)).toBe("287082");
    expect(verifyTotpCode(secret, "287082", now)).toBe(1);
    expect(verifyTotpCode(secret, "000000", now)).toBeUndefined();
  });

  it("encrypts TOTP secrets with authenticated encryption and rejects tampering", () => {
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret, encryptionKey);
    const parts = encrypted.split(".");
    const ciphertext = parts[3];
    if (!ciphertext) {
      throw new Error("Expected an encrypted TOTP secret.");
    }
    const replacement = ciphertext[0] === "A" ? "B" : "A";
    parts[3] = `${replacement}${ciphertext.slice(1)}`;

    expect(encrypted).not.toContain(secret);
    expect(decryptTotpSecret(encrypted, encryptionKey)).toBe(secret);
    expect(() =>
      decryptTotpSecret(parts.join("."), encryptionKey)
    ).toThrow(/cannot be decrypted/);
  });

  it("generates one-time recovery material and an authenticator URI", () => {
    const secret = generateTotpSecret();
    const recoveryCode = createRecoveryCode();
    const uri = createAuthenticatorUri("admin@example.org", secret);

    expect(recoveryCode).toMatch(/^[A-Z0-9_-]{13,16}$/);
    expect(hashRecoveryCode(recoveryCode, encryptionKey)).toBe(
      hashRecoveryCode(recoveryCode.toLowerCase(), encryptionKey)
    );
    expect(uri).toContain("otpauth://totp/");
    expect(uri).toContain("issuer=SkillBridge");
    expect(uri).toContain(`secret=${secret}`);
  });
});

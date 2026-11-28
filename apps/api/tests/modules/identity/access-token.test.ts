import { jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config/env.js";
import { createJwtSigningConfiguration } from "../../../src/config/jwt.js";
import {
  createAccessTokenService
} from "../../../src/modules/identity/services/access-token.service.js";
import type { VerifiedLogin } from "../../../src/modules/identity/services/login.service.js";

const signingSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");
const currentTime = Date.UTC(2026, 10, 25, 10, 0, 0);

const verifiedLogin: VerifiedLogin = {
  account: {
    id: "trusted-account-id",
    email: "private@example.org",
    fullName: "Private Name",
    role: "instructor",
    status: "active"
  },
  authVersion: 7
};

function createTestConfiguration(
  JWT_ACCESS_TOKEN_TTL_SECONDS = "600"
) {
  const config = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    AUTHENTICATION_ENABLED: "true",
    JWT_SIGNING_SECRET: signingSecret,
    JWT_ISSUER: "https://api.skillbridge.test",
    JWT_AUDIENCE: "skillbridge-api-test",
    JWT_KEY_ID: "test-hs256-v1",
    JWT_ACCESS_TOKEN_TTL_SECONDS
  });

  return createJwtSigningConfiguration(config);
}

describe("access-token service", () => {
  it("issues HS256 tokens with only the approved claims and configured lifetime", async () => {
    const configuration = createTestConfiguration("120");
    const service = createAccessTokenService(
      configuration,
      () => currentTime
    );
    const token = await service.issue(verifiedLogin);
    const { payload, protectedHeader } = await jwtVerify(
      token,
      configuration.secret,
      {
        algorithms: ["HS256"],
        issuer: configuration.issuer,
        audience: configuration.audience,
        currentDate: new Date(currentTime)
      }
    );
    const issuedAt = Math.floor(currentTime / 1000);

    expect(protectedHeader).toMatchObject({
      alg: "HS256",
      typ: "JWT",
      kid: "test-hs256-v1"
    });
    expect(payload).toEqual({
      iss: configuration.issuer,
      aud: configuration.audience,
      sub: verifiedLogin.account.id,
      role: verifiedLogin.account.role,
      av: verifiedLogin.authVersion,
      iat: issuedAt,
      exp: issuedAt + 120
    });
    expect(service.expiresInSeconds).toBe(120);
    expect(JSON.stringify(payload)).not.toContain(verifiedLogin.account.email);
    expect(JSON.stringify(payload)).not.toContain(verifiedLogin.account.fullName);
  });

  it("rejects expired tokens", async () => {
    const configuration = createTestConfiguration("60");
    const token = await createAccessTokenService(
      configuration,
      () => currentTime
    ).issue(verifiedLogin);

    await expect(
      jwtVerify(token, configuration.secret, {
        algorithms: ["HS256"],
        issuer: configuration.issuer,
        audience: configuration.audience,
        currentDate: new Date(currentTime + 61_000)
      })
    ).rejects.toMatchObject({ code: "ERR_JWT_EXPIRED" });
  });

  it.each(["pending_verification", "active"] as const)(
    "issues tokens for %s accounts",
    async (status) => {
      const service = createAccessTokenService(
        createTestConfiguration(),
        () => currentTime
      );

      await expect(
        service.issue({
          ...verifiedLogin,
          account: { ...verifiedLogin.account, status }
        })
      ).resolves.toEqual(expect.any(String));
    }
  );

  it.each(["suspended", "disabled", "closed"] as const)(
    "refuses token issuance for %s accounts",
    async (status) => {
      const service = createAccessTokenService(
        createTestConfiguration(),
        () => currentTime
      );

      await expect(
        service.issue({
          ...verifiedLogin,
          account: { ...verifiedLogin.account, status }
        })
      ).rejects.toThrow("Account is not eligible");
    }
  );

  it("rejects role values outside the shared role set", async () => {
    const service = createAccessTokenService(
      createTestConfiguration(),
      () => currentTime
    );
    const invalidLogin = {
      ...verifiedLogin,
      account: { ...verifiedLogin.account, role: "owner" }
    } as unknown as VerifiedLogin;

    await expect(service.issue(invalidLogin)).rejects.toThrow(
      "Account is not eligible"
    );
  });

  it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid authVersion value %s",
    async (authVersion) => {
      const service = createAccessTokenService(
        createTestConfiguration(),
        () => currentTime
      );

      await expect(
        service.issue({ ...verifiedLogin, authVersion })
      ).rejects.toThrow("Account is not eligible");
    }
  );
});

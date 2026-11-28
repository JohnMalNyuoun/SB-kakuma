import { Writable } from "node:stream";
import type { JWTPayload, JWTHeaderParameters } from "jose";
import { SignJWT } from "jose";
import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createJwtSigningConfiguration } from "../../../src/config/jwt.js";
import { createLogger } from "../../../src/logging/logger.js";
import {
  createAuthenticationMiddleware
} from "../../../src/middleware/authentication.js";
import type { AuthenticatedAccountRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import {
  requireAuthentication,
  requireRole
} from "../../../src/modules/authorization/policies/identity-authorization.js";
import {
  createAccessTokenService
} from "../../../src/modules/identity/services/access-token.service.js";
import {
  createAccessTokenVerifier
} from "../../../src/modules/identity/services/access-token-verification.service.js";
import type { VerifiedLogin } from "../../../src/modules/identity/services/login.service.js";
import { createApp } from "../../../src/app.js";
import type { AuthenticatedAccountFinder } from "../../../src/middleware/authentication.js";
import type { Request, RequestHandler, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createAuthenticatedPolicyTestApp } from "../authorization/policy-test-app.js";

const signingSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");
const signingKey = Buffer.from(signingSecret, "base64url");
const alternateSigningKey = Buffer.from(
  "abcdef0123456789abcdef0123456789"
);
const now = Date.UTC(2026, 10, 25, 10, 0, 0);
const issuedAt = Math.floor(now / 1000);
const accountId = "65a1b2c3d4e5f67890123456";
const audience = "skillbridge-api-test";
const issuer = "https://api.skillbridge.test";

const config = loadConfig({
  NODE_ENV: "test",
  MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
  AUTHENTICATION_ENABLED: "true",
  JWT_SIGNING_SECRET: signingSecret,
  JWT_ISSUER: issuer,
  JWT_AUDIENCE: audience,
  JWT_KEY_ID: "test-hs256-v1",
  JWT_ACCESS_TOKEN_TTL_SECONDS: "600"
});
const jwtConfiguration = createJwtSigningConfiguration(config);
const tokenService = createAccessTokenService(
  jwtConfiguration,
  () => now
);
const tokenVerifier = createAccessTokenVerifier(
  jwtConfiguration,
  () => now
);

const currentAccount: AuthenticatedAccountRecord = {
  id: accountId,
  email: "private@example.org",
  displayName: "Private User",
  role: "learner",
  status: "active",
  authVersion: 4,
  emailVerifiedAt: new Date("2025-01-01T00:00:00.000Z")
};

const verifiedLogin: VerifiedLogin = {
  account: {
    id: currentAccount.id,
    email: currentAccount.email,
    fullName: currentAccount.displayName,
    role: currentAccount.role,
    status: currentAccount.status
  },
  authVersion: 4
};

const basePayload: JWTPayload = {
  iss: issuer,
  aud: audience,
  sub: accountId,
  role: "learner",
  av: 4,
  iat: issuedAt,
  exp: issuedAt + 600
};

function createTestApp(options: {
  isDatabaseConnected?: () => boolean;
  findAccount?: AuthenticatedAccountFinder;
  logger?: ReturnType<typeof createLogger>;
  verifyAccessToken?: typeof tokenVerifier | undefined;
} = {}) {
  const appConfig: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED"
  > = config;
  const verifyAccessToken = Object.prototype.hasOwnProperty.call(
    options,
    "verifyAccessToken"
  )
    ? options.verifyAccessToken
    : tokenVerifier;

  return createApp({
    config: appConfig,
    isDatabaseConnected: options.isDatabaseConnected ?? (() => true),
    isAuthenticationMigrationReady: () => true,
    ...(verifyAccessToken ? { verifyAccessToken } : {}),
    findAuthenticatedAccount:
      options.findAccount ?? (async () => currentAccount),
    ...(options.logger ? { logger: options.logger } : {})
  });
}

function loginForAccount(
  account: AuthenticatedAccountRecord,
  authVersion = 4
): VerifiedLogin {
  return {
    account: {
      id: account.id,
      email: account.email,
      fullName: account.displayName,
      role: account.role,
      status: account.status
    },
    authVersion
  };
}

function createAuthorizationPolicyApp(
  account: AuthenticatedAccountRecord,
  policies: RequestHandler[]
) {
  const authentication = createAuthenticationMiddleware({
    verifyAccessToken: tokenVerifier,
    findAccount: async (accountIdToFind) =>
      accountIdToFind === account.id ? account : null,
    isDatabaseConnected: () => true
  });

  return createAuthenticatedPolicyTestApp(authentication, policies);
}

function signPayload(
  payload: JWTPayload,
  header: JWTHeaderParameters = {
    alg: "HS256",
    typ: "JWT",
    kid: "test-hs256-v1"
  },
  key: Uint8Array = signingKey
): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader(header)
    .sign(key);
}

function getMe(token: string) {
  return request(createTestApp())
    .get("/api/v1/auth/me")
    .set("Authorization", `Bearer ${token}`);
}

async function getRawAuthorizationError(
  authorization: string
): Promise<unknown> {
  const middleware = createAuthenticationMiddleware({
    verifyAccessToken: tokenVerifier,
    findAccount: async () => currentAccount,
    isDatabaseConnected: () => true
  });
  let error: unknown;

  await middleware(
    { get: () => authorization } as unknown as Request,
    {} as Response,
    (nextError?: unknown) => {
      error = nextError;
    }
  );

  return error;
}

describe("authenticated user endpoint", () => {
  it.each(["active", "pending_verification"] as const)(
    "accepts a valid token for %s accounts and returns only safe current account data",
    async (status) => {
      const account = {
        ...currentAccount,
        status,
        emailVerifiedAt:
          status === "active" ? currentAccount.emailVerifiedAt : null
      };
      const login: VerifiedLogin = {
        ...verifiedLogin,
        account: { ...verifiedLogin.account, status }
      };
      const token = await tokenService.issue(login);
      const findAccount = vi.fn(async () => account);
      const app = createTestApp({ findAccount });

      const response = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      expect(findAccount).toHaveBeenCalledWith(accountId);
      expect(response.body.data.account).toEqual({
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: account.role,
        status,
        emailVerified: status === "active"
      });
      expect(response.body.data.account).not.toHaveProperty("passwordHash");
      expect(response.body.data.account).not.toHaveProperty("authVersion");
      expect(response.body.meta.requestId).toBe(
        response.headers["x-request-id"]
      );
    }
  );

  it("rejects a Platform Admin token until MFA is persisted as enabled", async () => {
    const adminAccount: AuthenticatedAccountRecord = {
      ...currentAccount,
      role: "platform_admin",
      platformAdminMfaEnabled: false
    };
    const token = await tokenService.issue(loginForAccount(adminAccount));

    await request(
      createTestApp({ findAccount: async () => adminAccount })
    )
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);
  });

  it("accepts a Platform Admin token only after MFA is persisted as enabled", async () => {
    const adminAccount: AuthenticatedAccountRecord = {
      ...currentAccount,
      role: "platform_admin",
      platformAdminMfaEnabled: true
    };
    const token = await tokenService.issue(loginForAccount(adminAccount));

    const response = await request(
      createTestApp({ findAccount: async () => adminAccount })
    )
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(response.body.data.account.role).toBe("platform_admin");
  });

  it.each([
    ["null", null],
    ["future", new Date(Date.now() + 60_000)]
  ])(
    "reports a %s verification timestamp as unverified",
    async (_label, emailVerifiedAt) => {
      const token = await tokenService.issue(verifiedLogin);
      const response = await request(
        createTestApp({
          findAccount: async () => ({ ...currentAccount, emailVerifiedAt })
        })
      )
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      expect(response.body.data.account.emailVerified).toBe(false);
    }
  );

  it("rejects requests without a bearer token", async () => {
    await request(createTestApp())
      .get("/api/v1/auth/me")
      .expect(401)
      .expect(({ body }) => {
        expect(body.error.code).toBe("UNAUTHORIZED");
      });
  });

  describe("authentication and authorization middleware composition", () => {
      it("allows an active authenticated user with the required role", async () => {
        const token = await tokenService.issue(loginForAccount(currentAccount));
        const app = createAuthorizationPolicyApp(currentAccount, [
          requireRole("learner")
        ]);

        await request(app)
          .get("/protected")
          .set("Authorization", `Bearer ${token}`)
          .expect(204);
      });

      it("allows active accounts without a persisted verification timestamp", async () => {
        const legacyAccount = { ...currentAccount, emailVerifiedAt: null };
        const token = await tokenService.issue(loginForAccount(legacyAccount));
        const app = createAuthorizationPolicyApp(legacyAccount, [
          requireAuthentication()
        ]);

        await request(app)
          .get("/protected")
          .set("Authorization", `Bearer ${token}`)
          .expect(204);
      });

      it("does not expose an email-verification resend endpoint", async () => {
        const legacyAccount = { ...currentAccount, emailVerifiedAt: null };
        const token = await tokenService.issue(loginForAccount(legacyAccount));
        const app = createTestApp({
          findAccount: async () => legacyAccount
        });

        await request(app)
          .post("/api/v1/auth/resend-verification")
          .set("Authorization", `Bearer ${token}`)
          .expect(404);
      });

      it("forbids an authenticated user with a disallowed role", async () => {
        const token = await tokenService.issue(loginForAccount(currentAccount));
        const app = createAuthorizationPolicyApp(currentAccount, [
          requireRole("platform_admin")
        ]);
        const response = await request(app)
          .get("/protected")
          .set("Authorization", `Bearer ${token}`)
          .expect(403);

        expect(response.body.error.code).toBe("FORBIDDEN");
      });

      it("allows pending users through authentication without email verification", async () => {
        const pendingAccount = {
          ...currentAccount,
          status: "pending_verification" as const
        };
        const token = await tokenService.issue(loginForAccount(pendingAccount));
        const app = createAuthorizationPolicyApp(pendingAccount, [
          requireAuthentication()
        ]);
        await request(app)
          .get("/protected")
          .set("Authorization", `Bearer ${token}`)
          .expect(204);
      });

      it.each([
        ["missing", undefined],
        ["invalid", "Bearer not.a.jwt"]
      ] as const)(
        "rejects %s authentication before role authorization",
        async (_description, authorization) => {
          const app = createAuthorizationPolicyApp(currentAccount, [
            requireRole("learner")
          ]);
          const testRequest = request(app).get("/protected");

          if (authorization) {
            testRequest.set("Authorization", authorization);
          }

          const response = await testRequest.expect(401);
          expect(response.body.error.code).toBe("UNAUTHORIZED");
        }
      );

      it("does not authorize from a forged role in parsed JSON request data", async () => {
        const token = await tokenService.issue(loginForAccount(currentAccount));
        const app = createAuthorizationPolicyApp(currentAccount, [
          requireRole("platform_admin")
        ]);
        const response = await request(app)
          .post("/protected")
          .set("Authorization", `Bearer ${token}`)
          .send({ role: "platform_admin" })
          .expect(403);

        expect(response.body.error.code).toBe("FORBIDDEN");
      });
  });

  it.each([
    ["alternative scheme", (token: string) => `Basic ${token}`],
    ["extra fields", (token: string) => `Bearer ${token} extra`],
    ["repeated separator whitespace", (token: string) => `Bearer  ${token}`],
    ["tab separator whitespace", (token: string) => `Bearer\t${token}`]
  ])("rejects authorization headers with %s", async (_case, formatHeader) => {
    const token = await tokenService.issue(verifiedLogin);

    await request(createTestApp())
      .get("/api/v1/auth/me")
      .set("Authorization", formatHeader(token))
      .expect(401);
  });

  it.each([
    ["leading whitespace", (token: string) => ` Bearer ${token}`],
    ["trailing whitespace", (token: string) => `Bearer ${token} `]
  ])("rejects raw authorization values with %s", async (_case, formatHeader) => {
    const token = await tokenService.issue(verifiedLogin);
    const error = await getRawAuthorizationError(formatHeader(token));

    expect(error).toEqual(
      expect.objectContaining({
        statusCode: 401,
        code: "UNAUTHORIZED"
      })
    );
  });

  it("accepts a correctly formatted Bearer authorization header", async () => {
    const token = await tokenService.issue(verifiedLogin);

    await request(createTestApp())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
  });

  it("rejects malformed tokens without querying the account", async () => {
    const findAccount = vi.fn(async () => currentAccount);
    const app = createTestApp({ findAccount });

    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer not.a.jwt")
      .expect(401);
    expect(findAccount).not.toHaveBeenCalled();
  });

  it.each([
    ["expired", { ...basePayload, iat: issuedAt - 601, exp: issuedAt - 1 }],
    ["issued beyond clock tolerance", {
      ...basePayload,
      iat: issuedAt + 6,
      exp: issuedAt + 606
    }],
    ["lifetime beyond maximum", {
      ...basePayload,
      exp: issuedAt + 601
    }],
    ["wrong issuer", { ...basePayload, iss: "https://other.example.test" }],
    ["wrong audience", { ...basePayload, aud: "other-api" }],
    ["missing subject", {
      iss: issuer,
      aud: audience,
      role: "learner",
      av: 4,
      iat: issuedAt,
      exp: issuedAt + 600
    }],
    ["missing role", {
      iss: issuer,
      aud: audience,
      sub: accountId,
      av: 4,
      iat: issuedAt,
      exp: issuedAt + 600
    }],
    ["missing authVersion", {
      iss: issuer,
      aud: audience,
      sub: accountId,
      role: "learner",
      iat: issuedAt,
      exp: issuedAt + 600
    }],
    ["missing issued-at", {
      iss: issuer,
      aud: audience,
      sub: accountId,
      role: "learner",
      av: 4,
      exp: issuedAt + 600
    }],
    ["missing expiration", {
      iss: issuer,
      aud: audience,
      sub: accountId,
      role: "learner",
      av: 4,
      iat: issuedAt
    }],
    ["fractional authVersion", { ...basePayload, av: 1.5 }],
    ["negative authVersion", { ...basePayload, av: -1 }],
    ["unsupported role", { ...basePayload, role: "owner" }],
    ["extra sensitive claim", { ...basePayload, email: "private@example.org" }]
  ] as const)(
    "rejects tokens with %s claims",
    async (_description, payload) => {
      const token = await signPayload(payload);

      await getMe(token).expect(401);
    }
  );

  it("accepts the exact issued-at tolerance and maximum-lifetime boundaries", async () => {
    const token = await signPayload({
      ...basePayload,
      iat: issuedAt + 5,
      exp: issuedAt + 605
    });

    await getMe(token).expect(200);
  });

  it("rejects tampered tokens", async () => {
    const token = await tokenService.issue(verifiedLogin);
    const [header, payload, signature] = token.split(".");
    const tampered = `${header}.${payload}.${signature?.slice(0, -1)}x`;

    await getMe(tampered).expect(401);
  });

  it("rejects unsupported, none, and incorrectly configured protected headers", async () => {
    const unsupportedAlgorithm = await signPayload(basePayload, {
      alg: "HS384",
      typ: "JWT",
      kid: "test-hs256-v1"
    });
    const wrongKid = await signPayload(basePayload, {
      alg: "HS256",
      typ: "JWT",
      kid: "untrusted-key-id"
    });
    const wrongType = await signPayload(basePayload, {
      alg: "HS256",
      typ: "at+jwt",
      kid: "test-hs256-v1"
    });
    const noneHeader = Buffer.from(
      JSON.stringify({
        alg: "none",
        typ: "JWT",
        kid: "test-hs256-v1"
      })
    ).toString("base64url");
    const nonePayload = Buffer.from(JSON.stringify(basePayload)).toString(
      "base64url"
    );

    await getMe(unsupportedAlgorithm).expect(401);
    await getMe(wrongKid).expect(401);
    await getMe(wrongType).expect(401);
    await getMe(`${noneHeader}.${nonePayload}.`).expect(401);
  });

  it("rejects a token signed with a different key", async () => {
    const token = await signPayload(basePayload, undefined, alternateSigningKey);

    await getMe(token).expect(401);
  });

  it("rejects a missing account, missing or stale authVersion, and changed role", async () => {
    const token = await tokenService.issue(verifiedLogin);

    await request(createTestApp({ findAccount: async () => null }))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);

    await request(createTestApp({
      findAccount: async () => ({ ...currentAccount, authVersion: undefined })
    }))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);

    await request(createTestApp({
      findAccount: async () => ({ ...currentAccount, authVersion: 3 })
    }))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);

    await request(createTestApp({
      findAccount: async () => ({ ...currentAccount, role: "instructor" })
    }))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);
  });

  it.each([
    ["fractional", 4.5],
    ["unsafe", Number.MAX_SAFE_INTEGER + 1]
  ])("rejects a current account with a %s authVersion", async (_case, authVersion) => {
    const token = await tokenService.issue(verifiedLogin);

    await request(createTestApp({
      findAccount: async () => ({ ...currentAccount, authVersion })
    }))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);
  });

  it.each([0, Number.MAX_SAFE_INTEGER])(
    "accepts a current account with valid authVersion %s",
    async (authVersion) => {
      const login: VerifiedLogin = { ...verifiedLogin, authVersion };
      const account = { ...currentAccount, authVersion };
      const token = await tokenService.issue(login);

      await request(createTestApp({
        findAccount: async () => account
      }))
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
    }
  );

  it.each(["suspended", "disabled", "closed"] as const)(
    "rejects current %s account status",
    async (status) => {
      const token = await tokenService.issue(verifiedLogin);

      await request(createTestApp({
        findAccount: async () => ({ ...currentAccount, status })
      }))
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${token}`)
        .expect(401);
    }
  );

  it("returns service unavailable without querying the account when the database is disconnected", async () => {
    const token = await tokenService.issue(verifiedLogin);
    const findAccount = vi.fn(async () => currentAccount);

    const response = await request(createTestApp({
      isDatabaseConnected: () => false,
      findAccount
    }))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(503);

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(findAccount).not.toHaveBeenCalled();
  });

  it("maps account repository failures to a safe service-unavailable response", async () => {
    const token = await tokenService.issue(verifiedLogin);
    const response = await request(createTestApp({
      findAccount: async () => {
        throw new Error("private MongoDB diagnostic");
      }
    }))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(503);

    expect(response.body.error.message).toBe(
      "Authentication is temporarily unavailable."
    );
    expect(JSON.stringify(response.body)).not.toContain(
      "private MongoDB diagnostic"
    );
  });

  it("fails closed when the verifier dependency is missing", async () => {
    const token = await tokenService.issue(verifiedLogin);
    const app = createTestApp({ verifyAccessToken: undefined });

    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(503);
  });

  it("does not accept a missing or unready migration dependency when auth is enabled", async () => {
    const token = await tokenService.issue(verifiedLogin);
    const app = createApp({
      config,
      isDatabaseConnected: () => true,
      isAuthenticationMigrationReady: () => false,
      verifyAccessToken: tokenVerifier,
      findAuthenticatedAccount: async () => currentAccount
    });

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(503);

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("does not log the bearer token, signing secret, or sensitive account fields", async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      }
    });
    const logger = createLogger("development", destination);
    const token = await tokenService.issue(verifiedLogin);
    const app = createTestApp({ logger });

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    await new Promise<void>((resolve) => setImmediate(resolve));

    const logs = chunks.join("");
    expect(logs).not.toContain(token);
    expect(logs).not.toContain(signingSecret);
    expect(logs).not.toContain(currentAccount.email);
    expect(logs).not.toContain(currentAccount.displayName);
    expect(response.body.data.account).not.toHaveProperty("authVersion");
  });
});

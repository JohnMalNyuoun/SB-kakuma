import type { LoginRequest } from "@skillbridge/shared";
import { Writable } from "node:stream";
import type { Logger } from "pino";
import type { AccessTokenService } from "../../../src/modules/identity/services/access-token.service.js";
import { createAccessTokenService } from "../../../src/modules/identity/services/access-token.service.js";
import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createJwtSigningConfiguration } from "../../../src/config/jwt.js";
import { createLogger } from "../../../src/logging/logger.js";
import { createApp } from "../../../src/app.js";
import type { LoginCredentialRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import type { Login } from "../../../src/modules/identity/services/login.service.js";
import type { PlatformAdminMfaService } from "../../../src/modules/identity/services/platform-admin-mfa.service.js";
import {
  createLoginService,
  type LoginAccountFinder,
  type PasswordVerifier
} from "../../../src/modules/identity/services/login.service.js";
import {
  hashPassword,
  verifyPassword
} from "../../../src/modules/identity/services/password-hasher.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const credentials: LoginRequest = {
  email: "  Learner@Example.org ",
  password: "A sufficiently long passphrase"
};

const account: LoginCredentialRecord = {
  id: "account-public-id",
  email: "Learner@Example.org",
  displayName: "Ada Learner",
  role: "learner",
  status: "active",
  authVersion: 4,
  passwordHash: "$argon2id$stored-hash"
};

const testSigningSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

function createLogin(
  findAccount: LoginAccountFinder,
  verifyPassword: PasswordVerifier
) {
  return createLoginService({
    findAccount,
    verifyPassword,
    dummyPasswordHash: "$argon2id$dummy-hash"
  });
}

function createTestApp(
  login: Login,
  authenticationEnabled = false,
  isAuthenticationMigrationReady: () => boolean = () => false,
  accessTokenService?: AccessTokenService,
  logger?: Logger,
  platformAdminMfaService?: PlatformAdminMfaService
) {
  const config: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED"
  > = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173",
    AUTHENTICATION_ENABLED: authenticationEnabled ? "true" : "false",
    ...(authenticationEnabled
      ? { JWT_SIGNING_SECRET: testSigningSecret }
      : {})
  });

  return createApp({
    config,
    isDatabaseConnected: () => false,
    isAuthenticationMigrationReady,
    login,
    ...(accessTokenService ? { accessTokenService } : {}),
    ...(platformAdminMfaService ? { platformAdminMfaService } : {}),
    ...(logger ? { logger } : {})
  });
}

function createTestAccessTokenService(now = Date.now): AccessTokenService {
  const config = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    AUTHENTICATION_ENABLED: "true",
    JWT_SIGNING_SECRET: testSigningSecret
  });

  return createAccessTokenService(createJwtSigningConfiguration(config), now);
}

describe("login service", () => {
  it("verifies the submitted password against the stored Argon2id hash", async () => {
    const password = "A sufficiently long passphrase";
    const passwordHash = await hashPassword(password);

    await expect(verifyPassword(passwordHash, password)).resolves.toBe(true);
    await expect(verifyPassword(passwordHash, "incorrect password")).resolves.toBe(
      false
    );
  });

  it.each(["active", "pending_verification"] as const)(
    "accepts valid credentials for %s accounts",
    async (status) => {
      const findAccount = vi.fn(async () => ({ ...account, status }));
      const verifyPassword = vi.fn(async () => true);
      const login = createLogin(findAccount, verifyPassword);

      const result = await login(credentials);

      expect(findAccount).toHaveBeenCalledWith("learner@example.org");
      expect(verifyPassword).toHaveBeenCalledWith(
        account.passwordHash,
        credentials.password
      );
      expect(result.account).toEqual({
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: account.role,
        status
      });
      expect(result.authVersion).toBe(account.authVersion);
      expect(result.account).not.toHaveProperty("passwordHash");
      expect(result.account).not.toHaveProperty("authVersion");
    }
  );

  it("allows an active institution administrator to sign in without email verification", async () => {
    const institutionAccount: LoginCredentialRecord = {
      ...account,
      role: "institution_admin"
    };
    const login = createLogin(async () => institutionAccount, async () => true);

    await expect(login(credentials)).resolves.toMatchObject({
      account: {
        id: institutionAccount.id,
        role: "institution_admin",
        status: "active"
      }
    });
  });

  it("uses the dummy password hash for unknown accounts and returns generic unauthorized", async () => {
    const verifyPassword = vi.fn(async () => false);
    const login = createLogin(async () => null, verifyPassword);

    await expect(login(credentials)).rejects.toMatchObject({
      statusCode: 401,
      code: "UNAUTHORIZED",
      message: "Invalid email or password."
    });
    expect(verifyPassword).toHaveBeenCalledWith(
      "$argon2id$dummy-hash",
      credentials.password
    );
  });

  it("returns generic unauthorized for incorrect passwords", async () => {
    const login = createLogin(async () => account, async () => false);

    await expect(login(credentials)).rejects.toMatchObject({
      statusCode: 401,
      code: "UNAUTHORIZED",
      message: "Invalid email or password."
    });
  });

  it.each(["suspended", "disabled", "closed"] as const)(
    "denies valid credentials for %s accounts",
    async (status) => {
      const login = createLogin(
        async () => ({ ...account, status }),
        async () => true
      );

      await expect(login(credentials)).rejects.toMatchObject({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Invalid email or password."
      });
    }
  );

  it("propagates asynchronous password verification errors without exposing them as credentials errors", async () => {
    const internalError = new Error("private verifier diagnostic");
    const login = createLogin(
      async () => account,
      async () => {
        throw internalError;
      }
    );

    await expect(login(credentials)).rejects.toBe(internalError);
  });
});

describe("login HTTP endpoint", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the safe account summary and no credential metadata", async () => {
    const login = createLogin(async () => account, async () => true);
    const app = createTestApp(login);

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(200);

    expect(response.body.data).toEqual({
      account: {
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: account.role,
        status: account.status
      }
    });
    expect(JSON.stringify(response.body)).not.toContain(account.passwordHash);
    expect(response.body.data.account).not.toHaveProperty("authVersion");
  });

  it.each(["active", "pending_verification"] as const)(
    "issues a token for a verified %s account",
    async (status) => {
      const login = createLogin(
        async () => ({ ...account, status }),
        async () => true
      );
      const app = createTestApp(
        login,
        true,
        () => true,
        createTestAccessTokenService(() => Date.UTC(2026, 10, 25, 10))
      );

      const response = await request(app)
        .post("/api/v1/auth/login")
        .send(credentials)
        .expect(200);

      expect(response.body.data).toMatchObject({
        accessToken: expect.any(String),
        tokenType: "Bearer" as const,
        expiresInSeconds: 600,
        account: {
          id: account.id,
          email: account.email,
          fullName: account.displayName,
          role: account.role,
          status
        }
      });
      expect(response.body.data.account).not.toHaveProperty("authVersion");
      expect(response.body.data.account).not.toHaveProperty("passwordHash");
    }
  );

  it("does not issue a token after credential verification fails", async () => {
    const issue = vi.fn(async () => "never-issued");
    const login = createLogin(async () => account, async () => false);
    const app = createTestApp(
      login,
      true,
      () => true,
      { issue, expiresInSeconds: 600 }
    );

    await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(401);
    expect(issue).not.toHaveBeenCalled();
  });

  it("requires MFA for Platform Admin login and does not issue a full token first", async () => {
    const adminLogin = vi.fn(async () => ({
      account: {
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: "platform_admin" as const,
        status: "active" as const
      },
      authVersion: account.authVersion
    }));
    const issue = vi.fn(async () => "must-not-be-issued");
    const mfaChallenge = {
      mfaRequired: true as const,
      challengeToken: "scoped.challenge.token",
      setupRequired: true,
      authenticatorSecret: "ABCDEFGHIJKLMNOP"
    };
    const mfaService: PlatformAdminMfaService = {
      begin: vi.fn(async () => mfaChallenge),
      verify: vi.fn(async () => ({
        accessToken: "verified-access-token",
        tokenType: "Bearer" as const,
        expiresInSeconds: 600,
        account: {
          id: account.id,
          email: account.email,
          fullName: account.displayName,
          role: "platform_admin" as const,
          status: "active" as const
        }
      }))
    };
    const app = createTestApp(
      adminLogin,
      true,
      () => true,
      { issue, expiresInSeconds: 600 },
      undefined,
      mfaService
    );

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(200);

    expect(response.body.data).toMatchObject({
      mfaRequired: true,
      setupRequired: true,
      challengeToken: "scoped.challenge.token"
    });
    expect(response.body.data).not.toHaveProperty("accessToken");
    expect(issue).not.toHaveBeenCalled();
  });

  it("fails closed when Platform Admin MFA is not configured", async () => {
    const adminLogin = vi.fn(async () => ({
      account: {
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: "platform_admin" as const,
        status: "active" as const
      },
      authVersion: account.authVersion
    }));
    const issue = vi.fn(async () => "must-not-be-issued");
    const app = createTestApp(
      adminLogin,
      true,
      () => true,
      { issue, expiresInSeconds: 600 }
    );

    await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(503);
    expect(issue).not.toHaveBeenCalled();
  });

  it("verifies the scoped MFA challenge before returning an access token", async () => {
    const verification = {
      accessToken: "mfa-verified-access-token",
      tokenType: "Bearer" as const,
      expiresInSeconds: 600,
      account: {
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: "platform_admin" as const,
        status: "active" as const
      },
      recoveryCodes: ["one-time-recovery-code"]
    };
    const mfaService: PlatformAdminMfaService = {
      begin: vi.fn(async () => ({
        mfaRequired: true as const,
        challengeToken: "scoped.challenge.token",
        setupRequired: false
      })),
      verify: vi.fn(async () => verification)
    };
    const app = createTestApp(
      createLogin(async () => account, async () => true),
      true,
      () => true,
      undefined,
      undefined,
      mfaService
    );

    const response = await request(app)
      .post("/api/v1/auth/platform-admin/mfa/verify")
      .send({
        challengeToken: "scoped.challenge.token",
        code: "123456"
      })
      .expect(200);

    expect(mfaService.verify).toHaveBeenCalledWith(
      "scoped.challenge.token",
      "123456"
    );
    expect(response.body.data).toEqual(verification);
  });

  it("returns a safe server error when token signing fails", async () => {
    const signingError = new Error("private signing diagnostic");
    const login = createLogin(async () => account, async () => true);
    const issue = vi.fn(async () => {
      throw signingError;
    });
    const app = createTestApp(
      login,
      true,
      () => true,
      { issue, expiresInSeconds: 600 }
    );

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(500);

    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(response.body.error.message).toBe("An unexpected error occurred.");
    expect(JSON.stringify(response.body)).not.toContain(signingError.message);
  });

  it.each(["suspended", "disabled", "closed"] as const)(
    "does not issue a token for %s accounts",
    async (status) => {
      const issue = vi.fn(async () => "never-issued");
      const login = createLogin(
        async () => ({ ...account, status }),
        async () => true
      );
      const app = createTestApp(
        login,
        true,
        () => true,
        { issue, expiresInSeconds: 600 }
      );

      await request(app)
        .post("/api/v1/auth/login")
        .send(credentials)
        .expect(401);
      expect(issue).not.toHaveBeenCalled();
    }
  );

  it("does not log the signing secret, access token, or login credentials", async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      }
    });
    const logger = createLogger("development", destination);
    const login = createLogin(async () => account, async () => true);
    const token = "synthetic.signed.access.token";
    const issue = vi.fn(async () => token);
    const app = createTestApp(
      login,
      true,
      () => true,
      { issue, expiresInSeconds: 600 },
      logger
    );

    await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(200);
    await new Promise<void>((resolve) => setImmediate(resolve));

    const emittedLogs = chunks.join("");
    expect(emittedLogs).not.toContain(testSigningSecret);
    expect(emittedLogs).not.toContain(token);
    expect(emittedLogs).not.toContain(credentials.password);
    expect(emittedLogs).not.toContain(account.passwordHash);
  });

  it.each([
    { email: "bad-email", password: "password" },
    { email: "learner@example.org", password: "" },
    { email: "learner@example.org", password: "p".repeat(129) },
    { email: "learner@example.org", password: "password", role: "platform_admin" },
    { email: "learner@example.org", password: "password", authVersion: 0 },
    { email: "learner@example.org", password: "password", accountId: "id" }
  ])("rejects malformed or unexpected request data", async (body) => {
    const login = vi.fn(async () => ({
      account: {
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: account.role,
        status: account.status
      },
      authVersion: account.authVersion
    }));
    const app = createTestApp(login);

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send(body)
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(login).not.toHaveBeenCalled();
  });

  it("maps password verification failures to a safe internal error response", async () => {
    const internalError = new Error("private verifier diagnostic");
    const login = createLogin(
      async () => account,
      async () => {
        throw internalError;
      }
    );
    const app = createTestApp(login);

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(500);

    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(response.body.error.message).toBe("An unexpected error occurred.");
    expect(JSON.stringify(response.body)).not.toContain(internalError.message);
  });

  it("requires authentication migration readiness when authentication is enabled", async () => {
    const login = vi.fn(async () => ({
      account: {
        id: account.id,
        email: account.email,
        fullName: account.displayName,
        role: account.role,
        status: account.status
      },
      authVersion: account.authVersion
    }));
    const app = createTestApp(login, true, () => false);

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send(credentials)
      .expect(503);

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(login).not.toHaveBeenCalled();
  });
});

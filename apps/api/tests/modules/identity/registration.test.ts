import argon2 from "argon2";
import mongoose from "mongoose";
import type {
  InstitutionRegistrationRequest,
  InstructorRegistrationRequest,
  LearnerRegistrationRequest
} from "@skillbridge/shared";
import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createJwtSigningConfiguration } from "../../../src/config/jwt.js";
import { createApp } from "../../../src/app.js";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../../src/modules/membership/models/institution-membership.model.js";
import { createPublicLearnerAccount } from "../../../src/modules/identity/services/account.factory.js";
import type { PublicLearnerAccountInput } from "../../../src/modules/identity/services/account.factory.js";
import { savePublicLearnerAccount } from "../../../src/modules/identity/repositories/account.repository.js";
import type { AuthenticatedAccountRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import type { AccountDocument } from "../../../src/modules/identity/models/account.model.js";
import { createAccessTokenService } from "../../../src/modules/identity/services/access-token.service.js";
import { createAccessTokenVerifier } from "../../../src/modules/identity/services/access-token-verification.service.js";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword
} from "../../../src/modules/identity/services/password-hasher.js";
import { createLoginService } from "../../../src/modules/identity/services/login.service.js";
import {
  createLearnerRegistrationService
} from "../../../src/modules/identity/services/learner-registration.service.js";
import type { RegisterLearner } from "../../../src/modules/identity/services/learner-registration.service.js";
import type { RegisterInstitution } from "../../../src/modules/identity/services/institution-registration.service.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const validRegistration = {
  fullName: "Ada Learner",
  email: "Ada@Example.org",
  password: "A sufficiently long passphrase"
};

const validInstructorRegistration: InstructorRegistrationRequest = {
  ...validRegistration,
  professionalTitle: "Software engineer",
  biography: "I teach practical computing to career changers.",
  teachingSubjects: ["Programming", "Mathematics"]
};

const validInstitutionRegistration: InstitutionRegistrationRequest = {
  ...validRegistration,
  legalName: "North Learning Centre",
  website: "https://example.org",
  location: "Nairobi",
  registrationIdentifier: "REG-12345"
};

const testSigningSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

function createTestApp(
  registerLearner: RegisterLearner,
  verifyEmail?: (token: string) => Promise<void>,
  registerInstitution?: RegisterInstitution
) {
  const config: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED" | "DEMO_MODE"
  > = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173"
  });

  return createApp({
    config,
    isDatabaseConnected: () => false,
    registerLearner,
    isTransactionSupportReady: () => true,
    ...(registerInstitution ? { registerInstitution } : {}),
    ...(verifyEmail ? { verifyEmail } : {})
  });
}

function createLocalTestApp() {
  const config = loadConfig({
    NODE_ENV: "development",
    LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS: "true",
    MONGODB_URI: "mongodb://127.0.0.1:27017/SkillBridge2",
    CORS_ORIGIN: "http://localhost:5173",
    AUTHENTICATION_ENABLED: "true",
    JWT_SIGNING_SECRET: testSigningSecret
  });
  const persistedAccounts: AccountDocument[] = [];
  vi.spyOn(AccountModel.prototype, "save").mockImplementation(
    async function (this: AccountDocument) {
      await this.validate();
      persistedAccounts.push(this);
      return this;
    }
  );
  const jwtConfiguration = createJwtSigningConfiguration(config);
  const findAccountById = async (
    id: string
  ): Promise<AuthenticatedAccountRecord | null> => {
    const account = persistedAccounts.find(
      (candidate) => candidate._id.toString() === id
    );
    if (!account) {
      return null;
    }
    return {
      id: account._id.toString(),
      email: account.email,
      displayName: account.displayName,
      role: account.role,
      status: account.status,
      authVersion: account.authVersion,
      emailVerifiedAt: account.emailVerifiedAt
    };
  };
  const app = createApp({
    config,
    isDatabaseConnected: () => true,
    isTransactionSupportReady: () => true,
    isAuthenticationMigrationReady: () => true,
    accessTokenService: createAccessTokenService(jwtConfiguration),
    verifyAccessToken: createAccessTokenVerifier(jwtConfiguration),
    login: createLoginService({
      findAccount: async (normalizedEmail) => {
        const account = persistedAccounts.find(
          (candidate) => candidate.normalizedEmail === normalizedEmail
        );
        if (!account) {
          return null;
        }
        return {
          id: account._id.toString(),
          email: account.email,
          displayName: account.displayName,
          role: account.role,
          status: account.status,
          authVersion: account.authVersion,
          passwordHash: account.passwordHash
        };
      },
      verifyPassword,
      dummyPasswordHash: DUMMY_PASSWORD_HASH
    }),
    findAuthenticatedAccount: findAccountById
  });

  return { app, persistedAccounts };
}

describe("learner registration", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("accepts valid input without returning account or password data", async () => {
    const registrations: LearnerRegistrationRequest[] = [];
    const app = createTestApp(async (input) => {
      registrations.push(input);
    });

    const response = await request(app)
      .post("/api/v1/auth/register")
      .send(validRegistration)
      .expect(202);

    expect(response.body).toMatchObject({
      success: true,
      data: { accepted: true }
    });
    expect(response.body.meta.requestId).toBe(response.headers["x-request-id"]);
    expect(JSON.stringify(response.body)).not.toContain(validRegistration.password);
    expect(registrations).toEqual([validRegistration]);
  });

  it("rejects privileged role fields instead of accepting role escalation", async () => {
    const registerLearner = vi.fn(async (): Promise<void> => {});
    const app = createTestApp(registerLearner);

    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({ ...validRegistration, role: "platform_admin" })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(registerLearner).not.toHaveBeenCalled();
  });

  it("rejects caller-supplied roles on direct instructor registration", async () => {
    const app = createTestApp(async () => {});

    const response = await request(app)
      .post("/api/v1/auth/register/instructor")
      .send({ ...validInstructorRegistration, role: "platform_admin" })
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("accepts direct institution registration without verification metadata", async () => {
    const registrations: InstitutionRegistrationRequest[] = [];
    const app = createTestApp(
      async () => {},
      undefined,
      async (input) => {
        registrations.push(input);
      }
    );

    const response = await request(app)
      .post("/api/v1/auth/register/institution")
      .send(validInstitutionRegistration)
      .expect(202);

    expect(response.body.data).toEqual({ accepted: true });
    expect(registrations).toEqual([validInstitutionRegistration]);
  });

  it("rejects caller-supplied roles on direct institution registration", async () => {
    const registerInstitution = vi.fn(async () => {});
    const app = createTestApp(
      async () => {},
      undefined,
      registerInstitution
    );

    const response = await request(app)
      .post("/api/v1/auth/register/institution")
      .send({ ...validInstitutionRegistration, role: "platform_admin" })
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(registerInstitution).not.toHaveBeenCalled();
  });

  it("verifies email using only a valid one-time token payload", async () => {
    const verifyEmail = vi.fn(async () => {});
    const app = createTestApp(async () => {}, verifyEmail);

    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: "x".repeat(43) })
      .expect(200);

    expect(response.body.data.verified).toBe(true);
    expect(verifyEmail).toHaveBeenCalledWith("x".repeat(43));

    await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: "invalid" })
      .expect(400);
    expect(verifyEmail).toHaveBeenCalledOnce();
  });

  it("returns the same accepted response when the normalized email already exists", async () => {
    const duplicateEmailError = Object.assign(
      new Error("duplicate normalized email"),
      {
        code: 11000,
        keyPattern: { normalizedEmail: 1 }
      }
    );
    vi.spyOn(AccountModel.prototype, "save").mockRejectedValue(
      duplicateEmailError
    );
    const registerLearner = createLearnerRegistrationService({
      hashPassword: async () =>
        "$argon2id$v=19$m=65536,t=3,p=1$c2FsdA$ZGF0YQ",
      persistLearner: savePublicLearnerAccount
    });
    const app = createTestApp(registerLearner);

    const response = await request(app)
      .post("/api/v1/auth/register")
      .send(validRegistration)
      .expect(202);

    expect(response.body).toMatchObject({
      success: true,
      data: { accepted: true }
    });
  });

  it.each([
    { ...validRegistration, fullName: " " },
    { ...validRegistration, email: "not-an-email" },
    { ...validRegistration, password: "short" },
    { ...validRegistration, password: "p".repeat(129) },
    { email: validRegistration.email, password: validRegistration.password }
  ])("rejects invalid registration input", async (input) => {
    const app = createTestApp(async () => {});

    const response = await request(app)
      .post("/api/v1/auth/register")
      .send(input)
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("hashes passwords with Argon2id and verifies the resulting hash", async () => {
    const password = "A sufficiently long passphrase";
    const passwordHash = await hashPassword(password);

    expect(passwordHash).toMatch(/^\$argon2id\$/);
    expect(passwordHash).not.toBe(password);
    await expect(argon2.verify(passwordHash, password)).resolves.toBe(true);
  });

  it("persists only the Argon2id hash and forces the learner account path", async () => {
    const password = "A sufficiently long passphrase";
    const persistedAccounts: Array<{
      email: string;
      displayName: string;
      passwordHash: string;
      emailVerificationTokenHash?: string;
      emailVerificationExpiresAt?: Date;
    }> = [];
    const registerLearner = createLearnerRegistrationService({
      hashPassword,
      persistLearner: async (account) => {
        persistedAccounts.push(account);
        return true;
      }
    });

    await registerLearner({
      fullName: "Ada Learner",
      email: "Ada@Example.org",
      password
    });

    expect(persistedAccounts).toHaveLength(1);
    const persistedAccount = persistedAccounts[0];
    if (!persistedAccount) {
      throw new Error("Expected learner account to be persisted.");
    }

    expect(persistedAccount).toMatchObject({
      email: "Ada@Example.org",
      displayName: "Ada Learner"
    });
    expect(persistedAccount.passwordHash).toMatch(/^\$argon2id\$/);
    expect(persistedAccount.passwordHash).not.toBe(password);
    expect(persistedAccount).not.toHaveProperty("password");
    expect(persistedAccount).not.toHaveProperty("emailVerificationTokenHash");
    await expect(
      argon2.verify(persistedAccount.passwordHash, password)
    ).resolves.toBe(true);
  });

  it("persists a locally activated learner and supports immediate login and current-user access", async () => {
    const { app, persistedAccounts } = createLocalTestApp();

    const registrationResponse = await request(app)
      .post("/api/v1/auth/register")
      .send(validRegistration)
      .expect(202);

    expect(registrationResponse.body.data).toEqual({ accepted: true });
    expect(persistedAccounts).toHaveLength(1);
    const account = persistedAccounts[0];
    if (!account) {
      throw new Error("Expected the local learner account to be persisted.");
    }
    expect(account.role).toBe("learner");
    expect(account.status).toBe("active");
    expect(account.normalizedEmail).toBe("ada@example.org");
    expect(account.emailVerifiedAt).toBeNull();
    expect(account.passwordHash).toMatch(/^\$argon2id\$/);
    expect(account.passwordHash).not.toBe(validRegistration.password);
    expect(account.emailVerificationTokenHash).toBeUndefined();
    expect(account.emailVerificationExpiresAt).toBeUndefined();
    expect(account.emailVerificationLastSentAt).toBeUndefined();

    const loginResponse = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: validRegistration.email,
        password: validRegistration.password
      })
      .expect(200);
    const accessToken: unknown = loginResponse.body.data.accessToken;
    expect(typeof accessToken).toBe("string");

    const currentUserResponse = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${String(accessToken)}`)
      .expect(200);
    expect(currentUserResponse.body.data.account).toMatchObject({
      email: validRegistration.email,
      role: "learner",
      status: "active",
      emailVerified: false
    });

    await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: "x".repeat(43) })
      .expect(404);
    await request(app)
      .post("/api/v1/auth/resend-verification")
      .send({})
      .expect(404);

    const localOriginResponse = await request(app)
      .get("/api/v1/health/live")
      .set("Origin", "http://localhost:5173")
      .expect(200);
    expect(localOriginResponse.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173"
    );
    const externalOriginResponse = await request(app)
      .get("/api/v1/health/live")
      .set("Origin", "https://external.example")
      .expect(200);
    expect(
      externalOriginResponse.headers["access-control-allow-origin"]
    ).toBeUndefined();
  });

  it("creates an active instructor directly and supports immediate login", async () => {
    const { app, persistedAccounts } = createLocalTestApp();

    const registrationResponse = await request(app)
      .post("/api/v1/auth/register/instructor")
      .send(validInstructorRegistration)
      .expect(202);

    expect(registrationResponse.body.data).toEqual({ accepted: true });
    expect(persistedAccounts).toHaveLength(1);
    const account = persistedAccounts[0];
    if (!account) {
      throw new Error("Expected the instructor account to be persisted.");
    }
    expect(account).toMatchObject({
      role: "instructor",
      status: "active",
      normalizedEmail: "ada@example.org",
      professionalTitle: "Software engineer",
      biography: "I teach practical computing to career changers.",
      teachingSubjects: ["Programming", "Mathematics"]
    });
    expect(account.passwordHash).toMatch(/^\$argon2id\$/);
    expect(account.emailVerifiedAt).toBeNull();
    expect(account.emailVerificationTokenHash).toBeUndefined();

    const loginResponse = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: validInstructorRegistration.email,
        password: validInstructorRegistration.password
      })
      .expect(200);
    const accessToken: unknown = loginResponse.body.data.accessToken;
    expect(typeof accessToken).toBe("string");
    expect(loginResponse.body.data.account.role).toBe("instructor");

    const currentUserResponse = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${String(accessToken)}`)
      .expect(200);
    expect(currentUserResponse.body.data.account).toMatchObject({
      role: "instructor",
      status: "active",
      emailVerified: false
    });
  });

  it("creates an institution account that can immediately log in without email verification", async () => {
    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => {
        await callback();
      }),
      endSession: vi.fn(async () => {})
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    vi.spyOn(InstitutionModel.prototype, "save").mockImplementation(
      async function (this: InstanceType<typeof InstitutionModel>) {
        return this;
      }
    );
    vi.spyOn(InstitutionMembershipModel.prototype, "save").mockImplementation(
      async function (this: InstanceType<typeof InstitutionMembershipModel>) {
        return this;
      }
    );
    const { app, persistedAccounts } = createLocalTestApp();

    await request(app)
      .post("/api/v1/auth/register/institution")
      .send(validInstitutionRegistration)
      .expect(202);

    const account = persistedAccounts[0];
    if (!account) {
      throw new Error("Expected the institution account to be persisted.");
    }
    expect(account).toMatchObject({
      role: "institution_admin",
      status: "active",
      normalizedEmail: "ada@example.org",
      emailVerifiedAt: null
    });

    const loginResponse = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: validInstitutionRegistration.email,
        password: validInstitutionRegistration.password
      })
      .expect(200);
    expect(loginResponse.body.data.account.role).toBe("institution_admin");

    await request(app)
      .get("/api/v1/auth/me")
      .set(
        "Authorization",
        `Bearer ${String(loginResponse.body.data.accessToken)}`
      )
      .expect(200)
      .expect(({ body }) => {
        expect(body.data.account).toMatchObject({
          email: validInstitutionRegistration.email,
          role: "institution_admin",
          status: "active"
        });
      });
    expect(session.withTransaction).toHaveBeenCalledOnce();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("keeps local duplicate registration generic and leaves existing pending accounts unchanged", async () => {
    const pendingAccount = createPublicLearnerAccount({
      email: validRegistration.email,
      displayName: "Existing learner",
      passwordHash: "$argon2id$v=19$m=65536,t=3,p=1$c2FsdA$ZGF0YQ"
    });
    pendingAccount.status = "pending_verification";
    const duplicateEmailError = Object.assign(
      new Error("duplicate normalized email"),
      {
        code: 11000,
        keyPattern: { normalizedEmail: 1 }
      }
    );
    const updateOne = vi.spyOn(AccountModel, "updateOne");
    const { app } = createLocalTestApp();
    vi.spyOn(AccountModel.prototype, "save").mockRejectedValue(
      duplicateEmailError
    );

    const response = await request(app)
      .post("/api/v1/auth/register")
      .send(validRegistration)
      .expect(202);

    expect(response.body.data).toEqual({ accepted: true });
    expect(pendingAccount.status).toBe("pending_verification");
    expect(pendingAccount.emailVerifiedAt).toBeNull();
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("creates active public learner accounts without sending verification email", async () => {
    const persistedInputs: PublicLearnerAccountInput[] = [];
    const persistLearner = vi.fn(
      async (input: PublicLearnerAccountInput) => {
        persistedInputs.push(input);
        return true;
      }
    );
    const registerLearner = createLearnerRegistrationService({
      hashPassword: async () => "$argon2id$synthetic",
      persistLearner
    });

    await expect(registerLearner(validRegistration)).resolves.toBeUndefined();
    expect(persistLearner).toHaveBeenCalledOnce();
    expect(persistLearner).toHaveBeenCalledWith(
      expect.objectContaining({
        email: validRegistration.email,
        displayName: validRegistration.fullName,
        passwordHash: "$argon2id$synthetic"
      })
    );
    const account = createPublicLearnerAccount(persistedInputs[0] ?? {
      email: validRegistration.email,
      displayName: validRegistration.fullName,
      passwordHash: "$argon2id$synthetic"
    });
    expect(account.status).toBe("active");
    expect(account.emailVerifiedAt).toBeNull();
    expect(persistedInputs[0]).not.toHaveProperty("emailVerificationTokenHash");
  });
});

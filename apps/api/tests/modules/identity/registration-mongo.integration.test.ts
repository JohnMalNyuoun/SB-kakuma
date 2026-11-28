import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";
import { loadConfig } from "../../../src/config/env.js";
import { createJwtSigningConfiguration } from "../../../src/config/jwt.js";
import { createApp } from "../../../src/app.js";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../../src/modules/membership/models/institution-membership.model.js";
import { createAccessTokenService } from "../../../src/modules/identity/services/access-token.service.js";
import { createAccessTokenVerifier } from "../../../src/modules/identity/services/access-token-verification.service.js";

const TEST_DATABASE_PREFIX = "sb_authreg_";
const testSigningSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

let replicaSet: MongoMemoryReplSet | undefined;

describe("registration and login with MongoDB repositories", () => {
  beforeAll(async () => {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Authentication integration tests refuse production mode.");
    }

    const databaseName =
      `${TEST_DATABASE_PREFIX}${randomUUID().replace(/-/g, "")}`;
    if (!databaseName.startsWith(TEST_DATABASE_PREFIX)) {
      throw new Error("Refusing to use a non-test authentication database.");
    }

    replicaSet = await MongoMemoryReplSet.create({
      replSet: { count: 1 }
    });
    await replicaSet.waitUntilRunning();
    await mongoose.connect(replicaSet.getUri(databaseName), { dbName: databaseName });

    await Promise.all([
      AccountModel.createIndexes(),
      InstitutionModel.createIndexes(),
      InstitutionMembershipModel.createIndexes()
    ]);
  }, 300_000);

  afterAll(async () => {
    await mongoose.disconnect();
    await replicaSet?.stop();
  }, 30_000);

  it("creates and immediately authenticates learner, instructor, and institution accounts", async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-auth-registration-test",
      CORS_ORIGIN: "http://localhost:5173",
      AUTHENTICATION_ENABLED: "true",
      JWT_SIGNING_SECRET: testSigningSecret
    });
    const jwtConfiguration = createJwtSigningConfiguration(config);
    const app = createApp({
      config,
      isDatabaseConnected: () => true,
      isAuthenticationMigrationReady: () => true,
      isTransactionSupportReady: () => true,
      accessTokenService: createAccessTokenService(jwtConfiguration),
      verifyAccessToken: createAccessTokenVerifier(jwtConfiguration)
    });
    const password = "A sufficiently long passphrase";
    const suffix = randomUUID();
    const registrations = [
      {
        path: "/api/v1/auth/register",
        role: "learner",
        input: {
          fullName: "Ada Learner",
          email: `learner-${suffix}@example.test`,
          password
        }
      },
      {
        path: "/api/v1/auth/register/instructor",
        role: "instructor",
        input: {
          fullName: "Ada Instructor",
          email: `instructor-${suffix}@example.test`,
          password,
          professionalTitle: "Software engineer",
          biography: "I teach practical computing to career changers.",
          teachingSubjects: ["Programming"]
        }
      },
      {
        path: "/api/v1/auth/register/institution",
        role: "institution_admin",
        input: {
          fullName: "Ada Administrator",
          email: `institution-${suffix}@example.test`,
          password,
          legalName: `North Learning Centre ${suffix}`,
          website: "https://example.test",
          location: "Nairobi",
          registrationIdentifier: `REG-${suffix}`
        }
      }
    ] as const;

    for (const registration of registrations) {
      await request(app)
        .post(registration.path)
        .send(registration.input)
        .expect(202);

      const loginResponse = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: registration.input.email,
          password
        })
        .expect(200);

      expect(loginResponse.body.data.account.role).toBe(registration.role);
      expect(loginResponse.body.data.accessToken).toEqual(expect.any(String));

      await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${loginResponse.body.data.accessToken}`)
        .expect(200);
    }
  });
});

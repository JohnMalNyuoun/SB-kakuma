import type {
  InstitutionApplicationRequest,
  InstitutionWorkspaceRecord
} from "@skillbridge/shared";
import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createApp } from "../../../src/app.js";
import type { AuthenticatedAccountRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import type { InstitutionWorkspaceServices } from "../../../src/modules/institutions/routes/institution.routes.js";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const learnerId = "65a1b2c3d4e5f67890123456";
const institutionInput: InstitutionApplicationRequest = {
  legalName: "North Learning Centre",
  website: "https://example.org",
  location: "Nairobi",
  registrationIdentifier: "REG-12345"
};
const institution: InstitutionWorkspaceRecord = {
  id: "65f1b2c3d4e5f67890123456",
  displayName: institutionInput.legalName,
  status: "approved",
  permissions: ["institution.manage_members", "institution.manage_settings"]
};

function createTestApp(
  services: InstitutionWorkspaceServices,
  options: {
    role?: "learner" | "instructor";
    transactionSupportReady?: boolean;
  } = {}
) {
  const config: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED"
  > = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173",
    AUTHENTICATION_ENABLED: "true",
    JWT_SIGNING_SECRET: Buffer.from(
      "0123456789abcdef0123456789abcdef"
    ).toString("base64url")
  });
  const role = options.role ?? "learner";

  return createApp({
    config,
    isDatabaseConnected: () => true,
    isAuthenticationMigrationReady: () => true,
    isTransactionSupportReady: () => options.transactionSupportReady ?? true,
    verifyAccessToken: async () => ({
      subject: learnerId,
      role,
      authVersion: 4
    }),
    findAuthenticatedAccount: async (): Promise<AuthenticatedAccountRecord> => ({
      id: learnerId,
      email: "learner@example.org",
      displayName: "Ada Learner",
      role,
      status: "active",
      authVersion: 4,
      emailVerifiedAt: null
    }),
    institutionWorkspaceServices: services
  });
}

describe("institution registration route", () => {
  it("allows an authenticated learner to register an institution without email verification", async () => {
    const register = vi.fn(async () => institution);
    const app = createTestApp({
      list: async () => [],
      register
    });

    const response = await request(app)
      .post("/api/v1/institutions/register")
      .set("Authorization", "Bearer learner-token")
      .send(institutionInput)
      .expect(201);

    expect(response.body.data).toEqual(institution);
    expect(register).toHaveBeenCalledWith(learnerId, institutionInput);
  });

  it("fails closed when transaction support is unavailable", async () => {
    const register = vi.fn(async () => institution);
    const app = createTestApp(
      { list: async () => [], register },
      { transactionSupportReady: false }
    );

    const response = await request(app)
      .post("/api/v1/institutions/register")
      .set("Authorization", "Bearer learner-token")
      .send(institutionInput)
      .expect(503);

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(register).not.toHaveBeenCalled();
  });

  it("does not allow other roles to convert to institution accounts", async () => {
    const register = vi.fn(async () => institution);
    const app = createTestApp(
      { list: async () => [], register },
      { role: "instructor" }
    );

    await request(app)
      .post("/api/v1/institutions/register")
      .set("Authorization", "Bearer instructor-token")
      .send(institutionInput)
      .expect(403);

    expect(register).not.toHaveBeenCalled();
  });
});

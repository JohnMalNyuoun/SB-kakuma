import type {
  AdminApplicationRecord,
  ApplicationDecisionRequest,
  ApplicationStatus,
  ApplicationStatusRecord
} from "@skillbridge/shared";
import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createApp } from "../../../src/app.js";
import type { AuthenticatedAccountRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import type { ApplicationRouteServices } from "../../../src/modules/applications/routes/application.routes.js";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const learnerId = "65a1b2c3d4e5f67890123456";
const adminId = "65a1b2c3d4e5f67890123457";
const applicationId = "65a1b2c3d4e5f67890123458";
const testSigningSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

const application: ApplicationStatusRecord = {
  id: applicationId,
  kind: "instructor",
  status: "pending_review",
  professionalSummary: "Experienced educator",
  expertise: ["Mathematics"],
  qualifications: "Teaching certificate",
  createdAt: "2026-11-26T06:00:00.000Z"
};

function createTestApp(
  services: ApplicationRouteServices,
  findAccount: (id: string) => Promise<AuthenticatedAccountRecord | null>,
  localDevelopmentEmailVerificationBypass = false
) {
  const config: Pick<
    AppConfig,
    | "NODE_ENV"
    | "CORS_ORIGIN"
    | "AUTHENTICATION_ENABLED"
    | "LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS"
  > = localDevelopmentEmailVerificationBypass
    ? loadConfig({
        NODE_ENV: "development",
        LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS: "true",
        MONGODB_URI: "mongodb://127.0.0.1:27017/SkillBridge2",
        CORS_ORIGIN: "http://localhost:5173",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret
      })
    : loadConfig({
        NODE_ENV: "test",
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
        CORS_ORIGIN: "http://localhost:5173",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret
      });

  return createApp({
    config,
    isDatabaseConnected: () => true,
    isTransactionSupportReady: () => true,
    isAuthenticationMigrationReady: () => true,
    verifyAccessToken: async (token) => ({
      subject:
        token === "admin-token"
          ? adminId
          : token === "instructor-token"
            ? "65a1b2c3d4e5f67890123459"
            : learnerId,
      role:
        token === "admin-token"
          ? "platform_admin"
          : token === "instructor-token"
            ? "instructor"
            : "learner",
      authVersion: 4
    }),
    findAuthenticatedAccount: findAccount,
    applicationServices: services
  });
}

function account(
  id: string,
  role: "learner" | "instructor" | "platform_admin",
  status: "active" | "pending_verification" | "suspended" = "active"
): AuthenticatedAccountRecord {
  return {
    id,
    email: `${role}@example.org`,
    displayName: role,
    role,
    status,
    authVersion: 4,
    emailVerifiedAt:
      status === "active" ? new Date("2025-01-01T00:00:00.000Z") : null,
    platformAdminMfaEnabled: role === "platform_admin"
  };
}

function createServices(
  overrides: Partial<ApplicationRouteServices> = {}
): ApplicationRouteServices {
  return {
    submitInstructor: async () => application,
    submitInstitution: async () => ({ ...application, kind: "institution" }),
    listOwn: async () => [application],
    listPending: async () => [{
      ...application,
      applicant: {
        id: learnerId,
        email: "learner@example.org",
        fullName: "Ada Learner"
      }
    } satisfies AdminApplicationRecord],
    decide: async () => ({ ...application, status: "approved" }),
    ...overrides
  };
}

describe("application routes", () => {
  it("binds submissions and status reads to the authenticated applicant", async () => {
    const submitInstructor = vi.fn(async () => application);
    const listOwn = vi.fn(async () => [application]);
    const services = createServices({ submitInstructor, listOwn });
    const app = createTestApp(services, async (id) =>
      id === learnerId ? account(id, "learner") : null
    );

    await request(app)
      .post("/api/v1/applications/instructor")
      .set("Authorization", "Bearer learner-token")
      .send({
        professionalSummary: "Experienced educator",
        expertise: ["Mathematics"],
        qualifications: "Teaching certificate"
      })
      .expect(201);
    await request(app)
      .get(`/api/v1/applications/me?accountId=${adminId}`)
      .set("Authorization", "Bearer learner-token")
      .expect(200);

    expect(submitInstructor).toHaveBeenCalledWith(
      learnerId,
      expect.objectContaining({ professionalSummary: "Experienced educator" })
    );
    expect(listOwn).toHaveBeenCalledWith(learnerId);
  });

  it("rejects new institution applications while keeping legacy application history readable", async () => {
    const submitInstitution = vi.fn(async () => ({
      ...application,
      kind: "institution" as const
    }));
    const listOwn = vi.fn(async () => [application]);
    const app = createTestApp(
      createServices({ submitInstitution, listOwn }),
      async (id) =>
        id === learnerId
          ? account(id, "learner", "pending_verification")
          : null
    );

    await request(app)
      .post("/api/v1/applications/institution")
      .set("Authorization", "Bearer learner-token")
      .send({
        legalName: "Example College",
        website: "https://example.org",
        location: "Example City",
        registrationIdentifier: "REG-123"
      })
      .expect(409);
    await request(app)
      .get("/api/v1/applications/me")
      .set("Authorization", "Bearer learner-token")
      .expect(200);

    expect(submitInstitution).not.toHaveBeenCalled();
    expect(listOwn).toHaveBeenCalledWith(learnerId);
  });

  it("forbids learner approval attempts before calling the decision service", async () => {
    const decide = vi.fn(async () => ({ ...application, status: "approved" as const }));
    const app = createTestApp(
      createServices({ decide }),
      async (id) => (id === learnerId ? account(id, "learner") : null)
    );

    const response = await request(app)
      .post(`/api/v1/applications/admin/${applicationId}/decision`)
      .set("Authorization", "Bearer learner-token")
      .send({ decision: "approve" })
      .expect(403);

    expect(response.body.error.code).toBe("FORBIDDEN");
    expect(decide).not.toHaveBeenCalled();
  });

  it("forbids instructor approval attempts before calling the decision service", async () => {
    const decide = vi.fn(async () => ({ ...application, status: "approved" as const }));
    const instructorId = "65a1b2c3d4e5f67890123459";
    const app = createTestApp(
      createServices({ decide }),
      async (id) =>
        id === instructorId ? account(id, "instructor") : null
    );

    await request(app)
      .post(`/api/v1/applications/admin/${applicationId}/decision`)
      .set("Authorization", "Bearer instructor-token")
      .send({ decision: "approve" })
      .expect(403);

    expect(decide).not.toHaveBeenCalled();
  });

  it("rejects suspended administrators before application review", async () => {
    const listPending = vi.fn(async () => []);
    const app = createTestApp(
      createServices({ listPending }),
      async (id) =>
        id === adminId ? account(id, "platform_admin", "suspended") : null
    );

    await request(app)
      .get("/api/v1/applications/admin")
      .set("Authorization", "Bearer admin-token")
      .expect(401);

    expect(listPending).not.toHaveBeenCalled();
  });

  it("allows an active administrator without email verification to review applications", async () => {
    const decide = vi.fn(async () => ({
      ...application,
      status: "approved" as const
    }));
    const app = createTestApp(
      createServices({ decide }),
      async (id) =>
        id === adminId
          ? { ...account(id, "platform_admin"), emailVerifiedAt: null }
          : null
    );

    const response = await request(app)
      .post(`/api/v1/applications/admin/${applicationId}/decision`)
      .set("Authorization", "Bearer admin-token")
      .send({ decision: "approve" })
      .expect(200);

    expect(decide).toHaveBeenCalledOnce();
  });

  it("allows an unverified administrator to access review routes", async () => {
    const listPending = vi.fn(async () => []);
    const app = createTestApp(
      createServices({ listPending }),
      async (id) =>
        id === adminId
          ? { ...account(id, "platform_admin"), emailVerifiedAt: null }
          : null,
      true
    );

    await request(app)
      .get("/api/v1/applications/admin")
      .set("Authorization", "Bearer admin-token")
      .expect(200);

    expect(listPending).toHaveBeenCalledOnce();
  });

  it("passes validated application decisions to the review service", async () => {
    const decide = vi.fn(async () => ({
      ...application,
      status: "approved" as const
    }));
    const app = createTestApp(
      createServices({ decide }),
      async (id) =>
        id === adminId
          ? { ...account(id, "platform_admin"), emailVerifiedAt: null }
          : null,
      true
    );

    await request(app)
      .post(`/api/v1/applications/admin/${applicationId}/decision`)
      .set("Authorization", "Bearer admin-token")
      .send({ decision: "approve" })
      .expect(200);

    expect(decide).toHaveBeenCalledWith(
      applicationId,
      adminId,
      { decision: "approve" }
    );
  });

  it("permits administrators to make valid decisions and requires a rejection reason", async () => {
    const decide = vi.fn(async (
      _id: string,
      _reviewer: string,
      input: ApplicationDecisionRequest
    ): Promise<ApplicationStatusRecord> => ({
      ...application,
      status: (input.decision === "approve" ? "approved" : "rejected") satisfies ApplicationStatus,
      ...(input.decision === "reject"
        ? { rejectionReason: input.rejectionReason }
        : {})
    }));
    const app = createTestApp(
      createServices({ decide }),
      async (id) => id === adminId ? account(id, "platform_admin") : null
    );

    await request(app)
      .post(`/api/v1/applications/admin/${applicationId}/decision`)
      .set("Authorization", "Bearer admin-token")
      .send({ decision: "approve" })
      .expect(200);
    await request(app)
      .post(`/api/v1/applications/admin/${applicationId}/decision`)
      .set("Authorization", "Bearer admin-token")
      .send({ decision: "reject" })
      .expect(400);
    await request(app)
      .post(`/api/v1/applications/admin/${applicationId}/decision`)
      .set("Authorization", "Bearer admin-token")
      .send({ decision: "reject", rejectionReason: "Incomplete evidence" })
      .expect(200);

    expect(decide).toHaveBeenCalledTimes(2);
    expect(decide).toHaveBeenLastCalledWith(
      applicationId,
      adminId,
      { decision: "reject", rejectionReason: "Incomplete evidence" }
    );
  });
});

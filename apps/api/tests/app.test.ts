import type { AppConfig } from "../src/config/env.js";
import { loadConfig } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import * as accountRepository from "../src/modules/identity/repositories/account.repository.js";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const testSigningSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

function createTestApp(
  isDatabaseConnected: () => boolean,
  authenticationEnabled = false,
  isAuthenticationMigrationReady: () => boolean = () => false
) {
  const config: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED" | "DEMO_MODE"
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
    isDatabaseConnected,
    isAuthenticationMigrationReady
  });
}

describe("API health and errors", () => {
  it("reports liveness without claiming the database is ready", async () => {
    const app = createTestApp(() => false);
    const response = await request(app)
      .get("/api/v1/health/live")
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe("alive");
    expect(response.headers["x-request-id"]).toBe(response.body.meta.requestId);
  });

  it("returns readiness only when the database is connected", async () => {
    const readyApp = createTestApp(() => true);
    const readyResponse = await request(readyApp)
      .get("/api/v1/health/ready")
      .expect(200);

    expect(readyResponse.body.data.status).toBe("ready");
    expect(readyResponse.body.data.dependencies.database).toBe("connected");

    const disconnectedApp = createTestApp(() => false);
    const unavailableResponse = await request(disconnectedApp)
      .get("/api/v1/health/ready")
      .expect(503);

    expect(unavailableResponse.body.success).toBe(false);
    expect(unavailableResponse.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(unavailableResponse.body.error.details.fields[0].code).toBe(
      "DATABASE_DISCONNECTED"
    );
  });

  it("uses readiness for the general health endpoint", async () => {
    const app = createTestApp(() => false);
    await request(app).get("/api/v1/health").expect(503);
  });

  it("returns the shared not-found error shape for unknown API routes", async () => {
    const app = createTestApp(() => true);
    const response = await request(app)
      .get("/api/v1/not-a-route")
      .expect(404);

    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.body.meta.requestId).toBe(response.headers["x-request-id"]);
  });

  it("maps malformed JSON through centralized error handling", async () => {
    const app = createTestApp(() => true);
    const response = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .send('{"invalid":')
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("allows only configured browser origins through CORS", async () => {
    const app = createTestApp(() => true);
    const response = await request(app)
      .get("/api/v1/health/live")
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173"
    );
  });

  it("reports authentication migration unready when authentication is enabled", async () => {
    const app = createTestApp(() => true, true, () => false);
    const response = await request(app)
      .get("/api/v1/health/ready")
      .expect(503);

    expect(response.body.error.details.fields[0].field).toBe(
      "authenticationMigration"
    );
  });

  it("reports authentication migration ready with the database in auth mode", async () => {
    const app = createTestApp(() => true, true, () => true);
    const response = await request(app)
      .get("/api/v1/health/ready")
      .expect(200);

    expect(response.body.data.dependencies).toEqual({
      database: "connected",
      authenticationMigration: "ready",
      demoMode: false,
      transactions: "unsupported"
    });
  });

  it("uses the default account lookup for authenticated learner endpoints", async () => {
    const accountId = "0123456789abcdef01234567";
    const findAccount = vi
      .spyOn(accountRepository, "findAccountForAuthentication")
      .mockResolvedValue({
        id: accountId,
        email: "learner@example.org",
        displayName: "Test Learner",
        role: "learner",
        status: "active",
        authVersion: 0,
        emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z")
      });
    const app = createApp({
      config: loadConfig({
        NODE_ENV: "test",
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
        CORS_ORIGIN: "http://localhost:5173",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret
      }),
      isDatabaseConnected: () => true,
      isAuthenticationMigrationReady: () => true,
      verifyAccessToken: async () => ({
        subject: accountId,
        role: "learner",
        authVersion: 0
      }),
      enrollmentServices: {
        list: async () => [],
        enroll: async () => {
          throw new Error("Not used by this test.");
        },
        updateProgress: async () => {
          throw new Error("Not used by this test.");
        },
        completeLesson: async () => {
          throw new Error("Not used by this test.");
        }
      },
      physicalClassServices: {
        listForLearner: async () => [],
        listForInstructor: async () => [],
        create: async () => {
          throw new Error("Not used by this test.");
        },
        checkIn: async () => {
          throw new Error("Not used by this test.");
        }
      },
      studentNotificationServices: {
        list: async () => ({ items: [], unreadCount: 0 }),
        markRead: async () => {
          throw new Error("Not used by this test.");
        },
        markAllRead: async () => {}
      }
    });

    await request(app)
      .get("/api/v1/enrollments/me")
      .set("Authorization", "Bearer test-access-token")
      .expect(200);
    await request(app)
      .get("/api/v1/physical-classes/me")
      .set("Authorization", "Bearer test-access-token")
      .expect(200);
    await request(app)
      .get("/api/v1/notifications/me")
      .set("Authorization", "Bearer test-access-token")
      .expect(200);

    expect(findAccount).toHaveBeenCalledTimes(3);
    vi.restoreAllMocks();
  });

  it("reports demo mode in readiness for frontend environment checks", async () => {
    const config = loadConfig({
      NODE_ENV: "demo",
      DEMO_MODE: "true",
      DEMO_MONGODB_URI: "mongodb://localhost:27017/skillbridge2_demo",
      DEMO_JWT_SIGNING_SECRET: testSigningSecret,
      DEMO_DATABASE_NAME: "skillbridge2_demo",
      DEMO_WEB_APP_ORIGIN: "http://localhost:5173",
      AUTHENTICATION_ENABLED: "true"
    });
    const app = createApp({
      config,
      isDatabaseConnected: () => true,
      isAuthenticationMigrationReady: () => true
    });

    const response = await request(app)
      .get("/api/v1/health/ready")
      .expect(200);

    expect(response.body.data.dependencies.demoMode).toBe(true);
  });
});

import express from "express";
import type { AppConfig } from "../src/config/env.js";
import { loadConfig } from "../src/config/env.js";
import { createApp, createHttpLogger } from "../src/app.js";
import { requestIdMiddleware } from "../src/middleware/requestId.js";
import { createLogger } from "../src/logging/logger.js";
import type { RegisterLearner } from "../src/modules/identity/services/learner-registration.service.js";
import request from "supertest";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";

function createConfig(): Pick<
  AppConfig,
  "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED"
> {
  return loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173"
  });
}

function createLogCapture() {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString("utf8"));
      callback();
    }
  });

  return {
    destination,
    output: () => chunks.join("")
  };
}

function createLoggedApp(
  logger: ReturnType<typeof createLogger>,
  registerLearner?: RegisterLearner
) {
  return createApp({
    config: createConfig(),
    isDatabaseConnected: () => true,
    logger,
    ...(registerLearner ? { registerLearner } : {})
  });
}

describe("authentication-safe logging", () => {
  it("omits request and response headers and sensitive URL values", async () => {
    const capture = createLogCapture();
    const logger = createLogger("development", capture.destination);
    const app = express();

    app.use(requestIdMiddleware);
    app.use(createHttpLogger(logger));
    app.get("/api/v1/auth/:pathToken", (_request, response) => {
      response.setHeader(
        "Set-Cookie",
        "refreshToken=synthetic-response-cookie-secret"
      );
      response.status(200).send("ok");
    });

    const response = await request(app)
      .get(
        "/api/v1/auth/synthetic-path-token?accessToken=synthetic-query-access-secret&password=synthetic-query-password"
      )
      .set("Authorization", "Bearer synthetic-authorization-secret")
      .set("Cookie", "refreshToken=synthetic-request-cookie-secret")
      .expect(200);
    const logs = capture.output();

    for (const secret of [
      "synthetic-path-token",
      "synthetic-query-access-secret",
      "synthetic-query-password",
      "synthetic-authorization-secret",
      "synthetic-request-cookie-secret",
      "synthetic-response-cookie-secret"
    ]) {
      expect(logs).not.toContain(secret);
    }

    expect(logs).toContain('"method":"GET"');
    expect(logs).toContain('"route":"/api/v1/auth"');
    expect(logs).toContain('"statusCode":200');
    expect(logs).toContain(`"requestId":"${response.headers["x-request-id"]}"`);
    expect(response.headers["x-request-id"]).toBeTruthy();
  });

  it("redacts authentication fields from ordinary structured log properties", () => {
    const capture = createLogCapture();
    const logger = createLogger("development", capture.destination);

    logger.info(
      {
        authorization: "synthetic-authorization",
        Cookie: "synthetic-cookie",
        "set-cookie": "synthetic-set-cookie",
        password: "synthetic-password",
        MONGODB_URI: "mongodb://synthetic-uri-user:synthetic-uri-password@localhost/test",
        credentials: {
          passwordHash: "synthetic-password-hash",
          accessToken: "synthetic-access-token",
          refreshToken: "synthetic-refresh-token",
          signingKey: "synthetic-signing-key",
          JWT_SIGNING_SECRET: "synthetic-jwt-signing-secret",
          resetToken: "synthetic-reset-token",
          bearerToken: "synthetic-bearer-token",
          idToken: "synthetic-id-token",
          connectionString: "synthetic-connection-string"
        }
      },
      "Synthetic authentication fields"
    );

    const logs = capture.output();

    for (const secret of [
      "synthetic-authorization",
      "synthetic-cookie",
      "synthetic-set-cookie",
      "synthetic-password",
      "synthetic-password-hash",
      "synthetic-access-token",
      "synthetic-refresh-token",
      "synthetic-signing-key",
      "synthetic-jwt-signing-secret",
      "synthetic-reset-token",
      "synthetic-bearer-token",
      "synthetic-id-token",
      "synthetic-connection-string",
      "synthetic-uri-user",
      "synthetic-uri-password"
    ]) {
      expect(logs).not.toContain(secret);
    }
  });

  it("does not log credential-bearing registration request bodies", async () => {
    const capture = createLogCapture();
    const registerLearner: RegisterLearner = async () => undefined;
    const app = createLoggedApp(
      createLogger("development", capture.destination),
      registerLearner
    );

    await request(app)
      .post("/api/v1/auth/register")
      .send({
        email: "synthetic@example.test",
        fullName: "Synthetic User",
        password: "synthetic-body-password-secret"
      })
      .expect(202);

    expect(capture.output()).not.toContain("synthetic-body-password-secret");
  });

  it("does not log malformed JSON bodies and preserves the centralized error response", async () => {
    const capture = createLogCapture();
    const app = createLoggedApp(createLogger("development", capture.destination));
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Content-Type", "application/json")
      .send('{"password":"synthetic-malformed-body-secret",')
      .expect(400);

    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request body must contain valid JSON."
      }
    });
    expect(response.body.meta.requestId).toBe(response.headers["x-request-id"]);
    expect(capture.output()).not.toContain("synthetic-malformed-body-secret");
  });

  it("does not serialize unexpected error messages, stacks, causes, or properties", async () => {
    const capture = createLogCapture();
    const error = new Error("synthetic-error-message-secret", {
      cause: new Error("synthetic-error-cause-secret")
    });
    error.stack = "Error: synthetic-error-stack-secret";
    Object.assign(error, {
      authCredential: "synthetic-error-property-secret"
    });
    const registerLearner: RegisterLearner = async () => {
      throw error;
    };
    const app = createLoggedApp(
      createLogger("development", capture.destination),
      registerLearner
    );
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({
        email: "synthetic@example.test",
        fullName: "Synthetic User",
        password: "synthetic-request-password"
      })
      .expect(500);
    const logs = capture.output();

    for (const secret of [
      "synthetic-error-message-secret",
      "synthetic-error-stack-secret",
      "synthetic-error-cause-secret",
      "synthetic-error-property-secret",
      "synthetic-request-password"
    ]) {
      expect(logs).not.toContain(secret);
    }

    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(response.body.error.message).toBe("An unexpected error occurred.");
    expect(response.body.meta.requestId).toBe(response.headers["x-request-id"]);
    expect(logs).toContain('"errorType":"UnexpectedError"');
    expect(logs).toContain('"errorCode":"INTERNAL_ERROR"');
    expect(logs).toContain(`"requestId":"${response.headers["x-request-id"]}"`);
  });

  it("keeps test-environment logging silent", async () => {
    const capture = createLogCapture();
    const logger = createLogger("test", capture.destination);
    const app = createLoggedApp(logger);

    logger.info({ password: "synthetic-silent-password" }, "Test log");
    await request(app).get("/api/v1/health/live").expect(200);

    expect(capture.output()).toBe("");
  });

  it("retains the request ID middleware and response metadata correlation", async () => {
    const app = createLoggedApp(createLogger("test"));
    const response = await request(app)
      .get("/api/v1/health/live")
      .expect(200);

    expect(response.headers["x-request-id"]).toBe(response.body.meta.requestId);
  });
});

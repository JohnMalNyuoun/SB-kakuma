import type {
  CourseEnrollmentRecord,
  InstitutionWorkspaceRecord
} from "@skillbridge/shared";
import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createApp } from "../../../src/app.js";
import type { AuthenticatedAccountRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import type { EnrollmentRouteServices } from "../../../src/modules/enrollments/routes/enrollment.routes.js";
import type { InstitutionWorkspaceServices } from "../../../src/modules/institutions/routes/institution.routes.js";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const learnerId = "65a1b2c3d4e5f67890123456";
const instructorId = "65a1b2c3d4e5f67890123457";
const enrollmentId = "65a1b2c3d4e5f67890123458";
const courseId = "65a1b2c3d4e5f67890123459";
const institutionId = "65a1b2c3d4e5f67890123460";
const signingSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

const enrollment: CourseEnrollmentRecord = {
  id: enrollmentId,
  course: {
    id: courseId,
    title: "Foundations",
    description: "Course overview.",
    learningObjectives: ["Understand the foundations."],
    category: "Learning",
    level: "Beginner",
    language: "en",
    learningMode: "online",
    publishedAt: "2026-11-27T00:00:00.000Z",
    curriculum: []
  },
  completedLessonIds: [],
  completedLessons: 0,
  totalLessons: 0,
  completedObjectives: [],
  progressPercent: 0,
  status: "not_started",
  enrolledAt: "2026-11-27T00:00:00.000Z"
};

const institution: InstitutionWorkspaceRecord = {
  id: institutionId,
  displayName: "Approved Learning Centre",
  status: "approved",
  permissions: ["course.create", "course.edit"]
};

function account(
  id: string,
  role: "learner" | "instructor",
  status: "active" | "pending_verification" = "active"
): AuthenticatedAccountRecord {
  return {
    id,
    email: `${role}@example.org`,
    displayName: role,
    role,
    status,
    authVersion: 1,
    emailVerifiedAt:
      status === "active" ? new Date("2026-11-01T00:00:00.000Z") : null,
    platformAdminMfaEnabled: false
  };
}

function createTestApp(
  services: EnrollmentRouteServices,
  institutionWorkspaceServices: InstitutionWorkspaceServices,
  learnerStatus: "active" | "pending_verification" = "active"
) {
  const config: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED"
  > = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173",
    AUTHENTICATION_ENABLED: "true",
    JWT_SIGNING_SECRET: signingSecret
  });

  return createApp({
    config,
    isDatabaseConnected: () => true,
    isAuthenticationMigrationReady: () => true,
    verifyAccessToken: async (token) => ({
      subject: token === "instructor-token" ? instructorId : learnerId,
      role: token === "instructor-token" ? "instructor" : "learner",
      authVersion: 1
    }),
    findAuthenticatedAccount: async (id) =>
      id === instructorId
        ? account(instructorId, "instructor")
        : id === learnerId
          ? account(learnerId, "learner", learnerStatus)
          : null,
    enrollmentServices: services,
    institutionWorkspaceServices
  });
}

function createEnrollmentServices(
  overrides: Partial<EnrollmentRouteServices> = {}
): EnrollmentRouteServices {
  return {
    list: async () => [enrollment],
    enroll: async () => enrollment,
    updateProgress: async () => ({
      ...enrollment,
      completedObjectives: [0],
      progressPercent: 100,
      status: "completed",
      completedAt: "2026-11-27T00:01:00.000Z"
    }),
    completeLesson: async () => ({ enrollment }),
    ...overrides
  };
}

describe("learner enrollment routes", () => {
  it("returns persisted learner enrollments for the authenticated learner", async () => {
    const list = vi.fn(async () => [enrollment]);
    const services = createEnrollmentServices({ list });
    const app = createTestApp(services, { list: async () => [] });

    const response = await request(app)
      .get("/api/v1/enrollments/me")
      .set("Authorization", "Bearer learner-token")
      .expect(200);

    expect(response.body.data).toEqual([enrollment]);
    expect(list).toHaveBeenCalledWith(learnerId);
  });

  it("rejects other roles and unauthenticated callers before invoking services", async () => {
    const list = vi.fn(async () => [enrollment]);
    const services = createEnrollmentServices({ list });
    const app = createTestApp(services, { list: async () => [] });

    await request(app).get("/api/v1/enrollments/me").expect(401);
    await request(app)
      .get("/api/v1/enrollments/me")
      .set("Authorization", "Bearer instructor-token")
      .expect(403);

    expect(list).not.toHaveBeenCalled();
  });

  it("validates enrollment requests and binds them to the authenticated learner", async () => {
    const enroll = vi.fn(async () => enrollment);
    const services = createEnrollmentServices({ enroll });
    const app = createTestApp(services, { list: async () => [] });

    await request(app)
      .post("/api/v1/enrollments")
      .set("Authorization", "Bearer learner-token")
      .send({ courseId: "not-an-id" })
      .expect(400);

    await request(app)
      .post("/api/v1/enrollments")
      .set("Authorization", "Bearer learner-token")
      .send({ courseId })
      .expect(200);

    expect(enroll).toHaveBeenCalledWith(learnerId, courseId);
    expect(enroll).toHaveBeenCalledTimes(1);
  });

  it("allows an authenticated learner to enroll before verifying their email", async () => {
    const enroll = vi.fn(async () => enrollment);
    const app = createTestApp(
      createEnrollmentServices({ enroll }),
      { list: async () => [] },
      "pending_verification"
    );

    await request(app)
      .post("/api/v1/enrollments")
      .set("Authorization", "Bearer learner-token")
      .send({ courseId })
      .expect(200);

    expect(enroll).toHaveBeenCalledWith(learnerId, courseId);
  });

  it("updates only the authenticated learner's enrollment progress", async () => {
    const updateProgress = vi.fn(async () => ({
      ...enrollment,
      completedObjectives: [0],
      progressPercent: 100,
      status: "completed" as const,
      completedAt: "2026-11-27T00:01:00.000Z"
    }));
    const app = createTestApp(
      createEnrollmentServices({ updateProgress }),
      { list: async () => [] }
    );

    await request(app)
      .patch(`/api/v1/enrollments/${enrollmentId}/progress`)
      .set("Authorization", "Bearer learner-token")
      .send({ completedObjectives: [0] })
      .expect(200);

    expect(updateProgress).toHaveBeenCalledWith(
      learnerId,
      enrollmentId,
      [0]
    );
  });

  it("returns only workspace institutions supplied for the signed-in user", async () => {
    const list = vi.fn(async () => [institution]);
    const app = createTestApp(createEnrollmentServices(), { list });

    const response = await request(app)
      .get("/api/v1/institutions/me")
      .set("Authorization", "Bearer instructor-token")
      .expect(200);

    expect(response.body.data).toEqual([institution]);
    expect(list).toHaveBeenCalledWith(instructorId);
  });
});
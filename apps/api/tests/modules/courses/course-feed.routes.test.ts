import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createApp } from "../../../src/app.js";
import type { CourseRouteServices } from "../../../src/modules/courses/routes/course.routes.js";
import type { PublicCourse } from "@skillbridge/shared";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const course: PublicCourse = {
  id: "65f1b2c3d4e5f67890123456",
  title: "Introductory Biology",
  description: "An introduction to biology.",
  learningObjectives: ["Describe cells."],
  category: "science",
  level: "beginner",
  language: "en",
  learningMode: "online",
  publishedAt: "2026-01-02T03:04:05.000Z"
};

function createTestApp(
  isDatabaseConnected: () => boolean,
  courseServices: CourseRouteServices
) {
  const config: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED"
  > = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173",
    AUTHENTICATION_ENABLED: "false"
  });

  return createApp({
    config,
    isDatabaseConnected,
    courseServices,
    verifyAccessToken: async (token) => {
      if (token !== "test-token") {
        throw new Error("Invalid test token.");
      }
      return {
        subject: "learner-1",
        role: "learner",
        authVersion: 0
      };
    },
    findAuthenticatedAccount: async (accountId) =>
      accountId === "learner-1"
        ? {
            id: "learner-1",
            email: "learner@example.test",
            displayName: "Alex Learner",
            role: "learner",
            status: "active",
            authVersion: 0,
            emailVerifiedAt: new Date()
          }
        : null
  });
}

function createServices(): CourseRouteServices {
  return {
    listPublished: vi.fn().mockResolvedValue({
      items: [course],
      pagination: {
        page: 1,
        pageSize: 12,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false
      }
    }),
    getPublished: vi.fn().mockResolvedValue(course)
  };
}

describe("authenticated course routes", () => {
  it("rejects visitors from the published course catalogue", async () => {
    const services = createServices();
    const app = createTestApp(() => true, services);

    const response = await request(app).get("/api/v1/courses").expect(401);

    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(services.listPublished).not.toHaveBeenCalled();
  });

  it("allows authenticated users to list published courses", async () => {
    const services = createServices();
    const app = createTestApp(() => true, services);
    const response = await request(app)
      .get("/api/v1/courses")
      .set("Authorization", "Bearer test-token")
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.items).toEqual([course]);
    expect(services.listPublished).toHaveBeenCalledWith({
      page: 1,
      pageSize: 12
    });
  });

  it("passes search and all supported filters to the published list service", async () => {
    const services = createServices();
    const app = createTestApp(() => true, services);

    await request(app)
      .get(
        "/api/v1/courses?search=biology&category=science&learningMode=online&level=beginner&page=2&pageSize=10"
      )
      .set("Authorization", "Bearer test-token")
      .expect(200);

    expect(services.listPublished).toHaveBeenCalledWith({
      search: "biology",
      category: "science",
      learningMode: "online",
      level: "beginner",
      page: 2,
      pageSize: 10
    });
  });

  it("rejects invalid query parameters before calling the service", async () => {
    const services = createServices();
    const app = createTestApp(() => true, services);
    const response = await request(app)
      .get("/api/v1/courses?status=draft&pageSize=500")
      .set("Authorization", "Bearer test-token")
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(services.listPublished).not.toHaveBeenCalled();
  });

  it("rejects visitors from course details", async () => {
    const services = createServices();
    const app = createTestApp(() => true, services);

    const response = await request(app)
      .get(`/api/v1/courses/${course.id}`)
      .expect(401);

    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(services.getPublished).not.toHaveBeenCalled();
  });

  it("returns published details to authenticated users and hides unavailable courses", async () => {
    const services = createServices();
    const app = createTestApp(() => true, services);

    const response = await request(app)
      .get(`/api/v1/courses/${course.id}`)
      .set("Authorization", "Bearer test-token")
      .expect(200);
    expect(response.body.data).toEqual(course);
    expect(services.getPublished).toHaveBeenCalledWith(course.id);

    vi.mocked(services.getPublished).mockResolvedValueOnce(null);
    const unpublished = await request(app)
      .get(`/api/v1/courses/${course.id}`)
      .set("Authorization", "Bearer test-token")
      .expect(404);
    expect(unpublished.body.error.code).toBe("NOT_FOUND");
  });

  it("returns the standard unavailable response while the database is disconnected", async () => {
    const services = createServices();
    const app = createTestApp(() => false, services);
    const response = await request(app)
      .get("/api/v1/courses")
      .expect(503);

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(services.listPublished).not.toHaveBeenCalled();
  });
});

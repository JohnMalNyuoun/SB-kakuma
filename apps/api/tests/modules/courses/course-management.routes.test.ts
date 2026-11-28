import type {
  CourseFeedQuery,
  CourseCreateRequest,
  ManagedCourse,
  PaginatedResponse,
  PublicCourse
} from "@skillbridge/shared";
import express, {
  type NextFunction,
  type Request,
  type Response
} from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedAccountRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import { HttpError } from "../../../src/middleware/errors.js";
import { requestIdMiddleware } from "../../../src/middleware/requestId.js";
import {
  createCourseRouter,
  type CourseManagementRouteServices,
  type CourseRouteAuthentication
} from "../../../src/modules/courses/routes/course.routes.js";

const instructorId = "65a1b2c3d4e5f67890123457";
const learnerId = "65a1b2c3d4e5f67890123456";
const courseId = "65a1b2c3d4e5f67890123459";

const createRequest: CourseCreateRequest = {
  title: "Foundations",
  description: "A course overview.",
  learningObjectives: ["Understand the foundations."],
  category: "Learning",
  level: "Beginner",
  language: "en",
  learningMode: "online"
};

const managedCourse: ManagedCourse = {
  title: createRequest.title,
  description: createRequest.description,
  learningObjectives: createRequest.learningObjectives,
  category: createRequest.category,
  level: createRequest.level,
  language: createRequest.language,
  learningMode: createRequest.learningMode,
  curriculum: [],
  id: courseId,
  status: "published"
};

function account(
  id: string,
  role: "learner" | "instructor"
): AuthenticatedAccountRecord {
  return {
    id,
    email: `${role}@example.org`,
    displayName: role,
    role,
    status: "active",
    authVersion: 1,
    emailVerifiedAt: new Date("2026-11-01T00:00:00.000Z"),
    platformAdminMfaEnabled: false
  };
}

function createManagementServices(
  overrides: Partial<CourseManagementRouteServices> = {}
): CourseManagementRouteServices {
  return {
    listInstructor: async () => [],
    createInstructor: async () => managedCourse,
    updateInstructor: async () => managedCourse,
    publishInstructor: async () => ({ ...managedCourse, status: "published" }),
    archiveInstructor: async () => ({ ...managedCourse, status: "archived" }),
    listInstructorAnnouncements: async () => [],
    listInstitution: async () => [],
    createInstitution: async () => managedCourse,
    updateInstitution: async () => managedCourse,
    publishInstitution: async () => ({ ...managedCourse, status: "published" }),
    publishAnnouncement: async () => 0,
    ...overrides
  };
}

function createTestApp(services: CourseManagementRouteServices) {
  const isDatabaseConnected = () => true;
  const authentication: CourseRouteAuthentication = {
    authenticationEnabled: true,
    isAuthenticationMigrationReady: () => true,
    isDatabaseConnected,
    verifyAccessToken: async (token) => ({
      subject: token === "learner-token" ? learnerId : instructorId,
      role: token === "learner-token" ? "learner" : "instructor",
      authVersion: 1
    }),
    findAuthenticatedAccount: async (id) =>
      id === learnerId
        ? account(learnerId, "learner")
        : id === instructorId
          ? account(instructorId, "instructor")
          : null
  };
  const emptyFeed = async (
    query: CourseFeedQuery
  ): Promise<PaginatedResponse<PublicCourse>> => {
    void query;
    return {
      items: [],
      pagination: {
        page: 1,
        pageSize: 12,
        totalItems: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false
      }
    };
  };
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  app.use(
    "/api/v1/courses",
    createCourseRouter(
      isDatabaseConnected,
      {
        listPublished: emptyFeed,
        getPublished: async () => null
      },
      authentication,
      services
    )
  );
  app.use(
    (
      error: unknown,
      _request: Request,
      response: Response,
      next: NextFunction
    ) => {
      if (error instanceof HttpError) {
        response.status(error.statusCode).json({ message: error.message });
        return;
      }
      next(error);
    }
  );
  return app;
}

describe("course management routes", () => {
  it("denies learner course management and immediately publishes instructor-created courses", async () => {
    const createInstructor = vi.fn(async () => managedCourse);
    const app = createTestApp(createManagementServices({ createInstructor }));

    await request(app)
      .get("/api/v1/courses/mine")
      .set("Authorization", "Bearer learner-token")
      .expect(403);

    const response = await request(app)
      .post("/api/v1/courses/mine")
      .set("Authorization", "Bearer instructor-token")
      .send(createRequest);

    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body.data.status).toBe("published");
    expect(createInstructor).toHaveBeenCalledWith(
      expect.objectContaining({ id: instructorId, role: "instructor" }),
      createRequest
    );
  });

  it("validates course draft requests before invoking the service", async () => {
    const createInstructor = vi.fn(async () => managedCourse);
    const app = createTestApp(createManagementServices({ createInstructor }));

    await request(app)
      .post("/api/v1/courses/mine")
      .set("Authorization", "Bearer instructor-token")
      .send({ title: "Only a title" })
      .expect(400);

    expect(createInstructor).not.toHaveBeenCalled();
  });

  it("does not expose a course submission-for-review route", async () => {
    const app = createTestApp(createManagementServices());
    await request(app)
      .post(`/api/v1/courses/mine/${courseId}/submit`)
      .set("Authorization", "Bearer instructor-token")
      .expect(404);
  });

  it("allows an authenticated instructor to publish directly without the review transaction gate", async () => {
    const publishInstructor = vi.fn(async () => ({
      ...managedCourse,
      status: "published" as const
    }));
    const app = createTestApp(createManagementServices({ publishInstructor }));

    await request(app)
      .post(`/api/v1/courses/mine/${courseId}/publish`)
      .set("Authorization", "Bearer instructor-token")
      .expect(200);
    await request(app)
      .post(`/api/v1/courses/mine/${courseId}/publish`)
      .set("Authorization", "Bearer learner-token")
      .expect(403);

    expect(publishInstructor).toHaveBeenCalledOnce();
    expect(publishInstructor).toHaveBeenCalledWith(
      expect.objectContaining({ id: instructorId, role: "instructor" }),
      courseId
    );
  });

  it("sends a validated announcement only through the authenticated instructor route", async () => {
    const publishAnnouncement = vi.fn(async () => 2);
    const app = createTestApp(
      createManagementServices({ publishAnnouncement })
    );

    await request(app)
      .post(`/api/v1/courses/mine/${courseId}/announcements`)
      .set("Authorization", "Bearer instructor-token")
      .send({ title: "Next class", message: "We begin next week." })
      .expect(201);
    await request(app)
      .post(`/api/v1/courses/mine/${courseId}/announcements`)
      .set("Authorization", "Bearer learner-token")
      .send({ title: "Next class", message: "We begin next week." })
      .expect(403);

    expect(publishAnnouncement).toHaveBeenCalledWith(
      instructorId,
      courseId,
      "Next class",
      "We begin next week.",
      undefined
    );
    expect(publishAnnouncement).toHaveBeenCalledOnce();
  });
});
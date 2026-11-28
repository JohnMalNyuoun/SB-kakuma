import type {
  CourseCreateRequest,
  ManagedCourse
} from "@skillbridge/shared";
import { Types } from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUserContext } from "../../../src/middleware/authentication.js";
import type { CreateCourseRecord } from "../../../src/modules/courses/repositories/course.repository.js";

const courseRepositoryMocks = vi.hoisted(() => ({
  createCourse: vi.fn(),
  listCoursesByInstitution: vi.fn(),
  listCoursesByOwner: vi.fn()
}));

vi.mock("../../../src/modules/courses/repositories/course.repository.js", () => ({
  createCourse: courseRepositoryMocks.createCourse,
  listCoursesByInstitution: courseRepositoryMocks.listCoursesByInstitution,
  listCoursesByOwner: courseRepositoryMocks.listCoursesByOwner
}));

import { CourseModel } from "../../../src/modules/courses/models/course.model.js";
import {
  createInstitutionCourse,
  createInstructorCourse,
  publishInstitutionCourse
} from "../../../src/modules/courses/services/course-management.service.js";

const instructorId = new Types.ObjectId().toString();
const institutionId = new Types.ObjectId().toString();
const courseInput: CourseCreateRequest = {
  title: "Course publishing basics",
  description: "A short course.",
  learningObjectives: ["Understand immediate publication."],
  category: "Learning",
  level: "Beginner",
  language: "en",
  learningMode: "online",
  curriculum: [
    {
      title: "Introduction",
      lessons: [
        {
          title: "Welcome",
          contentType: "text",
          content: "Welcome to the course.",
          resources: []
        }
      ]
    }
  ]
};

function account(
  role: "instructor" | "institution_admin"
): AuthenticatedUserContext {
  return {
    id: instructorId,
    email: "owner@example.org",
    fullName: "Course Owner",
    role,
    status: "active",
    emailVerifiedAt: null
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  courseRepositoryMocks.createCourse.mockImplementation(
    async (input: CreateCourseRecord) => new CourseModel(input)
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("course publishing", () => {
  it("creates instructor courses as published immediately", async () => {
    const course = await createInstructorCourse(
      account("instructor"),
      courseInput
    );

    expect(course.status).toBe("published");
    expect(course.publishedAt).toBeDefined();
    expect(courseRepositoryMocks.createCourse).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "published",
        publishedAt: expect.any(Date)
      })
    );
  });

  it("creates institution courses as published immediately", async () => {
    const course = await createInstitutionCourse(
      account("institution_admin"),
      institutionId,
      courseInput
    );

    expect(course.status).toBe("published");
    expect(course.publishedAt).toBeDefined();
    expect(courseRepositoryMocks.createCourse).toHaveBeenCalledWith(
      expect.objectContaining({
        institutionId: new Types.ObjectId(institutionId),
        status: "published",
        publishedAt: expect.any(Date)
      })
    );
  });

  it("publishes an existing institution course directly without a review transaction", async () => {
    const occurredAt = new Date("2026-11-28T05:00:00.000Z");
    const course = new CourseModel({
      ...courseInput,
      ownerAccountId: new Types.ObjectId(instructorId),
      institutionId: new Types.ObjectId(institutionId),
      status: "submitted"
    });
    vi.spyOn(CourseModel, "findById").mockReturnValue({
      exec: vi.fn().mockResolvedValue(course)
    } as never);
    vi.spyOn(course, "save").mockResolvedValue(course);

    const result: ManagedCourse = await publishInstitutionCourse(
      account("institution_admin"),
      institutionId,
      course._id.toString(),
      () => occurredAt
    );

    expect(result.status).toBe("published");
    expect(result.publishedAt).toBe(occurredAt.toISOString());
    expect(course.submittedAt).toBeUndefined();
    expect(course.save).toHaveBeenCalledOnce();
  });
});

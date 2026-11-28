import type { CourseStatus } from "@skillbridge/shared";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const courseModelMocks = vi.hoisted(() => ({
  create: vi.fn(),
  findById: vi.fn(),
  find: vi.fn()
}));

vi.mock("../../../src/modules/courses/models/course.model.js", () => ({
  CourseModel: courseModelMocks
}));

import {
  createCourse,
  findCourseById,
  listCoursesByOwner,
  type CreateCourseRecord
} from "../../../src/modules/courses/repositories/course.repository.js";

function createQuery(value: unknown) {
  return {
    exec: vi.fn().mockResolvedValue(value),
    sort: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis()
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("course repository", () => {
  it("creates a course from trusted input", async () => {
    const ownerAccountId = new Types.ObjectId();
    const createdCourse = { id: "course-1" };
    const input: CreateCourseRecord = {
      ownerAccountId,
      title: "Introductory Biology",
      description: "An introductory course.",
      learningObjectives: ["Describe cellular structures."],
      category: "science",
      level: "beginner",
      language: "en",
      learningMode: "online"
    };
    courseModelMocks.create.mockResolvedValue(createdCourse);

    await expect(createCourse(input)).resolves.toBe(createdCourse);
    expect(courseModelMocks.create).toHaveBeenCalledWith(input);
  });

  it("finds courses by identifier", async () => {
    const courseId = new Types.ObjectId();
    const course = { id: courseId.toString() };
    const query = createQuery(course);
    courseModelMocks.findById.mockReturnValue(query);

    await expect(findCourseById(courseId)).resolves.toBe(course);
    expect(courseModelMocks.findById).toHaveBeenCalledWith(courseId);
    expect(query.exec).toHaveBeenCalledOnce();
  });

  it("lists courses using owner and optional status filters with a bounded query", async () => {
    const ownerAccountId = new Types.ObjectId();
    const courses = [{ id: "course-1" }];
    const query = createQuery(courses);
    courseModelMocks.find.mockReturnValue(query);
    const status: CourseStatus = "draft";

    await expect(listCoursesByOwner(ownerAccountId, status)).resolves.toBe(
      courses
    );
    expect(courseModelMocks.find).toHaveBeenCalledWith({
      ownerAccountId,
      institutionId: { $exists: false },
      status
    });
    expect(query.sort).toHaveBeenCalledWith({ updatedAt: -1 });
    expect(query.limit).toHaveBeenCalledWith(100);
    expect(query.exec).toHaveBeenCalledOnce();
  });

  it("lists all statuses for the owner when no status filter is provided", async () => {
    const ownerAccountId = new Types.ObjectId();
    const query = createQuery([]);
    courseModelMocks.find.mockReturnValue(query);

    await listCoursesByOwner(ownerAccountId);

    expect(courseModelMocks.find).toHaveBeenCalledWith({
      ownerAccountId,
      institutionId: { $exists: false }
    });
  });
});

import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const courseRepositoryMocks = vi.hoisted(() => ({
  listPublishedCourses: vi.fn(),
  findPublishedCourseById: vi.fn()
}));

vi.mock("../../../src/modules/courses/repositories/course.repository.js", () => ({
  listPublishedCourses: courseRepositoryMocks.listPublishedCourses,
  findPublishedCourseById: courseRepositoryMocks.findPublishedCourseById
}));

import {
  getPublicCourse,
  listPublicCourses
} from "../../../src/modules/courses/services/course-feed.service.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("public course feed service", () => {
  it("returns an explicit public DTO and calculated pagination", async () => {
    const id = new Types.ObjectId();
    const course = {
      _id: id,
      title: "Biology",
      description: "An introduction to biology.",
      learningObjectives: ["Describe cells."],
      category: "science",
      level: "beginner",
      language: "en",
      learningMode: "online" as const,
      publishedAt: new Date("2026-01-02T03:04:05.000Z"),
      ownerAccountId: new Types.ObjectId(),
      institutionId: new Types.ObjectId(),
      rejectionReason: "private"
    };
    courseRepositoryMocks.listPublishedCourses.mockResolvedValue({
      courses: [course],
      totalItems: 21
    });

    const result = await listPublicCourses({
      page: 2,
      pageSize: 10,
      search: "biology"
    });

    expect(result).toEqual({
      items: [
        {
          id: id.toString(),
          title: "Biology",
          description: "An introduction to biology.",
          learningObjectives: ["Describe cells."],
          category: "science",
          level: "beginner",
          language: "en",
          learningMode: "online",
          publishedAt: "2026-01-02T03:04:05.000Z"
        }
      ],
      pagination: {
        page: 2,
        pageSize: 10,
        totalItems: 21,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: true
      }
    });
    expect(JSON.stringify(result)).not.toContain("ownerAccountId");
    expect(JSON.stringify(result)).not.toContain("institutionId");
    expect(JSON.stringify(result)).not.toContain("rejectionReason");
  });

  it("returns no public course when the published-only lookup finds nothing", async () => {
    courseRepositoryMocks.findPublishedCourseById.mockResolvedValue(null);

    await expect(getPublicCourse(new Types.ObjectId().toString())).resolves.toBe(
      null
    );
  });
});

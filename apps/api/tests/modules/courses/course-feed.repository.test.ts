import type { CourseFeedQuery } from "@skillbridge/shared";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const courseModelMocks = vi.hoisted(() => ({
  find: vi.fn(),
  findOne: vi.fn(),
  countDocuments: vi.fn()
}));

vi.mock("../../../src/modules/courses/models/course.model.js", () => ({
  CourseModel: courseModelMocks
}));

import {
  findPublishedCourseById,
  listPublishedCourses
} from "../../../src/modules/courses/repositories/course.repository.js";

function createQuery(value: unknown) {
  return {
    exec: vi.fn().mockResolvedValue(value),
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maxTimeMS: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis()
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("published course repository queries", () => {
  it("lists only published courses with escaped filters and bounded pagination", async () => {
    const courses = [{ _id: new Types.ObjectId(), title: "Biology" }];
    const query = createQuery(courses);
    const countQuery = createQuery(1);
    courseModelMocks.find.mockReturnValue(query);
    courseModelMocks.countDocuments.mockReturnValue(countQuery);
    const input: CourseFeedQuery = {
      search: "bio.*logy",
      category: "science.*",
      learningMode: "online",
      level: "beginner",
      page: 2,
      pageSize: 10
    };

    await expect(listPublishedCourses(input)).resolves.toEqual({
      courses,
      totalItems: 1
    });

    const filter = courseModelMocks.find.mock.calls[0]?.[0] as {
      status: string;
      category: RegExp;
      learningMode: string;
      level: RegExp;
      $or: Array<Record<string, RegExp>>;
    };
    expect(filter.status).toBe("published");
    expect(filter.category.test("science.*")).toBe(true);
    expect(filter.category.test("scienceX")).toBe(false);
    expect(filter.learningMode).toBe("online");
    expect(filter.level.test("beginner")).toBe(true);
    expect(filter.$or[0]?.title?.source).toBe("bio\\.\\*logy");
    expect(courseModelMocks.countDocuments).toHaveBeenCalledWith(filter);
    expect(query.select).toHaveBeenCalledWith(
      "title description learningObjectives category level language learningMode publishedAt"
    );
    expect(query.sort).toHaveBeenCalledWith({ publishedAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(10);
    expect(query.limit).toHaveBeenCalledWith(10);
    expect(query.maxTimeMS).toHaveBeenCalledWith(3000);
    expect(countQuery.maxTimeMS).toHaveBeenCalledWith(3000);
  });

  it("looks up course details using both identifier and published status", async () => {
    const id = new Types.ObjectId();
    const course = { _id: id, title: "Biology" };
    const query = createQuery(course);
    courseModelMocks.findOne.mockReturnValue(query);

    await expect(findPublishedCourseById(id)).resolves.toBe(course);
    expect(courseModelMocks.findOne).toHaveBeenCalledWith({
      _id: id,
      status: "published"
    });
    expect(query.select).toHaveBeenCalledWith(
      "title description learningObjectives category level language learningMode publishedAt"
    );
  });
});

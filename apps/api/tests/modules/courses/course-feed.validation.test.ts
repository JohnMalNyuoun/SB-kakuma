import { describe, expect, it } from "vitest";
import { courseFeedQuerySchema } from "../../../src/modules/courses/validators/course-feed.schema.js";

describe("course feed query validation", () => {
  it("applies bounded default pagination", () => {
    expect(courseFeedQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 12
    });
  });

  it("accepts supported search and filter parameters", () => {
    expect(
      courseFeedQuerySchema.parse({
        search: "biology",
        category: "science",
        learningMode: "online",
        level: "beginner",
        page: "3",
        pageSize: "20"
      })
    ).toEqual({
      search: "biology",
      category: "science",
      learningMode: "online",
      level: "beginner",
      page: 3,
      pageSize: 20
    });
  });

  it("rejects unsupported, oversized, repeated, and unknown parameters", () => {
    const invalidQueries: unknown[] = [
      { learningMode: "self-paced" },
      { page: "0" },
      { page: "1001" },
      { pageSize: "51" },
      { search: "s".repeat(81) },
      { category: ["science"] },
      { status: "draft" }
    ];

    for (const query of invalidQueries) {
      expect(courseFeedQuerySchema.safeParse(query).success).toBe(false);
    }
  });

  it("rejects blank searches and filters", () => {
    expect(courseFeedQuerySchema.safeParse({ search: "  " }).success).toBe(
      false
    );
    expect(courseFeedQuerySchema.safeParse({ category: "" }).success).toBe(
      false
    );
  });
});

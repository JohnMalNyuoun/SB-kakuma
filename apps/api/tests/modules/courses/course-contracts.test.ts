import {
  COURSE_FIELD_LIMITS,
  COURSE_STATUSES,
  LEARNING_MODES,
  type CourseCreateRequest,
  type CourseStatus,
  type CourseUpdateRequest,
  type LearningMode
} from "@skillbridge/shared";
import { describe, expect, it } from "vitest";

describe("shared course contracts", () => {
  it("exports the approved learning modes and course statuses", () => {
    const learningMode: LearningMode = "hybrid";
    const courseStatus: CourseStatus = "under_review";

    expect(LEARNING_MODES).toEqual(["online", "physical", "hybrid"]);
    expect(COURSE_STATUSES).toEqual([
      "draft",
      "submitted",
      "under_review",
      "published",
      "rejected",
      "archived"
    ]);
    expect(learningMode).toBe("hybrid");
    expect(courseStatus).toBe("under_review");
  });

  it("exports typed create and update metadata contracts", () => {
    const createRequest: CourseCreateRequest = {
      title: "Introductory Biology",
      description: "An introductory course.",
      learningObjectives: ["Describe cellular structures."],
      category: "science",
      level: "beginner",
      language: "en",
      learningMode: "online"
    };
    const updateRequest: CourseUpdateRequest = {
      title: "Foundations of Biology"
    };

    expect(createRequest.learningMode).toBe("online");
    expect(updateRequest.title).toBe("Foundations of Biology");
    expect(COURSE_FIELD_LIMITS.titleMaxLength).toBe(160);
  });
});

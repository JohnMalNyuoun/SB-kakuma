import { COURSE_STATUSES, LEARNING_MODES } from "@skillbridge/shared";
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  courseSchema,
  CourseModel
} from "../../../src/modules/courses/models/course.model.js";

function validCourseInput() {
  return {
    ownerAccountId: new Types.ObjectId(),
    title: "  Introductory Biology  ",
    description: "  Explore foundational concepts.  ",
    learningObjectives: ["  Describe cellular structures.  "],
    category: "  science  ",
    level: "  beginner  ",
    language: "en-us",
    learningMode: "online" as const
  };
}

describe("Course model", () => {
  it("validates course metadata, normalizes values, and defaults to draft", async () => {
    const course = new CourseModel(validCourseInput());
    await course.validate();

    expect(course.title).toBe("Introductory Biology");
    expect(course.description).toBe("Explore foundational concepts.");
    expect(course.learningObjectives).toEqual([
      "Describe cellular structures."
    ]);
    expect(course.category).toBe("science");
    expect(course.level).toBe("beginner");
    expect(course.language).toBe("en-US");
    expect(course.status).toBe("draft");
  });

  it("requires the account owner and course metadata", async () => {
    const course = new CourseModel({});
    await expect(course.validate()).rejects.toThrow();
  });

  it("enforces title and description length limits", async () => {
    const shortTitle = new CourseModel({
      ...validCourseInput(),
      title: "ab"
    });
    await expect(shortTitle.validate()).rejects.toThrow();

    const longTitle = new CourseModel({
      ...validCourseInput(),
      title: "t".repeat(161)
    });
    await expect(longTitle.validate()).rejects.toThrow();

    const longDescription = new CourseModel({
      ...validCourseInput(),
      description: "d".repeat(5001)
    });
    await expect(longDescription.validate()).rejects.toThrow();

    const longCategory = new CourseModel({
      ...validCourseInput(),
      category: "c".repeat(81)
    });
    await expect(longCategory.validate()).rejects.toThrow();

    const longLevel = new CourseModel({
      ...validCourseInput(),
      level: "l".repeat(41)
    });
    await expect(longLevel.validate()).rejects.toThrow();
  });

  it("enforces learning objective count and item length limits", async () => {
    const noObjectives = new CourseModel({
      ...validCourseInput(),
      learningObjectives: []
    });
    await expect(noObjectives.validate()).rejects.toThrow();

    const tooManyObjectives = new CourseModel({
      ...validCourseInput(),
      learningObjectives: Array.from({ length: 21 }, () => "Objective")
    });
    await expect(tooManyObjectives.validate()).rejects.toThrow();

    const longObjective = new CourseModel({
      ...validCourseInput(),
      learningObjectives: ["o".repeat(251)]
    });
    await expect(longObjective.validate()).rejects.toThrow();
  });

  it("accepts each learning mode and status and rejects unknown values", async () => {
    expect(LEARNING_MODES).toEqual(["online", "physical", "hybrid"]);
    expect(COURSE_STATUSES).toEqual([
      "draft",
      "submitted",
      "under_review",
      "published",
      "rejected",
      "archived"
    ]);

    for (const learningMode of LEARNING_MODES) {
      const course = new CourseModel({
        ...validCourseInput(),
        learningMode
      });
      await expect(course.validate()).resolves.toBeUndefined();
    }

    for (const status of COURSE_STATUSES) {
      const course = new CourseModel({
        ...validCourseInput(),
        status
      });
      await expect(course.validate()).resolves.toBeUndefined();
    }

    const invalidMode = new CourseModel(validCourseInput());
    invalidMode.set("learningMode", "self-paced");
    await expect(invalidMode.validate()).rejects.toThrow();

    const invalidStatus = new CourseModel(validCourseInput());
    invalidStatus.set("status", "pending");
    await expect(invalidStatus.validate()).rejects.toThrow();

  });

  it("supports an optional institution association and managed asset reference", async () => {
    const institutionId = new Types.ObjectId();
    const course = new CourseModel({
      ...validCourseInput(),
      institutionId,
      thumbnailAssetRef: "asset_42"
    });
    await course.validate();

    expect(course.institutionId?.toString()).toBe(institutionId.toString());
    expect(course.thumbnailAssetRef).toBe("asset_42");

    const externalUrl = new CourseModel({
      ...validCourseInput(),
      thumbnailAssetRef: "https://example.org/image.png"
    });
    await expect(externalUrl.validate()).rejects.toThrow();
  });

  it("rejects malformed language tags and invalid dates", async () => {
    const invalidLanguage = new CourseModel({
      ...validCourseInput(),
      language: "en_US"
    });
    await expect(invalidLanguage.validate()).rejects.toThrow();

    const invalidDate = new CourseModel(validCourseInput());
    invalidDate.submittedAt = new Date(Number.NaN);
    await expect(invalidDate.validate()).rejects.toThrow();

    const longLanguage = new CourseModel({
      ...validCourseInput(),
      language: "a".repeat(256)
    });
    await expect(longLanguage.validate()).rejects.toThrow();
  });

  it("uses strict fields, timestamps, indexes, and safe JSON serialization", () => {
    expect(() =>
      new CourseModel({
        ...validCourseInput(),
        unexpectedField: "not allowed"
      })
    ).toThrow();
    expect(courseSchema.options.strict).toBe("throw");
    expect(courseSchema.options.timestamps).toBe(true);

    const course = new CourseModel({
      ...validCourseInput(),
      institutionId: new Types.ObjectId(),
      rejectionReason: "private review note"
    });
    const serialized = course.toJSON();

    expect(serialized).toHaveProperty("id", course._id.toString());
    expect(serialized).not.toHaveProperty("_id");
    expect(serialized).not.toHaveProperty("__v");
    expect(serialized).not.toHaveProperty("ownerAccountId");
    expect(serialized).not.toHaveProperty("institutionId");
    expect(serialized).not.toHaveProperty("rejectionReason");

    const expectedIndexes = [
      {
        keys: { ownerAccountId: 1, status: 1, updatedAt: -1 },
        name: "idx_courses_owner_status_updated_at"
      },
      {
        keys: { status: 1, submittedAt: 1 },
        name: "idx_courses_status_submitted_at"
      },
      {
        keys: { institutionId: 1, status: 1 },
        name: "idx_courses_institution_status"
      },
      {
        keys: { status: 1, publishedAt: -1, _id: -1 },
        name: "idx_courses_status_published_at_id"
      }
    ];

    for (const expected of expectedIndexes) {
      expect(courseSchema.indexes()).toContainEqual([
        expected.keys,
        expect.objectContaining({ name: expected.name })
      ]);
    }
  });
});

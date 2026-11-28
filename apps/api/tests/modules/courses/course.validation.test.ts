import { describe, expect, it } from "vitest";
import {
  courseCreateSchema,
  courseUpdateSchema
} from "../../../src/modules/courses/validators/course.schema.js";

const validCourseInput = {
  title: "Introductory Biology",
  description: "An introductory course.",
  learningObjectives: ["Describe cellular structures."],
  category: "science",
  level: "beginner",
  language: "en-US",
  learningMode: "online" as const
};

describe("course validation schemas", () => {
  it("accepts valid create metadata and an optional institution", () => {
    const result = courseCreateSchema.safeParse({
      ...validCourseInput,
      institutionId: "65f1b2c3d4e5f67890123456",
      thumbnailAssetRef: "asset_42"
    });

    expect(result.success).toBe(true);
  });

  it("accepts real lesson curriculum and rejects invalid media or empty lessons", () => {
    const curriculum = [{
      title: "Module one",
      lessons: [
        {
          title: "Text lesson",
          contentType: "text",
          content: "Lesson content.",
          resources: [{ title: "Worksheet", url: "https://example.org/worksheet.pdf" }]
        },
        {
          title: "Video lesson",
          contentType: "video",
          videoUrl: "https://media.example.org/lesson.mp4",
          resources: []
        }
      ]
    }];
    expect(
      courseCreateSchema.safeParse({ ...validCourseInput, curriculum }).success
    ).toBe(true);
    expect(
      courseCreateSchema.safeParse({
        ...validCourseInput,
        curriculum: [{
          title: "Module one",
          lessons: [{
            title: "Video lesson",
            contentType: "video",
            videoUrl: "http://media.example.org/lesson.mp4"
          }]
        }]
      }).success
    ).toBe(false);
    expect(
      courseCreateSchema.safeParse({
        ...validCourseInput,
        curriculum: [{ title: "Empty module", lessons: [] }]
      }).success
    ).toBe(false);
  });

  it("rejects missing required fields and invalid language tags", () => {
    expect(courseCreateSchema.safeParse({}).success).toBe(false);
    expect(
      courseCreateSchema.safeParse({
        ...validCourseInput,
        language: "en_US"
      }).success
    ).toBe(false);
  });

  it("rejects excessive lengths, counts, invalid enums, and external media URLs", () => {
    const invalidLengths = [
      { title: "t".repeat(161) },
      { description: "d".repeat(5001) },
      { learningObjectives: Array.from({ length: 21 }, () => "Objective") },
      { learningObjectives: ["o".repeat(251)] },
      { category: "c".repeat(81) },
      { level: "l".repeat(41) },
      { language: "a".repeat(256) },
      { thumbnailAssetRef: "a".repeat(129) }
    ];

    for (const invalidFields of invalidLengths) {
      expect(
        courseCreateSchema.safeParse({
          ...validCourseInput,
          ...invalidFields
        }).success
      ).toBe(false);
    }

    expect(
      courseCreateSchema.safeParse({
        ...validCourseInput,
        learningMode: "self-paced"
      }).success
    ).toBe(false);
    expect(
      courseCreateSchema.safeParse({
        ...validCourseInput,
        thumbnailAssetRef: "https://example.org/image.png"
      }).success
    ).toBe(false);
    expect(
      courseCreateSchema.safeParse({
        ...validCourseInput,
        institutionId: "not-an-object-id"
      }).success
    ).toBe(false);
    expect(
      courseCreateSchema.safeParse({
        ...validCourseInput,
        title: 42
      }).success
    ).toBe(false);
  });

  it("rejects unknown and protected fields on create", () => {
    for (const protectedField of [
      "ownerAccountId",
      "status",
      "submittedAt",
      "publishedAt",
      "rejectionReason",
      "reviewerId",
      "createdAt",
      "updatedAt"
    ]) {
      expect(
        courseCreateSchema.safeParse({
          ...validCourseInput,
          [protectedField]: "attacker-controlled"
        }).success
      ).toBe(false);
    }
  });

  it("accepts only editable metadata on updates and rejects empty updates", () => {
    expect(courseUpdateSchema.safeParse({ title: "New title" }).success).toBe(
      true
    );
    expect(courseUpdateSchema.safeParse({}).success).toBe(false);

    for (const protectedField of [
      "ownerAccountId",
      "status",
      "submittedAt",
      "publishedAt",
      "rejectionReason",
      "reviewerId",
      "createdAt",
      "updatedAt",
      "institutionId"
    ]) {
      expect(
        courseUpdateSchema.safeParse({
          title: "New title",
          [protectedField]: "attacker-controlled"
        }).success
      ).toBe(false);
    }
  });
});

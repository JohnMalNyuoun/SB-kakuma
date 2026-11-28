import {
  COURSE_FIELD_LIMITS,
  COURSE_CURRICULUM_LIMITS,
  LEARNING_MODES,
  type CourseCreateRequest,
  type CourseUpdateRequest
} from "@skillbridge/shared";
import { z } from "zod";
import {
  canonicalizeBcp47LanguageTag,
  isManagedAssetReference
} from "../course-validation.js";

const titleSchema = z
  .string()
  .trim()
  .min(COURSE_FIELD_LIMITS.titleMinLength)
  .max(COURSE_FIELD_LIMITS.titleMaxLength);

const descriptionSchema = z
  .string()
  .trim()
  .min(1)
  .max(COURSE_FIELD_LIMITS.descriptionMaxLength);

const learningObjectivesSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(COURSE_FIELD_LIMITS.learningObjectiveMaxLength)
  )
  .min(COURSE_FIELD_LIMITS.learningObjectivesMinCount)
  .max(COURSE_FIELD_LIMITS.learningObjectivesMaxCount);

const categorySchema = z.string().trim().min(1).max(
  COURSE_FIELD_LIMITS.categoryMaxLength
);

const levelSchema = z.string().trim().min(1).max(
  COURSE_FIELD_LIMITS.levelMaxLength
);

const languageSchema = z
  .string()
  .trim()
  .min(1)
  .max(COURSE_FIELD_LIMITS.languageMaxLength)
  .refine(
    (value) => canonicalizeBcp47LanguageTag(value) !== null,
    "Language must be a valid BCP 47 language tag."
  );

const thumbnailAssetRefSchema = z
  .string()
  .trim()
  .max(COURSE_FIELD_LIMITS.thumbnailAssetRefMaxLength)
  .refine(
    isManagedAssetReference,
    "Thumbnail must be a managed asset reference."
  );

const institutionIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Institution ID must be a valid ObjectId.");

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

const curriculumLessonSchema = z
  .object({
    id: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    title: z.string().trim().min(1).max(
      COURSE_CURRICULUM_LIMITS.lessonTitleMaxLength
    ),
    contentType: z.enum(["text", "video"]),
    content: z.string().trim().max(
      COURSE_CURRICULUM_LIMITS.lessonTextMaxLength
    ).optional(),
    videoUrl: z.string().url().max(2048).optional(),
    resources: z.array(
      z.object({
        title: z.string().trim().min(1).max(
          COURSE_CURRICULUM_LIMITS.resourceTitleMaxLength
        ),
        url: z.string().url().max(2048).refine(
          isHttpsUrl,
          "Course resources must use HTTPS URLs."
        )
      }).strict()
    ).max(COURSE_CURRICULUM_LIMITS.resourcesPerLesson).default([])
  })
  .strict()
  .superRefine((lesson, context) => {
    if (lesson.contentType === "text") {
      if (!lesson.content?.trim()) {
        context.addIssue({
          code: "custom",
          message: "Text lessons require lesson content.",
          path: ["content"]
        });
      }
      if (lesson.videoUrl !== undefined) {
        context.addIssue({
          code: "custom",
          message: "Text lessons cannot include a video URL.",
          path: ["videoUrl"]
        });
      }
    } else {
      if (
        lesson.content !== undefined ||
        !lesson.videoUrl ||
        !isHttpsUrl(lesson.videoUrl)
      ) {
        context.addIssue({
          code: "custom",
          message: "Video lessons require an HTTPS video URL.",
          path: ["videoUrl"]
        });
      }
    }
  });

const curriculumSchema = z.array(
  z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    title: z.string().trim().min(1).max(
      COURSE_CURRICULUM_LIMITS.lessonTitleMaxLength
    ),
    lessons: z.array(curriculumLessonSchema)
      .min(1)
      .max(COURSE_CURRICULUM_LIMITS.lessonsPerSection)
  }).strict()
).min(1).max(COURSE_CURRICULUM_LIMITS.sections);

export const courseCreateSchema: z.ZodType<CourseCreateRequest> = z
  .object({
    title: titleSchema,
    description: descriptionSchema,
    learningObjectives: learningObjectivesSchema,
    category: categorySchema,
    level: levelSchema,
    language: languageSchema,
    learningMode: z.enum(LEARNING_MODES),
    curriculum: curriculumSchema.optional(),
    thumbnailAssetRef: thumbnailAssetRefSchema.optional(),
    institutionId: institutionIdSchema.optional()
  })
  .strict();

export const courseUpdateSchema: z.ZodType<CourseUpdateRequest> = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    learningObjectives: learningObjectivesSchema.optional(),
    category: categorySchema.optional(),
    level: levelSchema.optional(),
    language: languageSchema.optional(),
    learningMode: z.enum(LEARNING_MODES).optional(),
    curriculum: curriculumSchema.optional(),
    thumbnailAssetRef: thumbnailAssetRefSchema.optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one editable course field is required."
  });

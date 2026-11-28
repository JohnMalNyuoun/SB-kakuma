import {
  COURSE_FEED_LIMITS,
  COURSE_FIELD_LIMITS,
  LEARNING_MODES
} from "@skillbridge/shared";
import { z } from "zod";

const pageNumberSchema = (maximum: number, fallback: number) =>
  z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .optional()
    .transform((value) => (value === undefined ? fallback : Number(value)))
    .pipe(z.number().int().min(1).max(maximum));

export const courseFeedQuerySchema = z
  .object({
    search: z
      .string()
      .trim()
      .min(1)
      .max(COURSE_FEED_LIMITS.searchMaxLength)
      .optional(),
    category: z
      .string()
      .trim()
      .min(1)
      .max(COURSE_FIELD_LIMITS.categoryMaxLength)
      .optional(),
    learningMode: z.enum(LEARNING_MODES).optional(),
    level: z
      .string()
      .trim()
      .min(1)
      .max(COURSE_FIELD_LIMITS.levelMaxLength)
      .optional(),
    page: pageNumberSchema(COURSE_FEED_LIMITS.pageMax, 1),
    pageSize: pageNumberSchema(
      COURSE_FEED_LIMITS.maxPageSize,
      COURSE_FEED_LIMITS.defaultPageSize
    )
  })
  .strict();

export const courseIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

import {
  ACCOUNT_ROLES,
  ACCOUNT_STATUSES,
  ADMIN_PAGE_LIMITS,
  APPLICATION_STATUSES,
  COURSE_STATUSES,
  INSTITUTION_SCOPED_PERMISSIONS,
  INSTITUTION_MEMBERSHIP_STATUSES,
  INSTITUTION_STATUSES,
  LEARNING_MODES
} from "@skillbridge/shared";
import { z } from "zod";

const pageNumberSchema = (fallback: number, maximum: number) =>
  z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .optional()
    .transform((value) => value === undefined ? fallback : Number(value))
    .pipe(z.number().int().min(1).max(maximum));

const searchSchema = z
  .string()
  .trim()
  .min(1)
  .max(ADMIN_PAGE_LIMITS.searchMaxLength)
  .optional();

const paginationFields = {
  page: pageNumberSchema(1, ADMIN_PAGE_LIMITS.maxPage),
  pageSize: pageNumberSchema(
    ADMIN_PAGE_LIMITS.defaultPageSize,
    ADMIN_PAGE_LIMITS.maxPageSize
  ),
  search: searchSchema
};

export const adminApplicationQuerySchema = z.object({
  ...paginationFields,
  kind: z.enum(["instructor", "institution"]).optional(),
  status: z.enum(APPLICATION_STATUSES).optional()
}).strict();

export const adminUserQuerySchema = z.object({
  ...paginationFields,
  role: z.enum(ACCOUNT_ROLES).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional()
}).strict();

export const adminCourseQuerySchema = z.object({
  ...paginationFields,
  status: z.enum(COURSE_STATUSES).optional(),
  learningMode: z.enum(LEARNING_MODES).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  level: z.string().trim().min(1).max(40).optional()
}).strict();

export const adminInstitutionQuerySchema = z.object({
  ...paginationFields,
  status: z.enum(INSTITUTION_STATUSES).optional()
}).strict();

export const adminInstitutionMembershipQuerySchema = z.object({
  ...paginationFields,
  status: z.enum(INSTITUTION_MEMBERSHIP_STATUSES).optional()
}).strict();

export const adminActivityQuerySchema = z.object({
  ...paginationFields,
  action: z.string().trim().min(3).max(100).optional(),
  targetType: z.enum([
    "account",
    "application",
    "course",
    "institution",
    "membership",
    "platform_settings"
  ]).optional()
}).strict();

export const adminStatusChangeSchema = z.object({
  status: z.enum(["active", "suspended"]),
  reason: z.string().trim().min(10).max(1000)
}).strict();

export const adminInstitutionStatusChangeSchema = z.object({
  status: z.enum(["approved", "suspended"]),
  reason: z.string().trim().min(10).max(1000)
}).strict();

export const adminCourseReviewSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish") }).strict(),
  z.object({
    action: z.literal("reject"),
    rejectionReason: z.string().trim().min(1).max(1000)
  }).strict(),
  z.object({
    action: z.literal("archive"),
    reason: z.string().trim().min(10).max(1000)
  }).strict()
]);

export const adminMembershipPermissionsSchema = z.object({
  permissions: z.array(z.enum(INSTITUTION_SCOPED_PERMISSIONS)).max(20),
  reason: z.string().trim().min(10).max(1000)
}).strict();

const settingNamesSchema = (maxItems: number, maxLength: number) =>
  z.array(z.string().trim().min(1).max(maxLength))
    .max(maxItems)
    .refine(
      (values) =>
        new Set(values.map((value) => value.toLocaleLowerCase())).size ===
        values.length,
      "Values must be unique."
    );

export const adminSettingsUpdateSchema = z.object({
  categories: settingNamesSchema(100, 80),
  learningLevels: settingNamesSchema(30, 40),
  reason: z.string().trim().min(10).max(1000)
}).strict();

export const adminObjectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

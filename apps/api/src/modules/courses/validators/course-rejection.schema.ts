import { COURSE_FIELD_LIMITS } from "@skillbridge/shared";
import { z } from "zod";

export const courseRejectionSchema = z
  .object({
    rejectionReason: z
      .string()
      .trim()
      .min(1)
      .max(COURSE_FIELD_LIMITS.rejectionReasonMaxLength)
  })
  .strict();

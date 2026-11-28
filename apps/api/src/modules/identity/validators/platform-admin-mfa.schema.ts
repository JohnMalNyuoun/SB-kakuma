import type { PlatformAdminMfaVerificationRequest } from "@skillbridge/shared";
import { z } from "zod";

export const platformAdminMfaVerificationSchema: z.ZodType<PlatformAdminMfaVerificationRequest> =
  z
    .object({
      challengeToken: z.string().min(1).max(4096),
      code: z.string().trim().min(1).max(64)
    })
    .strict();

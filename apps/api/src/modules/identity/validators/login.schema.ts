import type { LoginRequest } from "@skillbridge/shared";
import { z } from "zod";

export const loginSchema: z.ZodType<LoginRequest> = z
  .object({
    email: z.string().trim().email().max(320),
    password: z.string().min(1).max(128)
  })
  .strict();

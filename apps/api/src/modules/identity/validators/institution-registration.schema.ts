import type { InstitutionRegistrationRequest } from "@skillbridge/shared";
import { z } from "zod";

export const institutionRegistrationSchema: z.ZodType<InstitutionRegistrationRequest> =
  z.object({
    fullName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(320),
    password: z.string().min(12).max(128),
    legalName: z.string().trim().min(1).max(200),
    website: z.string().trim().url().max(2048),
    location: z.string().trim().min(1).max(300),
    registrationIdentifier: z.string().trim().min(1).max(120),
    institutionType: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().min(1).max(2000).optional(),
    contactPhone: z.string().trim().min(1).max(40).optional()
  }).strict();
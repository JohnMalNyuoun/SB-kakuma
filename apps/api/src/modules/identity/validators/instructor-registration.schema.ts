import type { InstructorRegistrationRequest } from "@skillbridge/shared";
import { z } from "zod";

export const instructorRegistrationSchema: z.ZodType<InstructorRegistrationRequest> =
  z.object({
    fullName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(320),
    password: z.string().min(12).max(128),
    professionalTitle: z.string().trim().min(2).max(200),
    biography: z.string().trim().min(10).max(2000),
    teachingExperience: z.string().trim().max(2000).optional(),
    teachingSubjects: z.array(
      z.string().trim().min(1).max(100)
    ).min(1).max(20)
  }).strict();

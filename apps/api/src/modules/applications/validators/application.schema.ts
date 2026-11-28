import { z } from "zod";

export const instructorApplicationSchema = z.object({
  professionalSummary: z.string().trim().min(1).max(2000),
  expertise: z
    .array(z.string().trim().min(1).max(100))
    .min(1)
    .max(20),
  qualifications: z.string().trim().min(1).max(2000),
  teachingExperience: z.string().trim().min(1).max(2000).optional()
}).strict();

export const institutionApplicationSchema = z.object({
  legalName: z.string().trim().min(1).max(200),
  website: z.string().trim().url().max(2048),
  location: z.string().trim().min(1).max(300),
  registrationIdentifier: z.string().trim().min(1).max(120),
  institutionType: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  contactPhone: z.string().trim().min(1).max(40).optional()
}).strict();

export const applicationDecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }).strict(),
  z.object({
    decision: z.literal("reject"),
    rejectionReason: z.string().trim().min(1).max(1000)
  }).strict()
]);

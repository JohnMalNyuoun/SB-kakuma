import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  ApplicationModel,
  applicationSchema
} from "../../../src/modules/applications/models/application.model.js";

const applicantAccountId = new Types.ObjectId();

describe("application model", () => {
  it("accepts bounded instructor and institution submissions", async () => {
    const instructor = new ApplicationModel({
      applicantAccountId,
      kind: "instructor",
      professionalSummary: "Experienced educator",
      expertise: ["Mathematics"],
      qualifications: "Teaching certificate"
    });
    const institution = new ApplicationModel({
      applicantAccountId: new Types.ObjectId(),
      kind: "institution",
      legalName: "Example College",
      website: "https://example.org",
      location: "Example City",
      registrationIdentifier: "REG-123"
    });

    await expect(instructor.validate()).resolves.toBeUndefined();
    await expect(institution.validate()).resolves.toBeUndefined();
  });

  it("requires a reviewer and reason for rejected decisions", async () => {
    const rejected = new ApplicationModel({
      applicantAccountId,
      kind: "instructor",
      professionalSummary: "Experienced educator",
      expertise: ["Mathematics"],
      qualifications: "Teaching certificate",
      status: "rejected",
      reviewedBy: new Types.ObjectId(),
      decidedAt: new Date(),
      rejectionReason: " "
    });

    await expect(rejected.validate()).rejects.toThrow();
  });

  it("enforces one pending application per applicant and kind", () => {
    const index = applicationSchema.indexes().find(([keys]) =>
      keys.applicantAccountId === 1 && keys.kind === 1
    );

    expect(index?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { status: "pending_review" }
    });
  });
});

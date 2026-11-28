import { describe, expect, it } from "vitest";
import { courseRejectionSchema } from "../../../src/modules/courses/validators/course-rejection.schema.js";

describe("course rejection validation", () => {
  it("trims and accepts a non-empty reason at the 1000-character limit", () => {
    const rejectionReason = ` ${"r".repeat(1000)} `;
    const result = courseRejectionSchema.safeParse({ rejectionReason });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.rejectionReason).toBe("r".repeat(1000));
    }
  });

  it("rejects missing, empty, whitespace-only, and overlong reasons", () => {
    for (const value of [undefined, "", "   ", "r".repeat(1001)]) {
      expect(
        courseRejectionSchema.safeParse({ rejectionReason: value }).success
      ).toBe(false);
    }
  });

  it("rejects unexpected fields", () => {
    expect(
      courseRejectionSchema.safeParse({
        rejectionReason: "Please revise the course.",
        status: "rejected"
      }).success
    ).toBe(false);
  });
});

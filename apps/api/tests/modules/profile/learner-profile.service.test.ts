import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import {
  getAccountProfile,
  updateLearnerProfile
} from "../../../src/modules/profile/services/learner-profile.service.js";
import { afterEach, describe, expect, it, vi } from "vitest";

const learnerId = "65a1b2c3d4e5f67890123456";
const pendingLearner = {
  _id: { toString: () => learnerId },
  email: "learner@example.org",
  displayName: "Unverified Learner",
  role: "learner" as const,
  status: "pending_verification" as const,
  emailVerifiedAt: null
};
const allowedProfileStatuses = ["active", "pending_verification"];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("learner profile access", () => {
  it("allows pending-verification learners to read their profile", async () => {
    const exec = vi.fn().mockResolvedValue(pendingLearner);
    const select = vi.fn().mockReturnValue({ exec });
    const findOne = vi.spyOn(AccountModel, "findOne")
      .mockReturnValue({ select } as never);

    const profile = await getAccountProfile(learnerId, "learner");

    expect(findOne).toHaveBeenCalledWith({
      _id: learnerId,
      role: "learner",
      status: { $in: allowedProfileStatuses }
    });
    expect(profile.emailVerified).toBe(false);
    expect(profile.status).toBe("pending_verification");
  });

  it("allows pending-verification learners to update their profile without verifying email", async () => {
    const exec = vi.fn().mockResolvedValue({
      ...pendingLearner,
      displayName: "Updated Learner"
    });
    const select = vi.fn().mockReturnValue({ exec });
    const findOneAndUpdate = vi.spyOn(AccountModel, "findOneAndUpdate")
      .mockReturnValue({ select } as never);

    const profile = await updateLearnerProfile(learnerId, "Updated Learner");

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: learnerId,
        role: "learner",
        status: { $in: allowedProfileStatuses }
      },
      { $set: { displayName: "Updated Learner" } },
      { new: true, runValidators: true }
    );
    expect(profile.fullName).toBe("Updated Learner");
    expect(profile.emailVerified).toBe(false);
    expect(profile.status).toBe("pending_verification");
  });
});

import type { CurrentUserAccount } from "@skillbridge/shared";
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { LearnerProfilePage } from "./LearnerProfilePage";

const pendingLearner: CurrentUserAccount = {
  id: "learner-1",
  email: "learner@example.test",
  fullName: "Alex Learner",
  role: "learner",
  status: "pending_verification",
  emailVerified: false
};

describe("learner profile", () => {
  it("does not display email-verification status for an unverified learner", () => {
    render(
      <MemoryRouter>
        <AuthContext.Provider
          value={{
            account: pendingLearner,
            accessToken: "test-token",
            status: "authenticated",
            mfaRecoveryCodes: null,
            login: vi.fn(),
            completePlatformAdminMfa: vi.fn(),
            updateDisplayName: vi.fn(),
            acknowledgeMfaRecoveryCodes: vi.fn(),
            logout: vi.fn()
          }}
        >
          <LearnerProfilePage />
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "My profile" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("learner@example.test");
    expect(screen.queryByText(/email verification|not verified/i)).not.toBeInTheDocument();
  });
});

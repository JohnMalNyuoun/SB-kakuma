import type { CurrentUserAccount } from "@skillbridge/shared";
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { ProtectedAdminRoute } from "./ProtectedAdminRoute";

function renderProtectedAdminRoute(
  account: CurrentUserAccount | null,
  status: "authenticated" | "unauthenticated" = "authenticated"
) {
  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <AuthContext.Provider
        value={{
          account,
          accessToken: account ? "access-token" : null,
          status,
          mfaRecoveryCodes: null,
          login: vi.fn().mockResolvedValue(account),
          completePlatformAdminMfa: vi.fn().mockResolvedValue({ account }),
          updateDisplayName: vi.fn(),
          acknowledgeMfaRecoveryCodes: vi.fn(),
          logout: vi.fn()
        }}
      >
        <Routes>
          <Route
            path="/admin"
            element={
              <ProtectedAdminRoute>
                <p>Protected admin content</p>
              </ProtectedAdminRoute>
            }
          />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

function account(
  role: CurrentUserAccount["role"],
  accountStatus: CurrentUserAccount["status"] = "active"
): CurrentUserAccount {
  return {
    id: "account-1",
    email: "person@example.org",
    fullName: "Test User",
    role,
    status: accountStatus,
    emailVerified: true
  };
}

describe("ProtectedAdminRoute", () => {
  it("allows an active Platform Admin", () => {
    renderProtectedAdminRoute(account("platform_admin"));

    expect(screen.getByText("Protected admin content")).toBeInTheDocument();
  });

  it.each(["learner", "instructor"] as const)(
    "denies a %s account",
    (role) => {
      renderProtectedAdminRoute(account(role));

      expect(
        screen.getByRole("heading", {
          name: "Platform administration unavailable"
        })
      ).toBeInTheDocument();
      expect(screen.queryByText("Protected admin content")).not.toBeInTheDocument();
    }
  );

  it("denies a suspended Platform Admin even if the client context is stale", () => {
    renderProtectedAdminRoute(account("platform_admin", "suspended"));

    expect(
      screen.getByRole("heading", {
        name: "Platform administration unavailable"
      })
    ).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors to login", () => {
    renderProtectedAdminRoute(null, "unauthenticated");

    expect(screen.getByText("Login page")).toBeInTheDocument();
  });
});

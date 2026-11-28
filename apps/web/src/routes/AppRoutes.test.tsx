import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { CurrentUserAccount } from "@skillbridge/shared";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { AuthProvider } from "../auth/AuthProvider";
import { AppRoutes } from "./AppRoutes";

function renderRoute(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );
}

function renderAuthenticatedRoute(path: string) {
  const account: CurrentUserAccount = {
    id: "learner-1",
    email: "learner@example.test",
    fullName: "Alex Learner",
    role: "learner",
    status: "active",
    emailVerified: true
  };

  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext.Provider
        value={{
          account,
          accessToken: "test-token",
          status: "authenticated",
          mfaRecoveryCodes: null,
          login: vi.fn().mockResolvedValue(account),
          completePlatformAdminMfa: vi.fn().mockResolvedValue({ account }),
          updateDisplayName: vi.fn(),
          acknowledgeMfaRecoveryCodes: vi.fn(),
          logout: vi.fn()
        }}
      >
        <AppRoutes />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

describe("AppRoutes", () => {
  it("renders the home page", () => {
    renderRoute("/");
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /knowledge should be within/i
      })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "SkillBridge" })).not.toHaveLength(0);
  });

  it("renders the not-found page for unknown paths", () => {
    renderRoute("/missing-page");
    expect(
      screen.getByRole("heading", { level: 1, name: "Page not found" })
    ).toBeInTheDocument();
  });

  it("redirects visitors away from course listings and details", async () => {
    renderRoute("/courses");

    expect(
      await screen.findByRole("heading", { name: "Welcome back" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Discover published courses" })
    ).not.toBeInTheDocument();
  });

  it("allows authenticated users to view the course catalogue", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 0,
                totalPages: 0,
                hasNextPage: false,
                hasPreviousPage: false
              }
            },
            meta: { requestId: "test-request" }
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    renderAuthenticatedRoute("/courses");

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Discover published courses"
      })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "No published courses found" })
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("redirects visitors from direct course detail links to login", async () => {
    renderRoute("/courses/course-1");

    expect(
      await screen.findByRole("heading", { name: "Welcome back" })
    ).toBeInTheDocument();
  });
});

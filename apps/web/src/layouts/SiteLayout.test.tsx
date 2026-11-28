import type { AccountRole, CurrentUserAccount } from "@skillbridge/shared";
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { LearnerDashboardPage } from "../pages/LearnerDashboardPage";
import { LearnerDashboardLayout } from "./LearnerDashboardLayout";
import { fetchMyEnrollments } from "../services/enrollmentApi";
import {
  fetchCertificates,
  fetchNotifications,
  fetchPhysicalClasses
} from "../services/learnerApi";
import { SiteLayout } from "./SiteLayout";

vi.mock("../services/enrollmentApi", () => ({
  fetchMyEnrollments: vi.fn()
}));
vi.mock("../services/learnerApi", () => ({
  fetchCertificates: vi.fn(),
  fetchNotifications: vi.fn(),
  fetchPhysicalClasses: vi.fn()
}));

const roles: AccountRole[] = [
  "learner",
  "instructor",
  "institution_admin",
  "platform_admin"
];

function renderLayout(role: AccountRole) {
  const account: CurrentUserAccount = {
    id: "account-1",
    email: "learner@example.test",
    fullName: "Alex Learner",
    role,
    status: "active",
    emailVerified: true
  };
  const authValue = {
    account,
    accessToken: "test-token",
    status: "authenticated" as const,
    mfaRecoveryCodes: null,
    login: vi.fn().mockResolvedValue(account),
    completePlatformAdminMfa: vi.fn().mockResolvedValue({ account }),
    updateDisplayName: vi.fn(),
    acknowledgeMfaRecoveryCodes: vi.fn(),
    logout: vi.fn()
  };

  render(
    <MemoryRouter>
      <AuthContext.Provider value={authValue}>
        <Routes>
          <Route element={<SiteLayout />}>
            <Route index element={<p>Workspace content</p>} />
          </Route>
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

function renderPublicLayout() {
  render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          account: null,
          accessToken: null,
          status: "unauthenticated",
          mfaRecoveryCodes: null,
          login: vi.fn(),
          completePlatformAdminMfa: vi.fn(),
          updateDisplayName: vi.fn(),
          acknowledgeMfaRecoveryCodes: vi.fn(),
          logout: vi.fn()
        }}
      >
        <Routes>
          <Route element={<SiteLayout />}>
            <Route index element={<p>Public content</p>} />
          </Route>
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

describe("course discovery navigation", () => {
  it("does not show the catalogue in public navigation", () => {
    renderPublicLayout();

    const primaryNavigation = screen.getByRole("navigation", {
      name: "Primary navigation"
    });
    expect(
      within(primaryNavigation).queryByRole("link", { name: "Browse courses" })
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Footer navigation" }))
        .queryByRole("link", { name: "Browse courses" })
    ).not.toBeInTheDocument();
  });

  it.each(roles)("makes the same catalogue available to %s accounts", (role) => {
    renderLayout(role);

    const primaryNavigation = screen.getByRole("navigation", {
      name: "Primary navigation"
    });
    expect(
      within(primaryNavigation).getByRole("link", { name: "Browse courses" })
    ).toHaveAttribute("href", "/courses");
  });
});

describe("learner dashboard course discovery", () => {
  it("shows authenticated learner details and a course discovery link without verification notices", () => {
    const account: CurrentUserAccount = {
      id: "learner-1",
      email: "learner@example.test",
      fullName: "Alex Learner",
      role: "learner",
      status: "pending_verification",
      emailVerified: false
    };
    vi.mocked(fetchMyEnrollments).mockResolvedValue([]);
    vi.mocked(fetchCertificates).mockResolvedValue([]);
    vi.mocked(fetchPhysicalClasses).mockResolvedValue([]);
    vi.mocked(fetchNotifications).mockResolvedValue({ items: [], unreadCount: 0 });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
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
          <Routes>
            <Route element={<LearnerDashboardLayout />} path="/dashboard">
              <Route index element={<LearnerDashboardPage />} />
            </Route>
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: "Welcome, Alex Learner" })
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("navigation", {
          name: "Learner workspace navigation"
        })
      ).getByRole("link", { name: "Discover courses" })
    ).toHaveAttribute("href", "/courses");
    expect(
      screen.queryByText(/email verification|resend verification/i)
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/pending verification/i)).not.toBeInTheDocument();
  });
});

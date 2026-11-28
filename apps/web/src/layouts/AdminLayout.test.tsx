import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { AdminLayout } from "./AdminLayout";

describe("AdminLayout", () => {
  it("shows all implemented destinations and administrator controls", () => {
    render(
      <AuthContext.Provider
        value={{
          account: {
            id: "admin-id",
            email: "admin@example.org",
            fullName: "Platform Admin",
            role: "platform_admin",
            status: "active",
            emailVerified: true
          },
          accessToken: "test-token",
          status: "authenticated",
          mfaRecoveryCodes: null,
          login: async () => {
            throw new Error("Not used by this test.");
          },
          completePlatformAdminMfa: async () => {
            throw new Error("Not used by this test.");
          },
          updateDisplayName: () => {},
          acknowledgeMfaRecoveryCodes: () => {},
          logout: () => {}
        }}
      >
        <MemoryRouter initialEntries={["/admin/applications"]}>
          <Routes>
            <Route path="/admin" element={<AdminLayout />}>
              <Route
                path="applications"
                element={<p>Application review page</p>}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(
      screen.getByRole("navigation", { name: "Platform administration" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("link", { name: "Applications" })).toHaveAttribute("href", "/admin/applications");
    expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute("href", "/admin/courses");
    expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("href", "/admin/users");
    expect(screen.getByRole("link", { name: "Institutions" })).toHaveAttribute("href", "/admin/institutions");
    expect(screen.getByRole("link", { name: "Activity and audit" })).toHaveAttribute("href", "/admin/activity");
    expect(screen.getByRole("link", { name: "Platform settings" })).toHaveAttribute("href", "/admin/settings");
    expect(screen.getByText("Application review page")).toBeInTheDocument();
    expect(screen.getByText("Platform Admin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });
});

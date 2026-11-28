import type { CourseEnrollmentRecord, CurrentUserAccount } from "@skillbridge/shared";
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { fetchMyEnrollments } from "../services/enrollmentApi";
import {
  fetchCertificates,
  fetchNotifications,
  fetchPhysicalClasses
} from "../services/learnerApi";
import { LearnerDashboardPage } from "./LearnerDashboardPage";

vi.mock("../services/enrollmentApi", () => ({
  fetchMyEnrollments: vi.fn()
}));
vi.mock("../services/learnerApi", () => ({
  fetchCertificates: vi.fn(),
  fetchNotifications: vi.fn(),
  fetchPhysicalClasses: vi.fn()
}));

const enrollment: CourseEnrollmentRecord = {
  id: "enrollment-1",
  course: {
    id: "course-1",
    title: "Foundations",
    description: "A course overview.",
    learningObjectives: ["Understand the foundations."],
    category: "Learning",
    level: "Beginner",
    language: "en",
    learningMode: "online",
    publishedAt: "2026-11-27T00:00:00.000Z",
    curriculum: []
  },
  completedLessonIds: [],
  completedLessons: 0,
  totalLessons: 0,
  completedObjectives: [],
  progressPercent: 0,
  status: "not_started",
  enrolledAt: "2026-11-27T00:00:00.000Z"
};

const account: CurrentUserAccount = {
  id: "learner-1",
  email: "learner@example.test",
  fullName: "Alex Learner",
  role: "learner",
  status: "active",
  emailVerified: true
};

function renderDashboard() {
  return render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          account,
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
        <LearnerDashboardPage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchMyEnrollments).mockResolvedValue([enrollment]);
  vi.mocked(fetchCertificates).mockResolvedValue([]);
  vi.mocked(fetchPhysicalClasses).mockResolvedValue([]);
  vi.mocked(fetchNotifications).mockResolvedValue({ items: [], unreadCount: 0 });
});

describe("learner dashboard", () => {
  it("uses persisted enrollment, class and notification data for the overview", async () => {
    renderDashboard();

    expect(await screen.findByRole("heading", { name: "Learning overview" }))
      .toBeInTheDocument();
    expect(screen.getByText("My courses").parentElement)
      .toHaveTextContent("1");
    expect(screen.getByText("Certificates earned").parentElement)
      .toHaveTextContent("0");
    expect(screen.getByRole("link", { name: "Discover courses" }))
      .toHaveAttribute("href", "/courses");
    expect(fetchMyEnrollments).toHaveBeenCalledWith(
      "test-token",
      expect.any(Function)
    );
    expect(fetchPhysicalClasses).toHaveBeenCalledOnce();
    expect(fetchCertificates).toHaveBeenCalledOnce();
    expect(fetchNotifications).toHaveBeenCalledOnce();
  });

  it("shows real in-progress courses with a continue-learning destination", async () => {
    vi.mocked(fetchMyEnrollments).mockResolvedValue([
      { ...enrollment, progressPercent: 40, status: "in_progress" }
    ]);
    renderDashboard();

    expect(await screen.findByRole("heading", { name: "Continue learning" }))
      .toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Foundations progress" }))
      .toHaveValue(40);
    expect(screen.getByRole("link", { name: "Continue learning" }))
      .toHaveAttribute("href", "/dashboard/courses/course-1");
  });

  it("allows retry when the persisted overview cannot be loaded", async () => {
    vi.mocked(fetchMyEnrollments)
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce([enrollment]);
    renderDashboard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your learning overview could not be loaded."
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Learning overview" }))
        .toBeInTheDocument();
    });
    expect(fetchMyEnrollments).toHaveBeenCalledTimes(2);
  });
});

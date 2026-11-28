import type { CourseEnrollmentRecord, CurrentUserAccount } from "@skillbridge/shared";
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { fetchMyEnrollments } from "../services/enrollmentApi";
import { completeLesson } from "../services/learnerApi";
import { LearnerClassroomPage } from "./LearnerClassroomPage";

vi.mock("../services/enrollmentApi", () => ({
  fetchMyEnrollments: vi.fn()
}));
vi.mock("../services/learnerApi", () => ({
  completeLesson: vi.fn()
}));

const initialEnrollment: CourseEnrollmentRecord = {
  id: "enrollment-1",
  course: {
    id: "course-1",
    title: "Foundations",
    description: "Course overview.",
    learningObjectives: ["Learn foundations"],
    category: "Learning",
    level: "Beginner",
    language: "en",
    learningMode: "online",
    publishedAt: "2026-11-27T00:00:00.000Z",
    curriculum: [{
      id: "section-1",
      title: "Module one",
      lessons: [{
        id: "lesson-1",
        title: "First lesson",
        contentType: "text",
        content: "Persisted lesson content.",
        resources: []
      }]
    }]
  },
  completedLessonIds: [],
  completedLessons: 0,
  totalLessons: 1,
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

function renderClassroom(enrollments: CourseEnrollmentRecord[]) {
  vi.mocked(fetchMyEnrollments).mockResolvedValue(enrollments);
  return render(
    <MemoryRouter initialEntries={["/dashboard/courses/course-1"]}>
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
        <Routes>
          <Route path="/dashboard/courses/:courseId" element={<LearnerClassroomPage />} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchMyEnrollments).mockResolvedValue([initialEnrollment]);
  vi.mocked(completeLesson).mockResolvedValue({
    enrollment: {
      ...initialEnrollment,
      completedLessonIds: ["lesson-1"],
      completedLessons: 1,
      progressPercent: 100,
      status: "completed",
      completedAt: "2026-11-27T00:01:00.000Z"
    }
  });
});

describe("learner classroom", () => {
  it("loads enrolled lesson content and persists completion through the API", async () => {
    renderClassroom([initialEnrollment]);

    expect(await screen.findByText("Persisted lesson content.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark lesson complete" }));

    await waitFor(() => {
      expect(completeLesson).toHaveBeenCalledWith(
        "enrollment-1",
        "lesson-1",
        "test-token",
        expect.any(Function)
      );
    });
    expect(await screen.findByText(/Course complete/)).toBeInTheDocument();
  });

  it("does not render classroom content when the learner has no enrollment", async () => {
    renderClassroom([]);

    expect(await screen.findByRole("heading", { name: "Course access unavailable" }))
      .toBeInTheDocument();
    expect(screen.queryByText("Persisted lesson content.")).not.toBeInTheDocument();
    expect(completeLesson).not.toHaveBeenCalled();
  });
});

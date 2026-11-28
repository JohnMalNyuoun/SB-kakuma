import type { ApiResponse, PaginatedResponse, PublicCourse } from "@skillbridge/shared";
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { CourseCataloguePage } from "./CourseCataloguePage";
import { CourseDetailsPage } from "./CourseDetailsPage";

const course: PublicCourse = {
  id: "65f1b2c3d4e5f67890123456",
  title: "Introductory Biology",
  description: "Learn the foundations of biology.",
  learningObjectives: ["Describe cell structures."],
  category: "science",
  level: "beginner",
  language: "en",
  learningMode: "online",
  publishedAt: "2026-01-02T03:04:05.000Z"
};

const learnerAccount = {
  id: "learner-1",
  email: "learner@example.test",
  fullName: "Alex Learner",
  role: "learner" as const,
  status: "active" as const,
  emailVerified: true
};

function page(
  items: PublicCourse[],
  pagination: PaginatedResponse<PublicCourse>["pagination"] = {
    page: 1,
    pageSize: 12,
    totalItems: items.length,
    totalPages: items.length === 0 ? 0 : 1,
    hasNextPage: false,
    hasPreviousPage: false
  }
): PaginatedResponse<PublicCourse> {
  return { items, pagination };
}

function response<T>(data: T, status = 200): Response {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      meta: { requestId: "test-request" }
    } satisfies ApiResponse<T>),
    {
      status,
      headers: { "Content-Type": "application/json" }
    }
  );
}

function renderCatalogue(path = "/courses") {
  return render(
    <AuthContext.Provider
      value={{
        account: learnerAccount,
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
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/courses" element={<CourseCataloguePage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

function renderDetails(path: string) {
  return render(
    <AuthContext.Provider
      value={{
        account: learnerAccount,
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
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/courses/:courseId" element={<CourseDetailsPage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("course catalogue", () => {
  it("announces loading while the authenticated catalogue request is pending", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    renderCatalogue();

    expect(screen.getByRole("status")).toHaveTextContent("Loading courses");
  });

  it("renders a useful empty state when the published feed has no results", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(page([]))));
    renderCatalogue();

    expect(
      await screen.findByRole("heading", { name: "No published courses found" })
    ).toBeInTheDocument();
  });

  it("sends the signed-in access token when loading the catalogue", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(page([])));
    vi.stubGlobal("fetch", fetchMock);
    renderCatalogue();

    await screen.findByRole("heading", { name: "No published courses found" });
    expect(
      new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Authorization")
    ).toBe("Bearer test-token");
  });

  it("shows a retryable error state when the course API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network error")));
    renderCatalogue();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Courses could not be loaded"
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("applies search and every supported filter through the API query", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(page([course])))
      .mockResolvedValueOnce(response(page([course])));
    vi.stubGlobal("fetch", fetchMock);
    renderCatalogue();

    await screen.findByRole("heading", { name: "Introductory Biology" });
    fireEvent.change(screen.getByLabelText("Search courses"), {
      target: { value: "cell biology" }
    });
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "science" }
    });
    fireEvent.change(screen.getByLabelText("Learning mode"), {
      target: { value: "online" }
    });
    fireEvent.change(screen.getByLabelText("Level"), {
      target: { value: "beginner" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const requestUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(requestUrl).toContain("search=cell+biology");
    expect(requestUrl).toContain("category=science");
    expect(requestUrl).toContain("learningMode=online");
    expect(requestUrl).toContain("level=beginner");
  });

  it("moves between pages while preserving the applied query", async () => {
    const secondCourse = { ...course, id: "65f1b2c3d4e5f67890123457" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response(
          page([course], {
            page: 1,
            pageSize: 12,
            totalItems: 13,
            totalPages: 2,
            hasNextPage: true,
            hasPreviousPage: false
          })
        )
      )
      .mockResolvedValueOnce(
        response(
          page([secondCourse], {
            page: 2,
            pageSize: 12,
            totalItems: 13,
            totalPages: 2,
            hasNextPage: false,
            hasPreviousPage: true
          })
        )
      );
    vi.stubGlobal("fetch", fetchMock);
    renderCatalogue("/courses?search=biology");

    await screen.findByRole("heading", { name: "Introductory Biology" });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("search=biology");
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("page=2");
  });

  it("shows actual published course details from the authenticated endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(course));
    vi.stubGlobal("fetch", fetchMock);
    renderDetails(`/courses/${course.id}`);

    expect(
      await screen.findByRole("heading", { name: "Introductory Biology" })
    ).toBeInTheDocument();
    expect(screen.getByText("Describe cell structures.")).toBeInTheDocument();
    expect(screen.getByText("science")).toBeInTheDocument();
    expect(
      new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Authorization")
    ).toBe("Bearer test-token");
  });

  it("does not present a missing or unpublished course as available", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            error: {
              code: "NOT_FOUND",
              message: "Course was not found."
            },
            meta: { requestId: "test-request" }
          }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    renderDetails(`/courses/${course.id}`);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This course is unavailable or not published."
    );
  });
});

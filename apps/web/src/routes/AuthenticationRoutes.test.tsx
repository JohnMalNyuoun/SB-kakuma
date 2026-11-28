import "@testing-library/jest-dom/vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type {
  AdminDashboardData,
  AccountProfileRecord,
  ApplicationStatusRecord,
  InstitutionWorkspaceRecord,
  CurrentUserAccount,
  InstructorOverview,
  CurrentUserResult
} from "@skillbridge/shared";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import { useAuth } from "../auth/useAuth";
import { AppRoutes } from "./AppRoutes";

const learner: CurrentUserAccount = {
  id: "learner-1",
  email: "learner@example.org",
  fullName: "Ada Learner",
  role: "learner",
  status: "active",
  emailVerified: true
};

const pendingLearner: CurrentUserAccount = {
  ...learner,
  status: "pending_verification",
  emailVerified: false
};

function successResponse<T>(data: T, status = 200): Response {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      meta: { requestId: "test-request" }
    }),
    {
      status,
      headers: { "Content-Type": "application/json" }
    }
  );
}

function errorResponse(
  code: string,
  message: string,
  status: number
): Response {
  return new Response(
    JSON.stringify({
      success: false,
      error: { code, message },
      meta: { requestId: "test-request" }
    }),
    {
      status,
      headers: { "Content-Type": "application/json" }
    }
  );
}

function emptyAdminDashboard(): AdminDashboardData {
  return {
    metrics: {
      totalLearners: 0,
      activeLearners: 0,
      suspendedLearners: 0,
      approvedInstructors: 0,
      activeInstructors: 0,
      suspendedInstructors: 0,
      pendingInstructorApplications: 0,
      approvedInstitutions: 0,
      pendingInstitutionApplications: 0,
      totalCourses: 0,
      publishedCourses: 0,
      pendingCourseReviews: 0,
      totalEnrollments: 0
    },
    recentRegistrations: [],
    recentApplications: [],
    recentAdministrativeActions: [],
    recentlyPublishedCourses: [],
    pendingApplications: [],
    pendingCourses: [],
    alerts: [],
    enrollmentTrackingAvailable: true,
    transactionSupportAvailable: true
  };
}

function defaultApiResponse(input: RequestInfo | URL): Response {
  const url = String(input);
  if (url.endsWith("/admin/dashboard")) {
    return successResponse(emptyAdminDashboard());
  }
  if (
    url.endsWith("/enrollments/me") ||
    url.endsWith("/certificates/me") ||
    url.endsWith("/institutions/me") ||
    url.endsWith("/applications/me") ||
    url.endsWith("/physical-classes/me")
  ) {
    return successResponse([]);
  }
  if (url.endsWith("/courses/mine")) {
    return successResponse([]);
  }
  if (url.endsWith("/instructor/overview")) {
    const emptyOverview: InstructorOverview = {
      totalCourses: 0,
      publishedCourses: 0,
      draftCourses: 0,
      totalEnrollments: 0,
      activeLearners: 0,
      completedEnrollments: 0,
      completionRate: 0,
      upcomingClasses: [],
      recentCourseActivity: [],
      courses: []
    };
    return successResponse(emptyOverview);
  }
  if (url.endsWith("/instructor/students") || url.endsWith("/instructor/attendance")) {
    return successResponse([]);
  }
  if (url.endsWith("/profile/me")) {
    const instructorProfile: AccountProfileRecord = {
      id: "instructor-1",
      email: "instructor@example.org",
      fullName: "Ada Instructor",
      role: "instructor",
      status: "active",
      emailVerified: true,
      professionalTitle: "Engineer",
      biography: "A practical instructor biography.",
      teachingExperience: "",
      teachingSubjects: ["Programming"]
    };
    return successResponse(instructorProfile);
  }
  if (url.endsWith("/notifications/me")) {
    return successResponse({ items: [], unreadCount: 0 });
  }
  return errorResponse("NOT_FOUND", "Test endpoint is not configured.", 404);
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>
  );
}

function AuthStateHarness() {
  const { account, login, logout, status } = useAuth();

  function startLogin() {
    void login({
      email: "learner@example.org",
      password: "A sufficiently long passphrase"
    }).catch(() => undefined);
  }

  return (
    <>
      <button onClick={startLogin} type="button">Start login</button>
      <button onClick={logout} type="button">Log out</button>
      <p data-testid="auth-status">{status}</p>
      <p data-testid="auth-account">{account?.email ?? "none"}</p>
    </>
  );
}

function renderAuthHarness() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <AuthStateHarness />
      </AuthProvider>
    </MemoryRouter>
  );
}

function fillRegistrationForm(password = "A sufficiently long passphrase") {
  fireEvent.change(screen.getByLabelText("Full name"), {
    target: { value: "Ada Learner" }
  });
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "learner@example.org" }
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: password }
  });
  fireEvent.change(screen.getByLabelText("Confirm password"), {
    target: { value: password }
  });
}

function fillLoginForm() {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "learner@example.org" }
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "A sufficiently long passphrase" }
  });
}

async function submitLogin() {
  fireEvent.submit(screen.getByRole("form", { name: "Log in" }));
}

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(defaultApiResponse(input))
    )
  );
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("learner authentication routes", () => {
  it("shows public navigation and toggles it on mobile", () => {
    renderAt("/");
    const navigation = screen.getByRole("navigation", {
      name: "Primary navigation"
    });

    expect(
      within(navigation).getByRole("link", { name: "Create account" })
    ).toHaveAttribute("href", "/register");
    const menuButton = screen.getByRole("button", {
      name: "Open navigation"
    });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(menuButton);
    expect(
      screen.getByRole("button", { name: "Close navigation" })
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("validates registration fields before making an API request", async () => {
    renderAt("/register");
    fillRegistrationForm();
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "a different password" }
    });

    fireEvent.submit(
      screen.getByRole("form", { name: "Create SkillBridge account" })
    );

    expect(
      await screen.findByRole("alert")
    ).toHaveTextContent("The passwords do not match.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("submits learner registration and explains the accepted response honestly", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse({ accepted: true }, 202)
    );
    renderAt("/register");
    fillRegistrationForm();

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "If a new account was accepted, sign in to use SkillBridge."
    );
    expect(
      screen.getByRole("link", { name: "Continue to sign in" })
    ).toHaveAttribute("href", "/login");

    const [url, options] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:3000/api/v1/auth/register");
    expect(options?.method).toBe("POST");
    expect(JSON.parse(String(options?.body))).toEqual({
      fullName: "Ada Learner",
      email: "learner@example.org",
      password: "A sufficiently long passphrase"
    });
    expect(String(options?.body)).not.toContain("role");
  });

  it("registers individual instructors directly and signs them into the instructor workspace", async () => {
    const registeredInstructor: CurrentUserAccount = {
      id: "instructor-1",
      email: "learner@example.org",
      fullName: "Ada Learner",
      role: "instructor",
      status: "active",
      emailVerified: false
    };
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/register/instructor")) {
        return successResponse({
          accepted: true
        }, 202);
      }
      if (url.endsWith("/auth/login")) {
        return successResponse({
          account: {
            id: registeredInstructor.id,
            email: registeredInstructor.email,
            fullName: registeredInstructor.fullName,
            role: "instructor",
            status: "active"
          },
          accessToken: "instructor-access-token",
          tokenType: "Bearer",
          expiresInSeconds: 900
        });
      }
      if (url.endsWith("/auth/me")) {
        return successResponse<CurrentUserResult>({
          account: registeredInstructor
        });
      }
      return defaultApiResponse(input);
    });
    renderAt("/register");
    fireEvent.change(screen.getByLabelText("I am joining as"), {
      target: { value: "instructor" }
    });
    fillRegistrationForm();
    fireEvent.change(screen.getByLabelText("Professional title or expertise"), {
      target: { value: "Software engineer" }
    });
    fireEvent.change(screen.getByLabelText("Teaching experience (optional)"), {
      target: { value: "Four years teaching" }
    });
    fireEvent.change(screen.getByLabelText("Teaching subjects or categories (comma separated)"), {
      target: { value: "Programming, Mathematics" }
    });
    fireEvent.change(screen.getByLabelText("Instructor biography"), {
      target: { value: "I teach practical computing to career changers." }
    });

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
    const [url, options] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:3000/api/v1/auth/register/instructor");
    expect(JSON.parse(String(options?.body))).toEqual({
      fullName: "Ada Learner",
      email: "learner@example.org",
      password: "A sufficiently long passphrase",
      professionalTitle: "Software engineer",
      biography: "I teach practical computing to career changers.",
      teachingExperience: "Four years teaching",
      teachingSubjects: ["Programming", "Mathematics"]
    });
    expect(sessionStorage.getItem("skillbridge.registration-application-draft")).toBeNull();
    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:3000/api/v1/auth/login",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("registers institutions directly with their institution details", async () => {
    const registeredInstitution: CurrentUserAccount = {
      id: "institution-1",
      email: "learner@example.org",
      fullName: "Ada Learner",
      role: "institution_admin",
      status: "active",
      emailVerified: false
    };
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/register/institution")) {
        return successResponse({ accepted: true }, 202);
      }
      if (url.endsWith("/auth/login")) {
        return successResponse({
          account: {
            id: registeredInstitution.id,
            email: registeredInstitution.email,
            fullName: registeredInstitution.fullName,
            role: registeredInstitution.role,
            status: registeredInstitution.status
          },
          accessToken: "institution-access-token",
          tokenType: "Bearer",
          expiresInSeconds: 900
        });
      }
      if (url.endsWith("/auth/me")) {
        return successResponse<CurrentUserResult>({
          account: registeredInstitution
        });
      }
      return defaultApiResponse(input);
    });
    renderAt("/register");
    fireEvent.change(screen.getByLabelText("I am joining as"), {
      target: { value: "institution" }
    });
    fireEvent.change(screen.getByLabelText("Institution name"), {
      target: { value: "North Learning Centre" }
    });
    fireEvent.change(screen.getByLabelText("Official contact name"), {
      target: { value: "Ada Learner" }
    });
    fireEvent.change(screen.getByLabelText("Official contact email"), {
      target: { value: "learner@example.org" }
    });
    fireEvent.change(screen.getByLabelText("Institution type"), {
      target: { value: "Community centre" }
    });
    fireEvent.change(screen.getByLabelText("Location"), {
      target: { value: "Nairobi" }
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "A local learning organization." }
    });
    fireEvent.change(screen.getByLabelText("Website"), {
      target: { value: "https://example.org" }
    });
    fireEvent.change(screen.getByLabelText("Registration identifier"), {
      target: { value: "REG-12345" }
    });
    fireEvent.change(screen.getByLabelText("Contact phone"), {
      target: { value: "+254700000000" }
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "A sufficiently long passphrase" }
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "A sufficiently long passphrase" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByRole("heading", { name: "Institution overview" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Institution", { selector: ".dashboard-role-badge" })
    ).toBeInTheDocument();
    const [url, options] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:3000/api/v1/auth/register/institution");
    expect(JSON.parse(String(options?.body))).toEqual({
      fullName: "Ada Learner",
      email: "learner@example.org",
      password: "A sufficiently long passphrase",
      legalName: "North Learning Centre",
      website: "https://example.org",
      location: "Nairobi",
      registrationIdentifier: "REG-12345",
      institutionType: "Community centre",
      description: "A local learning organization.",
      contactPhone: "+254700000000"
    });
    expect(JSON.parse(String(options?.body))).not.toHaveProperty("role");
    expect(
      sessionStorage.getItem("skillbridge.registration-application-draft")
    ).toBeNull();
  });

  it("explains an institution registration that was accepted but could not sign in", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/register/institution")) {
        return successResponse({ accepted: true }, 202);
      }
      if (url.endsWith("/auth/login")) {
        return errorResponse("UNAUTHORIZED", "Invalid email or password.", 401);
      }
      return defaultApiResponse(input);
    });
    renderAt("/register");
    fireEvent.change(screen.getByLabelText("I am joining as"), {
      target: { value: "institution" }
    });
    fireEvent.change(screen.getByLabelText("Institution name"), {
      target: { value: "North Learning Centre" }
    });
    fireEvent.change(screen.getByLabelText("Official contact name"), {
      target: { value: "Ada Learner" }
    });
    fireEvent.change(screen.getByLabelText("Official contact email"), {
      target: { value: "learner@example.org" }
    });
    fireEvent.change(screen.getByLabelText("Institution type"), {
      target: { value: "Community centre" }
    });
    fireEvent.change(screen.getByLabelText("Location"), {
      target: { value: "Nairobi" }
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "A local learning organization." }
    });
    fireEvent.change(screen.getByLabelText("Website"), {
      target: { value: "https://example.org" }
    });
    fireEvent.change(screen.getByLabelText("Registration identifier"), {
      target: { value: "REG-12345" }
    });
    fireEvent.change(screen.getByLabelText("Contact phone"), {
      target: { value: "+254700000000" }
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "A sufficiently long passphrase" }
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "A sufficiently long passphrase" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Registration was accepted, but sign-in failed. Check your email and password; if this email already has an account, use its existing password."
    );
    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:3000/api/v1/auth/login",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("converts an existing learner into an institution account and requires a fresh sign-in", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    sessionStorage.setItem("skillbridge.local.access-token", "existing-token");
    const institution: InstitutionWorkspaceRecord = {
      id: "institution-1",
      displayName: "North Learning Centre",
      status: "approved",
      permissions: ["institution.manage_members", "institution.manage_settings"]
    };
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return successResponse<CurrentUserResult>({ account: learner });
      }
      if (url.endsWith("/institutions/register")) {
        return successResponse(institution, 201);
      }
      return defaultApiResponse(input);
    });
    renderAt("/applications");

    fireEvent.change(await screen.findByLabelText("Application type"), {
      target: { value: "institution" }
    });
    fireEvent.change(screen.getByLabelText("Legal/display name"), {
      target: { value: institution.displayName }
    });
    fireEvent.change(screen.getByLabelText("Website"), {
      target: { value: "https://example.org" }
    });
    fireEvent.change(screen.getByLabelText("Location"), {
      target: { value: "Nairobi" }
    });
    fireEvent.change(screen.getByLabelText("Registration identifier"), {
      target: { value: "REG-12345" }
    });

    fireEvent.submit(screen.getByRole("form", { name: "Submit an application" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "http://localhost:3000/api/v1/institutions/register",
        expect.objectContaining({ method: "POST" })
      )
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Your institution workspace is ready. Sign in again to continue as an institution administrator."
    );
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBeNull();
  });

  it("explains local immediate sign-in without claiming a duplicate account was created", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse(
        { accepted: true, emailVerificationRequired: false },
        202
      )
    );
    renderAt("/register");
    fillRegistrationForm();

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent(
      "If a new account was accepted, sign in to use SkillBridge."
    );
    expect(
      screen.getByRole("link", { name: "Continue to sign in" })
    ).toHaveAttribute("href", "/login");
    expect(status).not.toHaveTextContent("Your account was created");
  });

  it("does not display email-verification links during account registration", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse({
        accepted: true,
        demoVerificationUrl:
          `${window.location.origin}/verify-email?token=local-token`
      })
    );
    renderAt("/register");
    fillRegistrationForm();

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "If a new account was accepted, sign in to use SkillBridge."
    );
    expect(
      screen.queryByRole("link", { name: "Verify your email" })
    ).not.toBeInTheDocument();
  });

  it("shows registration API validation errors", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      errorResponse(
        "VALIDATION_ERROR",
        "Registration request is invalid.",
        400
      )
    );
    renderAt("/register");
    fillRegistrationForm();

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Registration request is invalid."
    );
  });

  it("redirects legacy email-verification links to sign-in", async () => {
    renderAt("/verify-email?token=verification-token");

    expect(await screen.findByRole("heading", { name: "Welcome back" }))
      .toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("loads /auth/me after login and displays the authoritative account", async () => {
    let resolveCurrentUser: ((response: Response) => void) | undefined;
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "in-memory-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveCurrentUser = resolve;
          })
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("button", { name: "Signing in…" }))
      .toBeDisabled();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    resolveCurrentUser?.(
      successResponse<CurrentUserResult>({ account: learner })
    );

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    expect(screen.getByText("learner@example.org")).toBeInTheDocument();
    expect(screen.getAllByText("Learner")).toHaveLength(2);
    const navigation = screen.getByRole("navigation", {
      name: "Primary navigation"
    });
    expect(
      within(navigation).getByRole("link", { name: "Learner workspace" })
    ).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(
      screen.getByRole("button", { name: "Close navigation" })
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      within(navigation).getByRole("link", { name: "Applications" })
    ).toBeInTheDocument();
    expect(
      within(navigation).getByRole("button", { name: "Log out" })
    ).toBeInTheDocument();

    const [meUrl, meOptions] = vi.mocked(fetch).mock.calls[1] ?? [];
    expect(meUrl).toBe("http://localhost:3000/api/v1/auth/me");
    expect(new Headers(meOptions?.headers).get("Authorization")).toBe(
      "Bearer in-memory-test-token"
    );
    expect(new Headers(meOptions?.headers).get("Content-Type")).toBe(
      "application/json"
    );
  });

  it("allows a pending-verification learner into the basic dashboard", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "pending-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: pendingLearner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: pendingLearner })
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    const workspaceNavigation = screen.getByRole("navigation", {
      name: "Learner workspace navigation"
    });
    expect(
      within(workspaceNavigation).getByRole("link", { name: "Discover courses" })
    ).toHaveAttribute("href", "/courses");
    expect(
      screen.queryByText(/pending verification|email is not verified/i)
    ).not.toBeInTheDocument();
  });

  it("shows a local pending learner dashboard without email-verification notices", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "local-pending-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: pendingLearner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: pendingLearner })
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/email is not verified|email verification/i)
    ).not.toBeInTheDocument();
  });

  it("restores the learner session after a browser refresh", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "reload-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: learner })
      );
    const firstRender = renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    await screen.findByText("Your course activity will appear here after you enroll.");
    expect(fetch).toHaveBeenCalledTimes(6);
    expect(
      new Headers(vi.mocked(fetch).mock.calls[2]?.[1]?.headers).get(
        "Authorization"
      )
    ).toBe("Bearer reload-test-token");
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBe(
      "reload-test-token"
    );

    firstRender.unmount();
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse<CurrentUserResult>({ account: learner })
    );
    renderAt("/learner/dashboard");

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    await screen.findByText("Your course activity will appear here after you enroll.");
    expect(fetch).toHaveBeenCalledTimes(11);
    expect(
      new Headers(vi.mocked(fetch).mock.calls[6]?.[1]?.headers).get(
        "Authorization"
      )
    ).toBe("Bearer reload-test-token");
  });

  it("restores an authenticated learner visiting login to their dashboard", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    sessionStorage.setItem(
      "skillbridge.local.access-token",
      "restored-learner-token"
    );
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse<CurrentUserResult>({ account: learner })
    );

    renderAt("/login");

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    await screen.findByText("Your course activity will appear here after you enroll.");
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(
      "http://localhost:3000/api/v1/auth/me"
    );
  });

  it("restores local development sessions after refresh without email bypass", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "false");
    const firstRender = renderAt("/login");
    fillLoginForm();
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "development-session-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: learner })
      );

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBe(
      "development-session-token"
    );

    firstRender.unmount();
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse<CurrentUserResult>({ account: learner })
    );
    renderAt("/dashboard");

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    expect(
      vi.mocked(fetch).mock.calls.some(([url, options]) =>
        String(url).endsWith("/auth/me") &&
        new Headers(options?.headers).get("Authorization") ===
          "Bearer development-session-token"
      )
    ).toBe(true);
  });

  it("clears a persisted local session on logout", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "logout-local-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: learner })
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await screen.findByRole("heading", { name: "Welcome, Ada Learner" });
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBe(
      "logout-local-token"
    );

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("heading", { name: "Welcome back" }))
      .toBeInTheDocument();
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBeNull();
  });

  it("clears a persisted local session rejected by the API", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    sessionStorage.setItem(
      "skillbridge.local.access-token",
      "expired-local-token"
    );
    vi.mocked(fetch).mockResolvedValueOnce(
      errorResponse("UNAUTHORIZED", "Authentication is required.", 401)
    );

    renderAt("/learner/dashboard");

    expect(
      await screen.findByRole("heading", { name: "Welcome back" })
    ).toBeInTheDocument();
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBeNull();
  });

  it("does not allow a non-learner session to enter the learner dashboard", async () => {
    vi.stubEnv("VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS", "true");
    const instructor: CurrentUserAccount = {
      ...learner,
      role: "instructor"
    };
    sessionStorage.setItem(
      "skillbridge.local.access-token",
      "restored-instructor-token"
    );
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse<CurrentUserResult>({ account: instructor })
    );

    renderAt("/learner/dashboard");

    expect(
      await screen.findByRole("heading", { name: "Workspace unavailable" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Welcome, Ada Learner" })
    ).not.toBeInTheDocument();
  });

  it("allows an unverified pending learner to submit and view applications", async () => {
    const activeUnverifiedLearner: CurrentUserAccount = {
      ...learner,
      status: "pending_verification",
      emailVerified: false
    };
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "active-unverified-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: activeUnverifiedLearner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({
          account: activeUnverifiedLearner
        })
      );
    renderAt("/login");
    fillLoginForm();
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    await screen.findByRole("heading", { name: "Welcome, Ada Learner" });
    fireEvent.click(
      screen.getAllByRole("link", { name: "Applications" })[0]
    );

    expect(
      await screen.findByRole("button", { name: "Submit application" })
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/verify your email before submitting/i)
    ).not.toBeInTheDocument();
  });

  it("shows a generic unauthorized message for login failures", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      errorResponse("UNAUTHORIZED", "Invalid email or password.", 401)
    );
    renderAt("/login");
    fillLoginForm();

    await submitLogin();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password. Use the same email and password you entered when creating the account."
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/account exists|email was not found/i))
      .not.toBeInTheDocument();
  });

  it("supports showing and hiding the login password accessibly", () => {
    renderAt("/login");
    const passwordInput = screen.getByLabelText("Password");

    expect(passwordInput).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("does not create an authenticated session when login returns no token", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      successResponse({ account: learner })
    );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Authenticated access is currently unavailable."
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: /learner dashboard/i }))
      .not.toBeInTheDocument();
  });

  it("redirects anonymous dashboard requests to login", async () => {
    renderAt("/learner/dashboard");

    expect(
      await screen.findByRole("heading", { name: "Welcome back" })
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("clears the session and returns to login when the API rejects /auth/me", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "expired-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockResolvedValueOnce(
        errorResponse("UNAUTHORIZED", "Authentication is required.", 401)
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Authenticated access is currently unavailable."
    );
    expect(screen.queryByRole("heading", { name: /learner dashboard/i }))
      .not.toBeInTheDocument();
  });

  it("routes instructors to their protected teaching workspace", async () => {
    const instructor: CurrentUserAccount = {
      ...learner,
      role: "instructor"
    };
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "instructor-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: instructor
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: instructor })
      )
      .mockResolvedValueOnce(
        successResponse<ApplicationStatusRecord[]>([])
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("heading", { name: "Welcome, Ada Learner" }))
      .toBeInTheDocument();
    const navigation = screen.getByRole("navigation", {
      name: "Primary navigation"
    });
    expect(
      within(navigation).getByRole("link", { name: "Instructor workspace" })
    ).toBeInTheDocument();
    expect(
      within(navigation).getByLabelText("Signed-in account")
    ).toHaveTextContent("Instructor");
    expect(await screen.findByRole("heading", { name: "My Courses" }))
      .toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /learner dashboard/i }))
      .not.toBeInTheDocument();
  });

  it("routes approved institution administrators to their scoped workspace", async () => {
    const institutionAdmin: CurrentUserAccount = {
      ...learner,
      role: "institution_admin"
    };
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "institution-admin-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: institutionAdmin
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: institutionAdmin })
      )
      .mockResolvedValueOnce(successResponse<ApplicationStatusRecord[]>([]));
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("heading", { name: "Welcome, Ada Learner" }))
      .toBeInTheDocument();
    expect(
      within(
        screen.getByRole("navigation", { name: "Primary navigation" })
      ).getByRole("link", { name: "Institution workspace" })
    ).toBeInTheDocument();
    await screen.findByText(
      "No active approved institution membership is associated with this account."
    );
    expect(
      screen.getByRole("heading", { name: "Your institutions" })
    ).toBeInTheDocument();
  });

  it("routes authenticated platform administrators to the protected review page", async () => {
    const administrator: CurrentUserAccount = {
      ...learner,
      role: "platform_admin"
    };
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "admin-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: administrator
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: administrator })
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("heading", { name: "Overview" }))
      .toBeInTheDocument();
    expect(
      within(
        screen.getByRole("navigation", { name: "Platform administration" })
      ).getByRole("link", { name: "Overview" })
    ).toHaveAttribute("aria-current", "page");
    await waitFor(() =>
      expect(
        vi.mocked(fetch).mock.calls.some(
          ([url]) =>
            String(url) === "http://localhost:3000/api/v1/admin/dashboard"
        )
      ).toBe(true)
    );
    const dashboardRequest = vi.mocked(fetch).mock.calls.find(
      ([url]) => String(url) === "http://localhost:3000/api/v1/admin/dashboard"
    );
    expect(
      new Headers(dashboardRequest?.[1]?.headers).get("Authorization")
    ).toBe("Bearer admin-test-token");
  });

  it("completes Platform Admin MFA enrollment before granting dashboard access", async () => {
    const administrator: CurrentUserAccount = {
      ...learner,
      role: "platform_admin"
    };
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          mfaRequired: true,
          challengeToken: "scoped-mfa-challenge",
          setupRequired: true,
          authenticatorSecret: "ABCDEFGHIJKLMNOP"
        })
      )
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "admin-after-mfa",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: administrator,
          recoveryCodes: ["RECOVERY-CODE-1", "RECOVERY-CODE-2"]
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: administrator })
      );
    renderAt("/login");
    fillLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByText("ABCDEFGHIJKLMNOP")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Authenticator code"), {
      target: { value: "123456" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Verify and sign in" })
    );

    expect(
      await screen.findByRole("heading", { name: "Save your recovery codes" })
    ).toBeInTheDocument();
    expect(screen.getByText("RECOVERY-CODE-1")).toBeInTheDocument();
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBeNull();
    expect(vi.mocked(fetch).mock.calls[1]?.[0]).toBe(
      "http://localhost:3000/api/v1/auth/platform-admin/mfa/verify"
    );

    fireEvent.click(screen.getByRole("button", { name: "I saved these codes" }));
    expect(await screen.findByRole("heading", { name: "Overview" }))
      .toBeInTheDocument();
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBe(
      "admin-after-mfa"
    );
    expect(vi.mocked(fetch).mock.calls[1]?.[1]?.body).toContain(
      "scoped-mfa-challenge"
    );
  });

  it("logs out by clearing memory and requiring login again", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "logout-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: learner })
      );
    renderAt("/login");
    fillLoginForm();
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();
    await screen.findByText("Your course activity will appear here after you enroll.");
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(
      await screen.findByRole("heading", { name: "Welcome back" })
    ).toBeInTheDocument();
    expect(setItem).toHaveBeenCalledWith(
      "skillbridge.local.access-token",
      "logout-test-token"
    );
    expect(sessionStorage.getItem("skillbridge.local.access-token")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("does not restore authentication when logout precedes the login response", async () => {
    let resolveLogin: ((response: Response) => void) | undefined;
    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveLogin = resolve;
        })
    );
    renderAuthHarness();

    fireEvent.click(screen.getByRole("button", { name: "Start login" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    resolveLogin?.(
      successResponse({
        accessToken: "stale-login-token",
        tokenType: "Bearer",
        expiresInSeconds: 600,
        account: learner
      })
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth-status")).toHaveTextContent(
        "unauthenticated"
      );
      expect(screen.getByTestId("auth-account")).toHaveTextContent("none");
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not restore authentication when logout precedes the /auth/me response", async () => {
    let resolveCurrentUser: ((response: Response) => void) | undefined;
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "stale-me-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveCurrentUser = resolve;
          })
      );
    renderAuthHarness();

    fireEvent.click(screen.getByRole("button", { name: "Start login" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    resolveCurrentUser?.(
      successResponse<CurrentUserResult>({ account: learner })
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth-status")).toHaveTextContent(
        "unauthenticated"
      );
      expect(screen.getByTestId("auth-account")).toHaveTextContent("none");
    });
  });

  it("does not persist a token after login outside local development", async () => {
    vi.stubEnv("DEV", false);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const firstRender = renderAt("/login");
    fillLoginForm();
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        successResponse({
          accessToken: "reload-test-token",
          tokenType: "Bearer",
          expiresInSeconds: 600,
          account: learner
        })
      )
      .mockResolvedValueOnce(
        successResponse<CurrentUserResult>({ account: learner })
      );
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(
      await screen.findByRole("heading", { name: "Welcome, Ada Learner" })
    ).toBeInTheDocument();

    firstRender.unmount();
    renderAt("/learner/dashboard");

    expect(
      await screen.findByRole("heading", { name: "Welcome back" })
    ).toBeInTheDocument();
    expect(setItem).not.toHaveBeenCalled();
  });
});

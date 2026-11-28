import type {
  AdminActivityRecord,
  AdminApplicationListRecord,
  AdminCourseDetail,
  AdminCourseRecord,
  AdminDashboardData,
  AdminInstitutionDetail,
  AdminInstitutionRecord,
  AdminUserRecord,
  ApplicationStatusRecord,
  PaginatedResponse
} from "@skillbridge/shared";
import type { AppConfig } from "../../../src/config/env.js";
import { loadConfig } from "../../../src/config/env.js";
import { createApp } from "../../../src/app.js";
import type { AuthenticatedAccountRecord } from "../../../src/modules/identity/repositories/account.repository.js";
import type { AdminRouteServices } from "../../../src/modules/admin/routes/admin.routes.js";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const learnerId = "65a1b2c3d4e5f67890123456";
const instructorId = "65a1b2c3d4e5f67890123457";
const adminId = "65a1b2c3d4e5f67890123458";
const userId = "65a1b2c3d4e5f67890123459";
const testSigningSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

function page<T>(items: T[] = []): PaginatedResponse<T> {
  return {
    items,
    pagination: {
      page: 1,
      pageSize: 20,
      totalItems: items.length,
      totalPages: items.length ? 1 : 0,
      hasNextPage: false,
      hasPreviousPage: false
    }
  };
}

const dashboard: AdminDashboardData = {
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

const application: AdminApplicationListRecord = {
  id: userId,
  kind: "instructor",
  status: "pending_review",
  createdAt: "2026-11-27T00:00:00.000Z",
  applicant: { id: learnerId, fullName: "Learner", email: "learner@example.org" }
};

const course: AdminCourseRecord = {
  id: userId,
  title: "Test course",
  description: "Test course description.",
  learningObjectives: ["Learn the basics."],
  category: "General",
  level: "Beginner",
  language: "en",
  learningMode: "online",
  status: "submitted",
  owner: { id: instructorId, fullName: "Instructor", email: "instructor@example.org" },
  createdAt: "2026-11-27T00:00:00.000Z",
  updatedAt: "2026-11-27T00:00:00.000Z"
};
const courseDetail: AdminCourseDetail = { ...course, reviewHistory: [] };
const institution: AdminInstitutionRecord = {
  id: userId,
  displayName: "Test institution",
  status: "approved",
  createdAt: "2026-11-27T00:00:00.000Z",
  memberCount: 0
};
const institutionDetail: AdminInstitutionDetail = {
  ...institution,
  memberships: page([])
};
const user: AdminUserRecord = {
  id: userId,
  email: "user@example.org",
  fullName: "Test User",
  role: "learner",
  status: "active",
  emailVerified: true,
  createdAt: "2026-11-27T00:00:00.000Z"
};
const activity: AdminActivityRecord = {
  id: userId,
  action: "course.published",
  targetType: "course",
  targetId: userId,
  occurredAt: "2026-11-27T00:00:00.000Z"
};
const applicationStatus: ApplicationStatusRecord = {
  id: userId,
  kind: "instructor",
  status: "approved",
  createdAt: "2026-11-27T00:00:00.000Z"
};

function createServices(
  overrides: Partial<AdminRouteServices> = {}
): AdminRouteServices {
  return {
    dashboard: vi.fn(async () => dashboard),
    listApplications: vi.fn(async () => page([application])),
    getApplication: vi.fn(async () => ({ ...application, reviewHistory: [] })),
    decideApplication: vi.fn(async () => applicationStatus),
    listCourses: vi.fn(async () => page([course])),
    getCourse: vi.fn(async () => courseDetail),
    reviewCourse: vi.fn(async () => courseDetail),
    listUsers: vi.fn(async () => page([user])),
    getUser: vi.fn(async () => user),
    changeUserStatus: vi.fn(async () => user),
    listInstitutions: vi.fn(async () => page([institution])),
    getInstitution: vi.fn(async () => institutionDetail),
    changeInstitutionStatus: vi.fn(async () => {}),
    changeMembershipPermissions: vi.fn(async () => {}),
    listActivity: vi.fn(async () => page([activity])),
    getSettings: vi.fn(async () => ({
      categories: [],
      learningLevels: [],
      updatedAt: null
    })),
    updateSettings: vi.fn(async () => ({
      categories: [],
      learningLevels: [],
      updatedAt: "2026-11-27T00:00:00.000Z"
    })),
    ...overrides
  };
}

function persistedAccount(
  id: string,
  role: AuthenticatedAccountRecord["role"],
  status: AuthenticatedAccountRecord["status"] = "active",
  emailVerified = true
): AuthenticatedAccountRecord {
  return {
    id,
    email: `${role}@example.org`,
    displayName: role,
    role,
    status,
    authVersion: 4,
    emailVerifiedAt:
      status === "active" && emailVerified
        ? new Date("2025-01-01T00:00:00.000Z")
        : null,
    platformAdminMfaEnabled: role === "platform_admin"
  };
}

function createTestApp(
  services: AdminRouteServices,
  persistedRole: AuthenticatedAccountRecord["role"],
  persistedStatus: AuthenticatedAccountRecord["status"] = "active",
  transactionsReady = true,
  adminEmailVerified = true
) {
  const config: Pick<
    AppConfig,
    "NODE_ENV" | "CORS_ORIGIN" | "AUTHENTICATION_ENABLED"
  > = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173",
    AUTHENTICATION_ENABLED: "true",
    JWT_SIGNING_SECRET: testSigningSecret
  });
  return createApp({
    config,
    isDatabaseConnected: () => true,
    isAuthenticationMigrationReady: () => true,
    isTransactionSupportReady: () => transactionsReady,
    verifyAccessToken: async (token) => ({
      subject:
        token === "learner-token"
          ? learnerId
          : token === "instructor-token"
            ? instructorId
            : token === "spoofed-admin-token"
              ? learnerId
              : adminId,
      role:
        token === "learner-token"
          ? "learner"
          : token === "instructor-token"
            ? "instructor"
            : "platform_admin",
      authVersion: 4
    }),
    findAuthenticatedAccount: async (id) => {
      if (id === learnerId) {
        return persistedAccount(
          id,
          tokenRoleForPersisted(persistedRole, "learner"),
          persistedRole === "learner" ? persistedStatus : "active"
        );
      }
      if (id === instructorId) {
        return persistedAccount(
          id,
          tokenRoleForPersisted(persistedRole, "instructor"),
          persistedRole === "instructor" ? persistedStatus : "active"
        );
      }
      return id === adminId
        ? persistedAccount(
            id,
            tokenRoleForPersisted(persistedRole, "platform_admin"),
            persistedRole === "platform_admin" ? persistedStatus : "active",
            adminEmailVerified
          )
        : null;
    },
    adminServices: services
  });
}

function tokenRoleForPersisted(
  persistedRole: AuthenticatedAccountRecord["role"],
  tokenRole: AuthenticatedAccountRecord["role"]
): AuthenticatedAccountRecord["role"] {
  return persistedRole === tokenRole ? tokenRole : persistedRole;
}

describe("Platform Admin routes", () => {
  it("serves the live dashboard only to an active persisted Platform Admin", async () => {
    const dashboardService = vi.fn(async () => dashboard);
    const services = createServices({ dashboard: dashboardService });
    const app = createTestApp(services, "platform_admin");

    await request(app)
      .get("/api/v1/admin/dashboard")
      .set("Authorization", "Bearer admin-token")
      .expect(200);

    expect(dashboardService).toHaveBeenCalledWith(true);
  });

  it.each([
    ["learner", "learner-token"],
    ["instructor", "instructor-token"]
  ] as const)(
    "denies %s accounts before invoking the dashboard service",
    async (role, token) => {
      const dashboardService = vi.fn(async () => dashboard);
      const app = createTestApp(
        createServices({ dashboard: dashboardService }),
        role
      );

      await request(app)
        .get("/api/v1/admin/dashboard")
        .set("Authorization", `Bearer ${token}`)
        .expect(403);
      expect(dashboardService).not.toHaveBeenCalled();
    }
  );

  it("rejects a suspended administrator", async () => {
    const dashboardService = vi.fn(async () => dashboard);
    const app = createTestApp(
      createServices({ dashboard: dashboardService }),
      "platform_admin",
      "suspended"
    );

    await request(app)
      .get("/api/v1/admin/dashboard")
      .set("Authorization", "Bearer admin-token")
      .expect(401);
    expect(dashboardService).not.toHaveBeenCalled();
  });

  it("allows an unverified administrator outside local development", async () => {
    const dashboardService = vi.fn(async () => dashboard);
    const app = createTestApp(
      createServices({ dashboard: dashboardService }),
      "platform_admin",
      "active",
      true,
      false
    );

    await request(app)
      .get("/api/v1/admin/dashboard")
      .set("Authorization", "Bearer admin-token")
      .expect(200);

    expect(dashboardService).toHaveBeenCalledOnce();
  });

  it("does not trust an administrator role claimed by a token when the persisted account is a learner", async () => {
    const dashboardService = vi.fn(async () => dashboard);
    const app = createTestApp(
      createServices({ dashboard: dashboardService }),
      "learner"
    );

    await request(app)
      .get("/api/v1/admin/dashboard")
      .set("Authorization", "Bearer spoofed-admin-token")
      .expect(401);
    expect(dashboardService).not.toHaveBeenCalled();
  });

  it("disables transactional administrative mutations when support is not verified", async () => {
    const changeStatus = vi.fn(async () => user);
    const app = createTestApp(
      createServices({ changeUserStatus: changeStatus }),
      "platform_admin",
      "active",
      false
    );

    const response = await request(app)
      .patch(`/api/v1/admin/users/${userId}/status`)
      .set("Authorization", "Bearer admin-token")
      .send({ status: "suspended", reason: "Policy violation confirmed." })
      .expect(503);

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(changeStatus).not.toHaveBeenCalled();
  });
});

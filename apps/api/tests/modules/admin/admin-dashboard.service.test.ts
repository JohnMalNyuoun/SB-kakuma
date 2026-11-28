import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { ApplicationModel } from "../../../src/modules/applications/models/application.model.js";
import { CourseModel } from "../../../src/modules/courses/models/course.model.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import { AdminAuditEventModel } from "../../../src/modules/admin/models/admin-audit-event.model.js";
import { EnrollmentModel } from "../../../src/modules/enrollments/models/enrollment.model.js";
import { getAdminDashboard } from "../../../src/modules/admin/services/admin-query.service.js";

class QueryStub<T> {
  constructor(private readonly value: T) {}

  select(): this { return this; }
  sort(): this { return this; }
  skip(): this { return this; }
  limit(): this { return this; }
  maxTimeMS(): this { return this; }
  lean(): this { return this; }
  option(): this { return this; }
  exec(): Promise<T> { return Promise.resolve(this.value); }
}

function serializedFilter(filter: unknown): string {
  return JSON.stringify(filter) ?? "";
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("admin dashboard aggregate service", () => {
  it("returns counts from persisted account, application, institution, and course queries", async () => {
    const accountId = new Types.ObjectId();
    const accountRecord = {
      _id: accountId,
      email: "learner@example.org",
      displayName: "Ada Learner",
      role: "learner",
      status: "active",
      emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-11-27T00:00:00.000Z")
    };
    vi.spyOn(AccountModel, "find").mockReturnValue(
      new QueryStub([accountRecord]) as never
    );
    vi.spyOn(AccountModel, "countDocuments").mockImplementation((filter) => {
      const key = serializedFilter(filter);
      const counts: Record<string, number> = {
        '{"role":"learner"}': 120,
        '{"role":"learner","status":"active"}': 75,
        '{"role":"learner","status":"suspended"}': 5,
        '{"role":"instructor"}': 18,
        '{"role":"instructor","status":"active"}': 15,
        '{"role":"instructor","status":"suspended"}': 2,
        "{}": 120
      };
      return new QueryStub(counts[key] ?? 0) as never;
    });
    vi.spyOn(ApplicationModel, "countDocuments").mockImplementation((filter) => {
      const key = serializedFilter(filter);
      const counts: Record<string, number> = {
        '{"kind":"instructor","status":"pending_review"}': 3,
        '{"kind":"institution","status":"pending_review"}': 2
      };
      return new QueryStub(counts[key] ?? 0) as never;
    });
    vi.spyOn(ApplicationModel, "aggregate").mockReturnValue(
      new QueryStub([{ items: [], total: [] }]) as never
    );
    vi.spyOn(InstitutionModel, "countDocuments").mockReturnValue(
      new QueryStub(7) as never
    );
    vi.spyOn(CourseModel, "countDocuments").mockImplementation((filter) => {
      const key = serializedFilter(filter);
      const counts: Record<string, number> = {
        "{}": 31,
        '{"status":"published"}': 14,
        '{"status":{"$in":["submitted","under_review"]}}': 4
      };
      return new QueryStub(counts[key] ?? 0) as never;
    });
    vi.spyOn(CourseModel, "find").mockReturnValue(
      new QueryStub([]) as never
    );
    vi.spyOn(AdminAuditEventModel, "aggregate").mockReturnValue(
      new QueryStub([{ items: [], total: [] }]) as never
    );
    vi.spyOn(EnrollmentModel, "countDocuments").mockReturnValue(
      new QueryStub(240) as never
    );

    const dashboard = await getAdminDashboard(true);

    expect(dashboard.metrics).toEqual({
      totalLearners: 120,
      activeLearners: 75,
      suspendedLearners: 5,
      approvedInstructors: 18,
      activeInstructors: 15,
      suspendedInstructors: 2,
      pendingInstructorApplications: 3,
      approvedInstitutions: 7,
      pendingInstitutionApplications: 2,
      totalCourses: 31,
      publishedCourses: 14,
      pendingCourseReviews: 4,
      totalEnrollments: 240
    });
    expect(dashboard.recentRegistrations).toEqual([
      expect.objectContaining({
        id: accountId.toString(),
        email: "learner@example.org",
        fullName: "Ada Learner"
      })
    ]);
    expect(dashboard.enrollmentTrackingAvailable).toBe(true);
    expect(dashboard.transactionSupportAvailable).toBe(true);
    expect(dashboard.alerts).toEqual(
      []
    );
  });
});

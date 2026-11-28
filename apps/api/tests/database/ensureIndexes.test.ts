import { beforeEach, describe, expect, it, vi } from "vitest";

const indexMocks = vi.hoisted(() => ({
  account: vi.fn<() => Promise<void>>(),
  course: vi.fn<() => Promise<void>>(),
  courseReviewEvent: vi.fn<() => Promise<void>>(),
  institution: vi.fn<() => Promise<void>>(),
  membership: vi.fn<() => Promise<void>>(),
  application: vi.fn<() => Promise<void>>(),
  provisioningEvent: vi.fn<() => Promise<void>>(),
  adminAuditEvent: vi.fn<() => Promise<void>>(),
  platformSettings: vi.fn<() => Promise<void>>(),
  enrollment: vi.fn<() => Promise<void>>(),
  certificate: vi.fn<() => Promise<void>>(),
  notification: vi.fn<() => Promise<void>>(),
  courseAnnouncement: vi.fn<() => Promise<void>>(),
  physicalClass: vi.fn<() => Promise<void>>(),
  attendance: vi.fn<() => Promise<void>>()
}));

vi.mock("../../src/modules/identity/models/account.model.js", () => ({
  AccountModel: { createIndexes: indexMocks.account }
}));

vi.mock("../../src/modules/courses/models/course.model.js", () => ({
  CourseModel: { createIndexes: indexMocks.course }
}));

vi.mock(
  "../../src/modules/courses/models/course-review-event.model.js",
  () => ({
    CourseReviewEventModel: {
      createIndexes: indexMocks.courseReviewEvent
    }
  })
);

vi.mock("../../src/modules/applications/models/application.model.js", () => ({
  ApplicationModel: { createIndexes: indexMocks.application }
}));

vi.mock(
  "../../src/modules/identity/models/platform-admin-provisioning-event.model.js",
  () => ({
    PlatformAdminProvisioningEventModel: {
      createIndexes: indexMocks.provisioningEvent
    }
  })
);

vi.mock("../../src/modules/admin/models/admin-audit-event.model.js", () => ({
  AdminAuditEventModel: { createIndexes: indexMocks.adminAuditEvent }
}));

vi.mock("../../src/modules/admin/models/platform-settings.model.js", () => ({
  PlatformSettingsModel: { createIndexes: indexMocks.platformSettings }
}));

vi.mock("../../src/modules/institutions/models/institution.model.js", () => ({
  InstitutionModel: { createIndexes: indexMocks.institution }
}));

vi.mock(
  "../../src/modules/membership/models/institution-membership.model.js",
  () => ({
    InstitutionMembershipModel: { createIndexes: indexMocks.membership }
  })
);
vi.mock("../../src/modules/enrollments/models/enrollment.model.js", () => ({
  EnrollmentModel: { createIndexes: indexMocks.enrollment }
}));
vi.mock("../../src/modules/certificates/models/certificate.model.js", () => ({
  CertificateModel: { createIndexes: indexMocks.certificate }
}));
vi.mock(
  "../../src/modules/notifications/models/student-notification.model.js",
  () => ({
    StudentNotificationModel: { createIndexes: indexMocks.notification }
  })
);
vi.mock(
  "../../src/modules/notifications/models/course-announcement.model.js",
  () => ({
    CourseAnnouncementModel: { createIndexes: indexMocks.courseAnnouncement }
  })
);
vi.mock(
  "../../src/modules/physical-classes/models/physical-class.model.js",
  () => ({
    PhysicalClassModel: { createIndexes: indexMocks.physicalClass }
  })
);
vi.mock(
  "../../src/modules/physical-classes/models/attendance-record.model.js",
  () => ({
    AttendanceRecordModel: { createIndexes: indexMocks.attendance }
  })
);

import { ensureDatabaseIndexes } from "../../src/database/ensureIndexes.js";

describe("ensureDatabaseIndexes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    indexMocks.account.mockResolvedValue(undefined);
    indexMocks.course.mockResolvedValue(undefined);
    indexMocks.courseReviewEvent.mockResolvedValue(undefined);
    indexMocks.institution.mockResolvedValue(undefined);
    indexMocks.membership.mockResolvedValue(undefined);
    indexMocks.application.mockResolvedValue(undefined);
    indexMocks.provisioningEvent.mockResolvedValue(undefined);
    indexMocks.adminAuditEvent.mockResolvedValue(undefined);
    indexMocks.platformSettings.mockResolvedValue(undefined);
    indexMocks.enrollment.mockResolvedValue(undefined);
    indexMocks.certificate.mockResolvedValue(undefined);
    indexMocks.notification.mockResolvedValue(undefined);
    indexMocks.courseAnnouncement.mockResolvedValue(undefined);
    indexMocks.physicalClass.mockResolvedValue(undefined);
    indexMocks.attendance.mockResolvedValue(undefined);
  });

  it("creates indexes for every registered model", async () => {
    await ensureDatabaseIndexes();

    expect(indexMocks.account).toHaveBeenCalledOnce();
    expect(indexMocks.course).toHaveBeenCalledOnce();
    expect(indexMocks.courseReviewEvent).toHaveBeenCalledOnce();
    expect(indexMocks.institution).toHaveBeenCalledOnce();
    expect(indexMocks.membership).toHaveBeenCalledOnce();
    expect(indexMocks.application).toHaveBeenCalledOnce();
    expect(indexMocks.provisioningEvent).toHaveBeenCalledOnce();
    expect(indexMocks.adminAuditEvent).toHaveBeenCalledOnce();
    expect(indexMocks.platformSettings).toHaveBeenCalledOnce();
    expect(indexMocks.enrollment).toHaveBeenCalledOnce();
    expect(indexMocks.certificate).toHaveBeenCalledOnce();
    expect(indexMocks.notification).toHaveBeenCalledOnce();
    expect(indexMocks.courseAnnouncement).toHaveBeenCalledOnce();
    expect(indexMocks.physicalClass).toHaveBeenCalledOnce();
    expect(indexMocks.attendance).toHaveBeenCalledOnce();
  });

  it("propagates index creation failures", async () => {
    const indexError = new Error("Unique index could not be created.");
    indexMocks.account.mockRejectedValueOnce(indexError);

    await expect(ensureDatabaseIndexes()).rejects.toBe(indexError);
  });
});

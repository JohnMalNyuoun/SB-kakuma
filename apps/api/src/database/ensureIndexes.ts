import { AccountModel } from "../modules/identity/models/account.model.js";
import { CourseModel } from "../modules/courses/models/course.model.js";
import { CourseReviewEventModel } from "../modules/courses/models/course-review-event.model.js";
import { InstitutionModel } from "../modules/institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../modules/membership/models/institution-membership.model.js";
import { ApplicationModel } from "../modules/applications/models/application.model.js";
import { PlatformAdminProvisioningEventModel } from "../modules/identity/models/platform-admin-provisioning-event.model.js";
import { AdminAuditEventModel } from "../modules/admin/models/admin-audit-event.model.js";
import { PlatformSettingsModel } from "../modules/admin/models/platform-settings.model.js";
import { EnrollmentModel } from "../modules/enrollments/models/enrollment.model.js";
import { CertificateModel } from "../modules/certificates/models/certificate.model.js";
import { StudentNotificationModel } from "../modules/notifications/models/student-notification.model.js";
import { CourseAnnouncementModel } from "../modules/notifications/models/course-announcement.model.js";
import { PhysicalClassModel } from "../modules/physical-classes/models/physical-class.model.js";
import { AttendanceRecordModel } from "../modules/physical-classes/models/attendance-record.model.js";

export async function ensureDatabaseIndexes(): Promise<void> {
  await Promise.all([
    AccountModel.createIndexes(),
    CourseModel.createIndexes(),
    CourseReviewEventModel.createIndexes(),
    InstitutionModel.createIndexes(),
    InstitutionMembershipModel.createIndexes(),
    ApplicationModel.createIndexes(),
    PlatformAdminProvisioningEventModel.createIndexes(),
    AdminAuditEventModel.createIndexes(),
    PlatformSettingsModel.createIndexes(),
    EnrollmentModel.createIndexes(),
    CertificateModel.createIndexes(),
    StudentNotificationModel.createIndexes(),
    CourseAnnouncementModel.createIndexes(),
    PhysicalClassModel.createIndexes(),
    AttendanceRecordModel.createIndexes()
  ]);
}

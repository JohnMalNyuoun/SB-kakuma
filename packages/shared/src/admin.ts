import type {
  AccountRole,
  AccountStatus,
  AdminApplicationRecord,
  ApplicationKind,
  ApplicationStatus,
  InstitutionMembershipStatus,
  InstitutionScopedPermission,
  InstitutionStatus
} from "./identity.js";
import type { CourseStatus, LearningMode } from "./course.js";
import type { PaginatedResponse } from "./contracts.js";

export const ADMIN_PAGE_LIMITS = {
  searchMaxLength: 80,
  maxPage: 1000,
  defaultPageSize: 20,
  maxPageSize: 100
} as const;

export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string;
  role: AccountRole;
  status: AccountStatus;
  emailVerified: boolean;
  createdAt: string;
}

export interface AdminApplicationListRecord extends AdminApplicationRecord {
  reviewer?: {
    id: string;
    fullName: string;
  };
}

export interface AdminApplicationDetail extends AdminApplicationListRecord {
  reviewHistory: AdminActivityRecord[];
}

export interface AdminCourseRecord {
  id: string;
  title: string;
  description: string;
  learningObjectives: string[];
  category: string;
  level: string;
  language: string;
  learningMode: LearningMode;
  status: CourseStatus;
  owner: {
    id: string;
    fullName: string;
    email: string;
  };
  institution?: {
    id: string;
    displayName: string;
    status: InstitutionStatus;
  };
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  publishedAt?: string;
  rejectionReason?: string;
}

export interface AdminCourseReviewEventRecord {
  id: string;
  actor: {
    id: string;
    fullName: string;
  };
  eventType: string;
  previousStatus: CourseStatus;
  newStatus: CourseStatus;
  occurredAt: string;
  rejectionReason?: string;
}

export interface AdminCourseDetail extends AdminCourseRecord {
  reviewHistory: AdminCourseReviewEventRecord[];
}

export interface AdminInstitutionRecord {
  id: string;
  displayName: string;
  status: InstitutionStatus;
  createdAt: string;
  memberCount: number;
}

export interface AdminInstitutionMembershipRecord {
  id: string;
  account: {
    id: string;
    fullName: string;
    email: string;
    role: AccountRole;
    status: AccountStatus;
  };
  status: InstitutionMembershipStatus;
  permissions: InstitutionScopedPermission[];
}

export interface AdminInstitutionDetail extends AdminInstitutionRecord {
  memberships: PaginatedResponse<AdminInstitutionMembershipRecord>;
}

export interface AdminInstitutionMembershipQuery {
  status?: InstitutionMembershipStatus | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}

export interface AdminActivityRecord {
  id: string;
  actor?: {
    id: string;
    fullName: string;
  };
  actorLabel?: string;
  action: string;
  targetType: string;
  targetId: string;
  occurredAt: string;
  reason?: string;
}

export interface AdminDashboardMetrics {
  totalLearners: number;
  activeLearners: number;
  suspendedLearners: number;
  approvedInstructors: number;
  activeInstructors: number;
  suspendedInstructors: number;
  pendingInstructorApplications: number;
  approvedInstitutions: number;
  pendingInstitutionApplications: number;
  totalCourses: number;
  publishedCourses: number;
  pendingCourseReviews: number;
  totalEnrollments: number;
}

export interface AdminAlert {
  code: string;
  severity: "information" | "warning";
  message: string;
}

export interface AdminDashboardData {
  metrics: AdminDashboardMetrics;
  recentRegistrations: AdminUserRecord[];
  recentApplications: AdminApplicationListRecord[];
  recentAdministrativeActions: AdminActivityRecord[];
  recentlyPublishedCourses: AdminCourseRecord[];
  pendingApplications: AdminApplicationListRecord[];
  pendingCourses: AdminCourseRecord[];
  alerts: AdminAlert[];
  enrollmentTrackingAvailable: boolean;
  transactionSupportAvailable: boolean;
}

export interface AdminApplicationQuery {
  kind?: ApplicationKind | undefined;
  status?: ApplicationStatus | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}

export interface AdminUserQuery {
  role?: AccountRole | undefined;
  status?: AccountStatus | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}

export interface AdminCourseQuery {
  status?: CourseStatus | undefined;
  learningMode?: LearningMode | undefined;
  category?: string | undefined;
  level?: string | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}

export interface AdminInstitutionQuery {
  status?: InstitutionStatus | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}

export interface AdminActivityQuery {
  action?: string | undefined;
  targetType?: string | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}

export interface AdminStatusChangeRequest {
  status: "active" | "suspended";
  reason: string;
}

export interface AdminInstitutionStatusChangeRequest {
  status: "approved" | "suspended";
  reason: string;
}

export type AdminCourseReviewRequest =
  | { action: "publish" }
  | { action: "reject"; rejectionReason: string }
  | { action: "archive"; reason: string };

export interface AdminMembershipPermissionsRequest {
  permissions: InstitutionScopedPermission[];
  reason: string;
}

export interface AdminSettingsRecord {
  categories: string[];
  learningLevels: string[];
  updatedAt: string | null;
}

export interface AdminSettingsUpdateRequest {
  categories: string[];
  learningLevels: string[];
  reason: string;
}

export type AdminApplicationPage = PaginatedResponse<AdminApplicationListRecord>;

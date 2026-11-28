export const ACCOUNT_ROLES = [
  "learner",
  "instructor",
  "institution_admin",
  "platform_admin"
] as const;

export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export const ACCOUNT_STATUSES = [
  "pending_verification",
  "active",
  "suspended",
  "disabled",
  "closed"
] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const APPLICATION_STATUSES = [
  "pending_review",
  "approved",
  "rejected"
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const INSTITUTION_STATUSES = [
  "pending_review",
  "approved",
  "rejected",
  "suspended"
] as const;

export type InstitutionStatus = (typeof INSTITUTION_STATUSES)[number];

export const INSTITUTION_MEMBERSHIP_STATUSES = [
  "invited",
  "active",
  "suspended",
  "revoked"
] as const;

export type InstitutionMembershipStatus =
  (typeof INSTITUTION_MEMBERSHIP_STATUSES)[number];

export const INSTITUTION_SCOPED_PERMISSIONS = [
  "institution.manage_members",
  "institution.manage_settings",
  "course.create",
  "course.edit",
  "course.submit",
  "course.publish",
  "course.teach",
  "assessment.grade",
  "attendance.record",
  "certificate.issue"
] as const;

export type InstitutionScopedPermission =
  (typeof INSTITUTION_SCOPED_PERMISSIONS)[number];

export interface LearnerRegistrationRequest {
  fullName: string;
  email: string;
  password: string;
}

export interface InstructorRegistrationRequest extends LearnerRegistrationRequest {
  professionalTitle: string;
  biography: string;
  teachingExperience?: string | undefined;
  teachingSubjects: string[];
}

export interface LearnerRegistrationAccepted {
  accepted: true;
}

export interface EmailVerificationRequest {
  token: string;
}

export interface EmailVerificationResult {
  verified: true;
}

export interface EmailVerificationResendResult {
  accepted: true;
  demoVerificationUrl?: string;
}

export interface InstructorApplicationRequest {
  professionalSummary: string;
  expertise: string[];
  qualifications: string;
  teachingExperience?: string | undefined;
}

export interface InstitutionApplicationRequest {
  legalName: string;
  website: string;
  location: string;
  registrationIdentifier: string;
  institutionType?: string | undefined;
  description?: string | undefined;
  contactPhone?: string | undefined;
}

export interface InstitutionRegistrationRequest
  extends LearnerRegistrationRequest, InstitutionApplicationRequest {}

export type ApplicationKind = "instructor" | "institution";

export interface ApplicationStatusRecord {
  id: string;
  kind: ApplicationKind;
  status: ApplicationStatus;
  professionalSummary?: string;
  expertise?: string[];
  qualifications?: string;
  teachingExperience?: string;
  legalName?: string;
  website?: string;
  location?: string;
  registrationIdentifier?: string;
  institutionType?: string;
  description?: string;
  contactPhone?: string;
  rejectionReason?: string;
  createdAt: string;
  decidedAt?: string;
}

export interface AdminApplicationRecord extends ApplicationStatusRecord {
  applicant: {
    id: string;
    email: string;
    fullName: string;
  };
}

export interface ApplicationDecisionRequest {
  decision: "approve" | "reject";
  rejectionReason?: string;
}

export interface ApplicationDecisionResult {
  application: ApplicationStatusRecord;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginAccount {
  id: string;
  email: string;
  fullName: string;
  role: AccountRole;
  status: AccountStatus;
}

export interface CurrentUserAccount extends LoginAccount {
  emailVerified: boolean;
}

export interface AccountProfileRecord extends CurrentUserAccount {
  professionalTitle?: string;
  biography?: string;
  teachingExperience?: string;
  teachingSubjects?: string[];
}

export interface InstructorProfileUpdate {
  fullName: string;
  professionalTitle: string;
  biography: string;
  teachingExperience?: string | undefined;
  teachingSubjects: string[];
}

export interface LoginResult {
  account: LoginAccount;
}

export interface CurrentUserResult {
  account: CurrentUserAccount;
}

export interface LoginResultWithToken extends LoginResult {
  accessToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
}

export interface PlatformAdminMfaLoginChallenge {
  mfaRequired: true;
  challengeToken: string;
  setupRequired: boolean;
  authenticatorSecret?: string;
  authenticatorUri?: string;
}

export interface PlatformAdminMfaVerificationRequest {
  challengeToken: string;
  code: string;
}

export interface PlatformAdminMfaVerificationResult
  extends LoginResultWithToken {
  recoveryCodes?: string[];
}

export type LoginResponse =
  | LoginResult
  | LoginResultWithToken
  | PlatformAdminMfaLoginChallenge;

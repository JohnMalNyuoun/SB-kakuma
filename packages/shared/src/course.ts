export const LEARNING_MODES = ["online", "physical", "hybrid"] as const;

export type LearningMode = (typeof LEARNING_MODES)[number];

export const COURSE_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "published",
  "rejected",
  "archived"
] as const;

export type CourseStatus = (typeof COURSE_STATUSES)[number];

export const COURSE_FIELD_LIMITS = {
  titleMinLength: 3,
  titleMaxLength: 160,
  descriptionMaxLength: 5000,
  learningObjectivesMinCount: 1,
  learningObjectivesMaxCount: 20,
  learningObjectiveMaxLength: 250,
  categoryMaxLength: 80,
  levelMaxLength: 40,
  languageMaxLength: 255,
  thumbnailAssetRefMaxLength: 128,
  rejectionReasonMaxLength: 1000
} as const;

export const COURSE_FEED_LIMITS = {
  searchMaxLength: 80,
  pageMax: 1000,
  defaultPageSize: 12,
  maxPageSize: 50
} as const;

export const COURSE_CURRICULUM_LIMITS = {
  sections: 30,
  lessonsPerSection: 50,
  lessonTitleMaxLength: 160,
  lessonTextMaxLength: 20000,
  resourcesPerLesson: 10,
  resourceTitleMaxLength: 160
} as const;

export type LessonContentType = "text" | "video";

export interface CourseResource {
  title: string;
  url: string;
}

export interface CourseLesson {
  id: string;
  title: string;
  contentType: LessonContentType;
  content?: string | undefined;
  videoUrl?: string | undefined;
  resources: CourseResource[];
}

export interface CourseSection {
  id: string;
  title: string;
  lessons: CourseLesson[];
}

export type CourseLessonInput = Omit<CourseLesson, "id"> & {
  id?: string | undefined;
};

export type CourseSectionInput = Omit<CourseSection, "id" | "lessons"> & {
  id?: string | undefined;
  lessons: CourseLessonInput[];
};

export interface CourseFeedQuery {
  search?: string | undefined;
  category?: string | undefined;
  learningMode?: LearningMode | undefined;
  level?: string | undefined;
  page: number;
  pageSize: number;
}

export interface PublicCourse {
  id: string;
  title: string;
  description: string;
  learningObjectives: string[];
  category: string;
  level: string;
  language: string;
  learningMode: LearningMode;
  publishedAt: string | null;
}

export interface CourseCreateRequest {
  title: string;
  description: string;
  learningObjectives: string[];
  category: string;
  level: string;
  language: string;
  learningMode: LearningMode;
  curriculum?: CourseSectionInput[] | undefined;
  thumbnailAssetRef?: string | undefined;
  institutionId?: string | undefined;
}

export interface CourseUpdateRequest {
  title?: string | undefined;
  description?: string | undefined;
  learningObjectives?: string[] | undefined;
  category?: string | undefined;
  level?: string | undefined;
  language?: string | undefined;
  learningMode?: LearningMode | undefined;
  curriculum?: CourseSectionInput[] | undefined;
  thumbnailAssetRef?: string | undefined;
}

export type LearnerCourse = PublicCourse & {
  curriculum: CourseSection[];
  instructorName?: string;
  institutionName?: string;
};

export interface ManagedCourse extends Omit<CourseCreateRequest, "institutionId"> {
  id: string;
  status: CourseStatus;
  curriculum: CourseSection[];
  institutionId?: string;
  submittedAt?: string;
  publishedAt?: string;
  rejectionReason?: string;
}

export interface CourseEnrollmentRecord {
  id: string;
  course: LearnerCourse;
  completedLessonIds: string[];
  completedLessons: number;
  totalLessons: number;
  completedObjectives: number[];
  progressPercent: number;
  status: "not_started" | "in_progress" | "completed";
  enrolledAt: string;
  completedAt?: string;
}

export interface LessonCompletionResult {
  enrollment: CourseEnrollmentRecord;
  certificate?: CertificateRecord;
}

export interface CertificateRecord {
  id: string;
  courseId: string;
  courseTitle: string;
  learnerName: string;
  issuedAt: string;
  verificationId: string;
}

export const NOTIFICATION_TYPES = [
  "enrollment",
  "announcement",
  "physical_class",
  "course_update",
  "certificate"
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface StudentNotificationRecord {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  targetUrl?: string;
  createdAt: string;
  readAt?: string;
}

export interface PhysicalClassRecord {
  id: string;
  courseId: string;
  courseTitle: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  attendanceStatus?: "present" | "late" | "absent";
}

export interface PhysicalClassCreateRequest {
  courseId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
}

export interface AttendanceCheckInRequest {
  code: string;
}

export interface AttendanceCheckInResult {
  classId: string;
  classTitle: string;
  courseTitle: string;
  status: "present" | "late";
  checkedInAt: string;
}

export interface StudentNotificationPage {
  items: StudentNotificationRecord[];
  unreadCount: number;
}

export interface PhysicalClassCreateResult {
  class: PhysicalClassRecord;
  attendanceCode: string;
}

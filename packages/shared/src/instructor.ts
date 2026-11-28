import type { CourseStatus, LearningMode } from "./course.js";

export interface InstructorCourseAnalytics {
  courseId: string;
  title: string;
  status: CourseStatus;
  learningMode: LearningMode;
  enrollments: number;
  completedLearners: number;
  completionRate: number;
  attendanceSessions: number;
  checkedInLearners: number;
}

export interface InstructorRecentCourseActivity {
  courseId: string;
  title: string;
  status: CourseStatus;
  updatedAt: string;
}

export interface InstructorOverview {
  totalCourses: number;
  publishedCourses: number;
  draftCourses: number;
  totalEnrollments: number;
  activeLearners: number;
  completedEnrollments: number;
  completionRate: number;
  upcomingClasses: import("./course.js").PhysicalClassRecord[];
  recentCourseActivity: InstructorRecentCourseActivity[];
  courses: InstructorCourseAnalytics[];
}

export interface InstructorStudentRecord {
  id: string;
  learnerName: string;
  courseId: string;
  courseTitle: string;
  enrolledAt: string;
  progressPercent: number;
  status: "not_started" | "in_progress" | "completed";
  lastActivityAt: string;
}

export interface InstructorAttendanceLearner {
  learnerName: string;
  status: "present" | "late" | "absent";
  checkedInAt?: string;
}

export interface InstructorAttendanceRecord {
  id: string;
  courseId: string;
  courseTitle: string;
  classTitle: string;
  startsAt: string;
  endsAt: string;
  location: string;
  enrolledCount: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  learners: InstructorAttendanceLearner[];
}

export interface CourseAnnouncementRecord {
  id: string;
  courseId: string;
  title: string;
  message: string;
  createdAt: string;
}

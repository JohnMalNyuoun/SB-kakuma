import type {
  InstructorAttendanceLearner,
  InstructorAttendanceRecord,
  InstructorCourseAnalytics,
  InstructorOverview,
  InstructorStudentRecord,
  PhysicalClassRecord
} from "@skillbridge/shared";
import { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../../identity/models/account.model.js";
import { CourseModel, type CourseDocument } from "../../courses/models/course.model.js";
import { EnrollmentModel } from "../../enrollments/models/enrollment.model.js";
import { AttendanceRecordModel } from "../../physical-classes/models/attendance-record.model.js";
import { PhysicalClassModel } from "../../physical-classes/models/physical-class.model.js";

function notFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Course was not found.");
}

function courseLessonIds(course: CourseDocument): Set<string> {
  return new Set(
    (course.curriculum ?? []).flatMap((section) =>
      section.lessons.map((lesson) => lesson.id)
    )
  );
}

function courseProgress(
  course: CourseDocument,
  completedLessonIds: string[]
): { completed: number; total: number; percent: number; status: InstructorStudentRecord["status"] } {
  const lessonIds = courseLessonIds(course);
  const completed = new Set(
    completedLessonIds.filter((lessonId) => lessonIds.has(lessonId))
  ).size;
  const total = lessonIds.size;
  const status =
    total > 0 && completed === total
      ? "completed"
      : completed > 0
        ? "in_progress"
        : "not_started";
  return {
    completed,
    total,
    percent: total > 0 ? Math.round((completed / total) * 100) : 0,
    status
  };
}

async function findOwnedCourses(instructorAccountId: string): Promise<CourseDocument[]> {
  if (!/^[a-f\d]{24}$/i.test(instructorAccountId)) {
    throw notFound();
  }
  return CourseModel.find({
    ownerAccountId: new Types.ObjectId(instructorAccountId),
    institutionId: { $exists: false }
  })
    .sort({ updatedAt: -1 })
    .limit(100)
    .exec();
}

export async function listInstructorStudents(
  instructorAccountId: string,
  requestedCourseId?: string
): Promise<InstructorStudentRecord[]> {
  const courses = await findOwnedCourses(instructorAccountId);
  const coursesById = new Map(
    courses.map((course) => [course._id.toString(), course])
  );
  let selectedCourseIds = [...coursesById.keys()];
  if (requestedCourseId) {
    if (!/^[a-f\d]{24}$/i.test(requestedCourseId) || !coursesById.has(requestedCourseId)) {
      throw notFound();
    }
    selectedCourseIds = [requestedCourseId];
  }
  if (selectedCourseIds.length === 0) return [];

  const enrollments = await EnrollmentModel.find({
    courseId: { $in: selectedCourseIds.map((id) => new Types.ObjectId(id)) }
  })
    .sort({ updatedAt: -1, enrolledAt: -1 })
    .limit(5000)
    .exec();
  const accountIds = [...new Set(
    enrollments.map((enrollment) => enrollment.learnerAccountId.toString())
  )];
  const learners = accountIds.length
    ? await AccountModel.find({ _id: { $in: accountIds }, role: "learner" })
        .select("_id displayName")
        .lean()
        .exec()
    : [];
  const names = new Map(
    learners.map((learner) => [learner._id.toString(), learner.displayName])
  );

  return enrollments.flatMap((enrollment) => {
    const course = coursesById.get(enrollment.courseId.toString());
    const learnerName = names.get(enrollment.learnerAccountId.toString());
    if (!course || !learnerName) return [];
    const progress = courseProgress(
      course,
      enrollment.completedLessonIds ?? []
    );
    return [{
      id: enrollment._id.toString(),
      learnerName,
      courseId: course._id.toString(),
      courseTitle: course.title,
      enrolledAt: enrollment.enrolledAt.toISOString(),
      progressPercent: progress.percent,
      status: progress.status,
      lastActivityAt: (enrollment.updatedAt ?? enrollment.enrolledAt).toISOString()
    }];
  });
}

export async function getInstructorOverview(
  instructorAccountId: string,
  now: () => Date = () => new Date()
): Promise<InstructorOverview> {
  const courses = await findOwnedCourses(instructorAccountId);
  if (courses.length === 0) {
    return {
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
  }

  const courseIds = courses.map((course) => course._id);
  const currentTime = now();
  const [enrollments, physicalClasses] = await Promise.all([
    EnrollmentModel.find({ courseId: { $in: courseIds } })
      .sort({ updatedAt: -1 })
      .exec(),
    PhysicalClassModel.find({
      courseId: { $in: courseIds }
    })
      .sort({ startsAt: -1 })
      .exec()
  ]);
  const learnerIds = [...new Set(
    enrollments.map((enrollment) => enrollment.learnerAccountId.toString())
  )];
  const [activeLearners, attendance] = await Promise.all([
    learnerIds.length
      ? AccountModel.countDocuments({
          _id: { $in: learnerIds },
          role: "learner",
          status: "active"
        }).exec()
      : 0,
    physicalClasses.length
      ? AttendanceRecordModel.find({
          physicalClassId: { $in: physicalClasses.map((item) => item._id) }
        }).exec()
      : []
  ]);

  const enrollmentsByCourse = new Map<string, typeof enrollments>();
  for (const enrollment of enrollments) {
    const courseId = enrollment.courseId.toString();
    const records = enrollmentsByCourse.get(courseId) ?? [];
    records.push(enrollment);
    enrollmentsByCourse.set(courseId, records);
  }
  const classesByCourse = new Map<string, typeof physicalClasses>();
  for (const physicalClass of physicalClasses) {
    const courseId = physicalClass.courseId.toString();
    const records = classesByCourse.get(courseId) ?? [];
    records.push(physicalClass);
    classesByCourse.set(courseId, records);
  }
  const attendanceByClass = new Map<string, number>();
  for (const record of attendance) {
    const classId = record.physicalClassId.toString();
    attendanceByClass.set(classId, (attendanceByClass.get(classId) ?? 0) + 1);
  }

  let completedEnrollments = 0;
  const perCourse: InstructorCourseAnalytics[] = courses.map((course) => {
    const records = enrollmentsByCourse.get(course._id.toString()) ?? [];
    const completed = records.filter((enrollment) =>
      courseProgress(course, enrollment.completedLessonIds ?? []).status === "completed"
    ).length;
    completedEnrollments += completed;
    const courseClasses = classesByCourse.get(course._id.toString()) ?? [];
    const checkedInLearners = courseClasses.reduce(
      (count, item) => count + (attendanceByClass.get(item._id.toString()) ?? 0),
      0
    );
    return {
      courseId: course._id.toString(),
      title: course.title,
      status: course.status,
      learningMode: course.learningMode,
      enrollments: records.length,
      completedLearners: completed,
      completionRate: records.length > 0
        ? Math.round((completed / records.length) * 100)
        : 0,
      attendanceSessions: courseClasses.length,
      checkedInLearners
    };
  });
  const courseTitles = new Map(
    courses.map((course) => [course._id.toString(), course.title])
  );
  const upcomingClasses: PhysicalClassRecord[] = physicalClasses
    .filter((item) => item.startsAt >= currentTime)
    .sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())
    .slice(0, 20)
    .flatMap((item) => {
      const courseTitle = courseTitles.get(item.courseId.toString());
      return courseTitle
        ? [{
            id: item._id.toString(),
            courseId: item.courseId.toString(),
            courseTitle,
            title: item.title,
            startsAt: item.startsAt.toISOString(),
            endsAt: item.endsAt.toISOString(),
            location: item.location
          }]
        : [];
    });
  return {
    totalCourses: courses.length,
    publishedCourses: courses.filter((course) => course.status === "published").length,
    draftCourses: courses.filter((course) => course.status === "draft").length,
    totalEnrollments: enrollments.length,
    activeLearners,
    completedEnrollments,
    completionRate: enrollments.length > 0
      ? Math.round((completedEnrollments / enrollments.length) * 100)
      : 0,
    upcomingClasses,
    recentCourseActivity: [...courses]
      .sort((left, right) =>
        (right.updatedAt?.getTime() ?? 0) - (left.updatedAt?.getTime() ?? 0)
      )
      .slice(0, 5)
      .map((course) => ({
        courseId: course._id.toString(),
        title: course.title,
        status: course.status,
        updatedAt: (course.updatedAt ?? course.createdAt ?? now()).toISOString()
      })),
    courses: perCourse
  };
}

export async function listInstructorAttendance(
  instructorAccountId: string,
  now: () => Date = () => new Date()
): Promise<InstructorAttendanceRecord[]> {
  const courses = await findOwnedCourses(instructorAccountId);
  if (courses.length === 0) return [];
  const coursesById = new Map(
    courses.map((course) => [course._id.toString(), course])
  );
  const courseIds = courses.map((course) => course._id);
  const physicalClasses = await PhysicalClassModel.find({
    courseId: { $in: courseIds }
  })
    .sort({ startsAt: -1 })
    .limit(200)
    .exec();
  if (physicalClasses.length === 0) return [];

  const [enrollments, attendance] = await Promise.all([
    EnrollmentModel.find({ courseId: { $in: courseIds } }).exec(),
    AttendanceRecordModel.find({
      physicalClassId: { $in: physicalClasses.map((item) => item._id) }
    }).exec()
  ]);
  const enrollmentsByCourse = new Map<string, typeof enrollments>();
  for (const enrollment of enrollments) {
    const courseId = enrollment.courseId.toString();
    const records = enrollmentsByCourse.get(courseId) ?? [];
    records.push(enrollment);
    enrollmentsByCourse.set(courseId, records);
  }
  const attendanceByLearnerAndClass = new Map(
    attendance.map((item) => [
      `${item.physicalClassId.toString()}:${item.learnerAccountId.toString()}`,
      item
    ])
  );
  const learnerIds = [...new Set(
    enrollments.map((item) => item.learnerAccountId.toString())
  )];
  const learners = learnerIds.length
    ? await AccountModel.find({ _id: { $in: learnerIds }, role: "learner" })
        .select("_id displayName")
        .lean()
        .exec()
    : [];
  const learnerNames = new Map(
    learners.map((learner) => [learner._id.toString(), learner.displayName])
  );
  const currentTime = now();

  return physicalClasses.flatMap((physicalClass) => {
    const courseId = physicalClass.courseId.toString();
    const course = coursesById.get(courseId);
    if (!course) return [];
    const learnersForCourse = enrollmentsByCourse.get(courseId) ?? [];
    const records = learnersForCourse.flatMap((enrollment) => {
      const learnerId = enrollment.learnerAccountId.toString();
      const learnerName = learnerNames.get(learnerId);
      if (!learnerName) return [];
      const attendanceRecord = attendanceByLearnerAndClass.get(
        `${physicalClass._id.toString()}:${learnerId}`
      );
      const status: InstructorAttendanceLearner["status"] | null = attendanceRecord?.status ??
        (physicalClass.endsAt < currentTime ? "absent" : null);
      return status
        ? [{
            learnerName,
            status,
            ...(attendanceRecord
              ? { checkedInAt: attendanceRecord.checkedInAt.toISOString() }
              : {})
          }]
        : [];
    });
    const presentCount = records.filter((item) => item.status === "present").length;
    const lateCount = records.filter((item) => item.status === "late").length;
    const absentCount = records.filter((item) => item.status === "absent").length;
    return [{
      id: physicalClass._id.toString(),
      courseId,
      courseTitle: course.title,
      classTitle: physicalClass.title,
      startsAt: physicalClass.startsAt.toISOString(),
      endsAt: physicalClass.endsAt.toISOString(),
      location: physicalClass.location,
      enrolledCount: learnersForCourse.length,
      presentCount,
      lateCount,
      absentCount,
      learners: records
    }];
  });
}

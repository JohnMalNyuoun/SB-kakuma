import {
  LEARNING_MODES,
  type AccountProfileRecord,
  type CourseSectionInput,
  type CourseUpdateRequest,
  type InstructorAttendanceRecord,
  type InstructorOverview,
  type InstructorStudentRecord,
  type ManagedCourse
} from "@skillbridge/shared";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { CourseAnnouncementForm } from "../components/CourseAnnouncementForm";
import { CourseCurriculumEditor } from "../components/CourseCurriculumEditor";
import { CourseDraftForm } from "../components/CourseDraftForm";
import { InstructorPhysicalClassManager } from "../components/InstructorPhysicalClassManager";
import {
  DashboardLayout,
  DashboardStatCard
} from "../components/DashboardUI";
import {
  changeLearnerPassword
} from "../services/learnerApi";
import { ApiClientError } from "../services/apiClient";
import {
  archiveManagedCourse,
  createManagedCourse,
  fetchMyManagedCourses,
  publishCourseAnnouncement,
  publishManagedCourse,
  updateManagedCourse
} from "../services/enrollmentApi";
import {
  fetchCourseAnnouncements,
  fetchInstructorAttendance,
  fetchInstructorOverview,
  fetchInstructorProfile,
  fetchInstructorStudents,
  updateInstructorProfile
} from "../services/instructorApi";

const navigationItems = [
  { label: "Overview", href: "#workspace-overview" },
  { label: "My Courses", href: "#instructor-courses" },
  { label: "Create Course", href: "#instructor-create-course" },
  { label: "Curriculum", href: "#instructor-curriculum" },
  { label: "My Students", href: "#instructor-students" },
  { label: "Physical Classes", href: "#instructor-physical-classes" },
  { label: "Attendance", href: "#instructor-attendance" },
  { label: "Announcements", href: "#instructor-announcements" },
  { label: "Analytics", href: "#instructor-analytics" },
  { label: "My Profile", href: "#instructor-profile" },
  { label: "Settings", href: "#instructor-settings" }
] as const;

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

function CourseEditForm({
  course,
  onSave,
  onCancel
}: {
  course: ManagedCourse;
  onSave: (changes: CourseUpdateRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description);
  const [objectivesText, setObjectivesText] = useState(
    course.learningObjectives.join("\n")
  );
  const [category, setCategory] = useState(course.category);
  const [level, setLevel] = useState(course.level);
  const [language, setLanguage] = useState(course.language);
  const [learningMode, setLearningMode] = useState(course.learningMode);
  const [thumbnailAssetRef, setThumbnailAssetRef] = useState(course.thumbnailAssetRef ?? "");
  const [curriculum, setCurriculum] = useState<CourseSectionInput[]>(
    course.curriculum
  );
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const learningObjectives = objectivesText
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
    if (learningObjectives.length === 0 || learningObjectives.length > 20) {
      setErrorMessage("Enter between 1 and 20 learning objectives.");
      return;
    }
    if (curriculum.length === 0 || curriculum.some((item) => item.lessons.length === 0)) {
      setErrorMessage("Add at least one curriculum section and lesson.");
      return;
    }
    setSaving(true);
    setErrorMessage("");
    try {
      await onSave({
        title: title.trim(),
        description: description.trim(),
        learningObjectives,
        category: category.trim(),
        level: level.trim(),
        language: language.trim(),
        learningMode,
        ...(thumbnailAssetRef.trim()
          ? { thumbnailAssetRef: thumbnailAssetRef.trim() }
          : {}),
        curriculum
      });
      onCancel();
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error, "Course changes could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={(event) => void submit(event)}>
      {course.status === "published" && (
        <p>Changes to this published course become visible to learners immediately.</p>
      )}
      <label className="auth-field">
        Course title
        <input maxLength={160} minLength={3} onChange={(event) => setTitle(event.currentTarget.value)} required value={title} />
      </label>
      <label className="auth-field">
        Description
        <textarea maxLength={5000} onChange={(event) => setDescription(event.currentTarget.value)} required value={description} />
      </label>
      <label className="auth-field">
        Learning objectives (one per line)
        <textarea onChange={(event) => setObjectivesText(event.currentTarget.value)} required value={objectivesText} />
      </label>
      <label className="auth-field">
        Category
        <input maxLength={80} onChange={(event) => setCategory(event.currentTarget.value)} required value={category} />
      </label>
      <label className="auth-field">
        Learning level
        <input maxLength={40} onChange={(event) => setLevel(event.currentTarget.value)} required value={level} />
      </label>
      <label className="auth-field">
        Language tag
        <input maxLength={255} onChange={(event) => setLanguage(event.currentTarget.value)} required value={language} />
      </label>
      <label className="auth-field">
        Managed thumbnail asset reference
        <input maxLength={128} onChange={(event) => setThumbnailAssetRef(event.currentTarget.value)} value={thumbnailAssetRef} />
      </label>
      <label className="auth-field">
        Learning mode
        <select
          onChange={(event) => {
            const value = LEARNING_MODES.find((mode) => mode === event.currentTarget.value);
            if (value) setLearningMode(value);
          }}
          value={learningMode}
        >
          <option value="online">Online</option>
          <option value="physical">In person</option>
          <option value="hybrid">Hybrid</option>
        </select>
      </label>
      <CourseCurriculumEditor
        disabled={saving}
        onChange={setCurriculum}
        sections={curriculum}
      />
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      <div className="learner-workspace-actions">
        <button className="button button--primary" disabled={saving} type="submit">
          {saving ? "Saving…" : "Save course"}
        </button>
        <button className="button button--secondary" disabled={saving} onClick={onCancel} type="button">
          Cancel
        </button>
      </div>
    </form>
  );
}

function CourseCard({
  course,
  saving,
  onSave,
  onPublish,
  onArchive
}: {
  course: ManagedCourse;
  saving: boolean;
  onSave: (changes: CourseUpdateRequest) => Promise<void>;
  onPublish: () => void;
  onArchive: () => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <article className="learner-panel">
      <p className="eyebrow">{course.category} · {course.level} · {course.learningMode}</p>
      <h3>{course.title}</h3>
      <p>{course.description}</p>
      <p>Status: {course.status.replaceAll("_", " ")}</p>
      {course.rejectionReason && <p>Review feedback: {course.rejectionReason}</p>}
      <p>{course.curriculum.reduce((sum, section) => sum + section.lessons.length, 0)} lessons across {course.curriculum.length} sections</p>
      <div className="learner-workspace-actions">
        {course.status === "published" ? (
          <Link className="button button--secondary" to={`/courses/${course.id}`}>Preview course</Link>
        ) : (
          <details>
            <summary>Preview course</summary>
            <p>{course.description}</p>
            <p><strong>Objectives:</strong> {course.learningObjectives.join(" · ")}</p>
            <ol>
              {course.curriculum.flatMap((section) => [
                <li key={section.id}><strong>{section.title}</strong>
                  <ol>
                    {section.lessons.map((lesson) => <li key={lesson.id}>{lesson.title}</li>)}
                  </ol>
                </li>
              ])}
            </ol>
          </details>
        )}
        <button className="button button--secondary" onClick={() => setEditing((value) => !value)} type="button">
          {editing ? "Close editor" : "Edit course and curriculum"}
        </button>
        {course.status !== "published" && (
          <button className="button button--primary" disabled={saving} onClick={onPublish} type="button">
            {saving ? "Publishing…" : "Publish course"}
          </button>
        )}
        {course.status === "published" && (
          <button className="button button--secondary" disabled={saving} onClick={onArchive} type="button">
            {saving ? "Unpublishing…" : "Unpublish course"}
          </button>
        )}
      </div>
      {editing && (
        <CourseEditForm
          course={course}
          onCancel={() => setEditing(false)}
          onSave={onSave}
        />
      )}
    </article>
  );
}

export function InstructorDashboardPage() {
  const { account, accessToken, logout, updateDisplayName } = useAuth();
  const [courses, setCourses] = useState<ManagedCourse[]>([]);
  const [overview, setOverview] = useState<InstructorOverview | null>(null);
  const [students, setStudents] = useState<InstructorStudentRecord[]>([]);
  const [attendance, setAttendance] = useState<InstructorAttendanceRecord[]>([]);
  const [profile, setProfile] = useState<AccountProfileRecord | null>(null);
  const [courseFilter, setCourseFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingCourseId, setSavingCourseId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadCount, setReloadCount] = useState(0);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void Promise.all([
      fetchMyManagedCourses(accessToken, logout),
      fetchInstructorOverview(accessToken, logout),
      fetchInstructorStudents(accessToken, logout),
      fetchInstructorAttendance(accessToken, logout),
      fetchInstructorProfile(accessToken, logout)
    ])
      .then(([courseRecords, overviewRecord, studentRecords, attendanceRecords, profileRecord]) => {
        if (!active) return;
        setCourses(courseRecords);
        setOverview(overviewRecord);
        setStudents(studentRecords);
        setAttendance(attendanceRecords);
        setProfile(profileRecord);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(getErrorMessage(error, "Instructor workspace could not be loaded."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, logout, reloadCount]);

  if (!account || account.role !== "instructor") return null;

  async function createCourse(input: Parameters<typeof createManagedCourse>[0]) {
    if (!accessToken) throw new Error("Sign in again before creating a course.");
    const created = await createManagedCourse(input, accessToken, logout);
    setCourses((current) => [created, ...current]);
    setNotice("Course published and available in Discover Courses.");
    setReloadCount((current) => current + 1);
  }

  async function saveCourse(courseId: string, changes: CourseUpdateRequest) {
    if (!accessToken) throw new Error("Sign in again before editing a course.");
    const updated = await updateManagedCourse(courseId, changes, accessToken, logout);
    setCourses((current) => current.map((item) => item.id === updated.id ? updated : item));
    setReloadCount((current) => current + 1);
  }

  async function changeCourseStatus(
    course: ManagedCourse,
    action: "publish" | "archive"
  ) {
    if (!accessToken || savingCourseId) return;
    if (
      action === "archive" &&
      !window.confirm(`Unpublish "${course.title}"? Learners will no longer be able to enroll.`)
    ) return;
    setSavingCourseId(course.id);
    setErrorMessage("");
    setNotice("");
    try {
      const updated = action === "publish"
        ? await publishManagedCourse(course.id, accessToken, logout)
        : await archiveManagedCourse(course.id, accessToken, logout);
      setCourses((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(action === "publish"
        ? "Course published and available in Discover Courses."
        : "Course unpublished. You can edit and publish it again later.");
      setReloadCount((current) => current + 1);
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error, "Course status could not be changed."));
    } finally {
      setSavingCourseId("");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !profile || profileSaving) return;
    setProfileSaving(true);
    setProfileError("");
    setProfileNotice("");
    try {
      const updated = await updateInstructorProfile({
        fullName: profile.fullName.trim(),
        professionalTitle: profile.professionalTitle ?? "",
        biography: profile.biography ?? "",
        teachingExperience: profile.teachingExperience ?? "",
        teachingSubjects: profile.teachingSubjects ?? []
      }, accessToken, logout);
      setProfile(updated);
      updateDisplayName(updated.fullName);
      setProfileNotice("Instructor profile updated.");
    } catch (error: unknown) {
      setProfileError(getErrorMessage(error, "Profile could not be updated."));
    } finally {
      setProfileSaving(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || passwordSaving) return;
    setPasswordSaving(true);
    setPasswordError("");
    setPasswordNotice("");
    try {
      await changeLearnerPassword(currentPassword, newPassword, accessToken, logout);
      setCurrentPassword("");
      setNewPassword("");
      setPasswordNotice("Password changed. Sign in again with your new password.");
      logout();
    } catch (error: unknown) {
      setPasswordError(getErrorMessage(error, "Password could not be changed."));
    } finally {
      setPasswordSaving(false);
    }
  }

  const filteredStudents = students.filter((student) =>
    !courseFilter || student.courseId === courseFilter
  );
  const completionLabel = overview ? `${overview.completionRate}%` : "—";

  return (
    <DashboardLayout
      account={account}
      actions={
        <Link
          className="button button--primary"
          to="#instructor-create-course"
        >
          Create new course
        </Link>
      }
      navigationItems={navigationItems}
      navigationLabel="Individual instructor workspace navigation"
      title="Instructor workspace"
    >
          {errorMessage && (
            <div className="auth-message auth-message--error" role="alert">
              <p>{errorMessage}</p>
              {!loading && (
                <button className="button button--secondary" onClick={() => {
                  setLoading(true);
                  setErrorMessage("");
                  setReloadCount((current) => current + 1);
                }} type="button">Reload workspace</button>
              )}
            </div>
          )}
          {notice && <p className="auth-message auth-message--success" role="status">{notice}</p>}
          {loading ? (
            <p role="status">Loading instructor workspace…</p>
          ) : (
            <>
              <section aria-labelledby="instructor-overview-title">
                <h1 id="instructor-overview-title">Overview</h1>
                <div className="dashboard-stat-grid">
                  <DashboardStatCard label="Total courses" value={overview?.totalCourses ?? 0} />
                  <DashboardStatCard label="Published courses" value={overview?.publishedCourses ?? 0} />
                  <DashboardStatCard label="Draft courses" value={overview?.draftCourses ?? 0} />
                  <DashboardStatCard label="Total enrollments" value={overview?.totalEnrollments ?? 0} />
                  <DashboardStatCard label="Active learners" value={overview?.activeLearners ?? 0} />
                  <DashboardStatCard label="Course completion" value={completionLabel} />
                </div>
                {courses.length === 0 && (
                  <div className="learner-empty-state">
                    <h2>Start teaching on SkillBridge</h2>
                    <p>Create a course with its lessons and it will be published immediately.</p>
                    <a className="button button--primary" href="#instructor-create-course">Create your first course</a>
                  </div>
                )}
                <div className="role-workspace-grid">
                  <section className="learner-panel" aria-labelledby="instructor-upcoming-title">
                    <h2 id="instructor-upcoming-title">Upcoming classes</h2>
                    {overview?.upcomingClasses.length ? (
                      <ul className="learner-class-list">
                        {overview.upcomingClasses.map((item) => (
                          <li key={item.id}>
                            <strong>{item.title}</strong>
                            <p>{item.courseTitle} · {new Date(item.startsAt).toLocaleString()}</p>
                            <p>{item.location}</p>
                          </li>
                        ))}
                      </ul>
                    ) : <p>No upcoming classes are scheduled.</p>}
                  </section>
                  <section className="learner-panel" aria-labelledby="instructor-recent-title">
                    <h2 id="instructor-recent-title">Recent course activity</h2>
                    {overview?.recentCourseActivity.length ? (
                      <ul className="application-list">
                        {overview.recentCourseActivity.map((item) => (
                          <li key={item.courseId}>
                            <strong>{item.title}</strong>
                            <p>{item.status.replaceAll("_", " ")} · Updated {new Date(item.updatedAt).toLocaleString()}</p>
                          </li>
                        ))}
                      </ul>
                    ) : <p>Course activity will appear here after you create a course.</p>}
                  </section>
                </div>
              </section>

              <section aria-labelledby="instructor-courses-title" id="instructor-courses">
                <h2 id="instructor-courses-title">My Courses</h2>
                <div id="instructor-curriculum">
                  <h3>Curriculum and lessons</h3>
                  <p>Select a course to edit its sections, lessons, video links, and learning resources.</p>
                  {courses.length === 0 ? <p>You have not created any courses yet.</p> : (
                    <div className="learner-course-grid">
                      {courses.map((course) => (
                        <CourseCard
                          course={course}
                          key={course.id}
                          onArchive={() => void changeCourseStatus(course, "archive")}
                          onPublish={() => void changeCourseStatus(course, "publish")}
                          onSave={(changes) => saveCourse(course.id, changes)}
                          saving={savingCourseId === course.id}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>

              <section aria-labelledby="instructor-create-course-title" id="instructor-create-course">
                <h2 id="instructor-create-course-title">Create Course</h2>
                <p>Courses are published as soon as you create them.</p>
                <CourseDraftForm onCreate={createCourse} />
              </section>

              <section aria-labelledby="instructor-students-title" id="instructor-students">
                <h2 id="instructor-students-title">My Students</h2>
                {courses.length > 0 && (
                  <label className="auth-field" htmlFor="student-course-filter">
                    Filter by course
                    <select id="student-course-filter" onChange={(event) => setCourseFilter(event.currentTarget.value)} value={courseFilter}>
                      <option value="">All my courses</option>
                      {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                    </select>
                  </label>
                )}
                {filteredStudents.length === 0 ? <p>No learners are enrolled in this course yet.</p> : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Learner</th><th>Course</th><th>Enrolled</th><th>Progress</th><th>Status</th><th>Last activity</th></tr></thead>
                      <tbody>
                        {filteredStudents.map((student) => (
                          <tr key={student.id}>
                            <td>{student.learnerName}</td>
                            <td>{student.courseTitle}</td>
                            <td>{new Date(student.enrolledAt).toLocaleDateString()}</td>
                            <td>{student.progressPercent}%</td>
                            <td>{student.status.replaceAll("_", " ")}</td>
                            <td>{new Date(student.lastActivityAt).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section aria-labelledby="instructor-physical-classes-title" id="instructor-physical-classes">
                <h2 id="instructor-physical-classes-title">Physical Classes</h2>
                <InstructorPhysicalClassManager accessToken={accessToken} courses={courses} logout={logout} />
              </section>

              <section aria-labelledby="instructor-attendance-title" id="instructor-attendance">
                <h2 id="instructor-attendance-title">Attendance</h2>
                {attendance.length === 0 ? <p>No attendance sessions have been scheduled yet.</p> : (
                  <div className="application-list">
                    {attendance.map((record) => (
                      <article className="learner-panel" key={record.id}>
                        <h3>{record.classTitle} · {record.courseTitle}</h3>
                        <p>{new Date(record.startsAt).toLocaleString()} · {record.location}</p>
                        <p>Enrolled: {record.enrolledCount} · Present: {record.presentCount} · Late: {record.lateCount} · Absent: {record.absentCount}</p>
                        {record.learners.length > 0 && (
                          <ul>
                            {record.learners.map((learner, index) => (
                              <li key={`${learner.learnerName}-${learner.checkedInAt ?? index}`}>
                                {learner.learnerName}: {learner.status}
                                {learner.checkedInAt ? ` at ${new Date(learner.checkedInAt).toLocaleString()}` : ""}
                              </li>
                            ))}
                          </ul>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section aria-labelledby="instructor-announcements-title" id="instructor-announcements">
                <h2 id="instructor-announcements-title">Announcements</h2>
                <p>Announcements are persisted and appear in enrolled learners’ notification feeds.</p>
                <CourseAnnouncementForm
                  courses={courses}
                  onList={(courseId) => {
                    if (!accessToken) return Promise.reject(new Error("Sign in again."));
                    return fetchCourseAnnouncements(courseId, accessToken, logout);
                  }}
                  onPublish={(courseId, title, message) => {
                    if (!accessToken) return Promise.reject(new Error("Sign in again."));
                    return publishCourseAnnouncement(courseId, title, message, accessToken, logout)
                      .then((result) => result.recipientCount);
                  }}
                />
              </section>

              <section aria-labelledby="instructor-analytics-title" id="instructor-analytics">
                <h2 id="instructor-analytics-title">Analytics</h2>
                <div className="dashboard-stat-grid">
                  <DashboardStatCard label="Published courses" value={overview?.publishedCourses ?? 0} />
                  <DashboardStatCard label="Draft courses" value={overview?.draftCourses ?? 0} />
                  <DashboardStatCard label="Completed enrollments" value={overview?.completedEnrollments ?? 0} />
                  <DashboardStatCard label="Overall completion" value={completionLabel} />
                </div>
                {overview?.courses.length ? (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Course</th><th>Status</th><th>Enrollments</th><th>Completions</th><th>Completion rate</th><th>Class sessions</th><th>Check-ins</th></tr></thead>
                      <tbody>
                        {overview.courses.map((course) => (
                          <tr key={course.courseId}>
                            <td>{course.title}</td>
                            <td>{course.status.replaceAll("_", " ")}</td>
                            <td>{course.enrollments}</td>
                            <td>{course.completedLearners}</td>
                            <td>{course.completionRate}%</td>
                            <td>{course.attendanceSessions}</td>
                            <td>{course.checkedInLearners}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p>Analytics will appear after courses and enrollments exist.</p>}
              </section>

              <section aria-labelledby="instructor-profile-title" id="instructor-profile">
                <h2 id="instructor-profile-title">My Profile</h2>
                {!profile ? <p>Instructor profile could not be loaded.</p> : (
                  <form className="auth-form" onSubmit={(event) => void saveProfile(event)}>
                    <p>Account email: {profile.email}</p>
                    <label className="auth-field">Full name
                      <input maxLength={100} minLength={2} onChange={(event) => setProfile({ ...profile, fullName: event.currentTarget.value })} required value={profile.fullName} />
                    </label>
                    <label className="auth-field">Professional title or expertise
                      <input maxLength={200} minLength={2} onChange={(event) => setProfile({ ...profile, professionalTitle: event.currentTarget.value })} required value={profile.professionalTitle ?? ""} />
                    </label>
                    <label className="auth-field">Biography
                      <textarea maxLength={2000} minLength={10} onChange={(event) => setProfile({ ...profile, biography: event.currentTarget.value })} required value={profile.biography ?? ""} />
                    </label>
                    <label className="auth-field">Teaching experience
                      <textarea maxLength={2000} onChange={(event) => setProfile({ ...profile, teachingExperience: event.currentTarget.value })} value={profile.teachingExperience ?? ""} />
                    </label>
                    <label className="auth-field">Teaching subjects (comma separated)
                      <input
                        maxLength={2000}
                        onChange={(event) => setProfile({
                          ...profile,
                          teachingSubjects: event.currentTarget.value.split(",").map((subject) => subject.trim()).filter(Boolean)
                        })}
                        required
                        value={(profile.teachingSubjects ?? []).join(", ")}
                      />
                    </label>
                    {profileError && <p className="auth-message auth-message--error" role="alert">{profileError}</p>}
                    {profileNotice && <p className="auth-message auth-message--success" role="status">{profileNotice}</p>}
                    <button className="button button--primary" disabled={profileSaving} type="submit">
                      {profileSaving ? "Saving…" : "Save profile"}
                    </button>
                  </form>
                )}
              </section>

              <section aria-labelledby="instructor-settings-title" id="instructor-settings">
                <h2 id="instructor-settings-title">Settings</h2>
                <form className="auth-form" onSubmit={(event) => void changePassword(event)}>
                  <label className="auth-field">Current password
                    <input autoComplete="current-password" maxLength={128} onChange={(event) => setCurrentPassword(event.currentTarget.value)} required type="password" value={currentPassword} />
                  </label>
                  <label className="auth-field">New password
                    <input autoComplete="new-password" maxLength={128} minLength={12} onChange={(event) => setNewPassword(event.currentTarget.value)} required type="password" value={newPassword} />
                  </label>
                  {passwordError && <p className="auth-message auth-message--error" role="alert">{passwordError}</p>}
                  {passwordNotice && <p className="auth-message auth-message--success" role="status">{passwordNotice}</p>}
                  <button className="button button--primary" disabled={passwordSaving} type="submit">
                    {passwordSaving ? "Updating…" : "Change password"}
                  </button>
                </form>
                <button className="button button--secondary" onClick={logout} type="button">Log out</button>
              </section>
            </>
          )}
    </DashboardLayout>
  );
}

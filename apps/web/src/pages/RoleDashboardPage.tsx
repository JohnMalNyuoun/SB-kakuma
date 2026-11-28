import type {
  ApplicationStatusRecord,
  CourseCreateRequest,
  CourseSectionInput,
  CourseUpdateRequest,
  InstitutionWorkspaceRecord,
  ManagedCourse,
  LoginAccount
} from "@skillbridge/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import {
  DashboardLayout,
  DashboardPageHeader,
  DashboardStatCard
} from "../components/DashboardUI";
import { CourseDraftForm } from "../components/CourseDraftForm";
import { CourseCurriculumEditor } from "../components/CourseCurriculumEditor";
import { CourseAnnouncementForm } from "../components/CourseAnnouncementForm";
import { InstructorPhysicalClassManager } from "../components/InstructorPhysicalClassManager";
import { InstructorDashboardPage } from "./InstructorDashboardPage";
import { ApiClientError, apiRequest } from "../services/apiClient";
import {
  createManagedCourse,
  fetchInstitutionCourses,
  fetchMyInstitutions,
  fetchMyManagedCourses,
  publishInstitutionCourse,
  publishManagedCourse,
  publishCourseAnnouncement,
  updateInstitutionCourse,
  updateManagedCourse,
  createInstitutionCourse as createInstitutionCourseRequest
} from "../services/enrollmentApi";

type DashboardRole = Extract<
  LoginAccount["role"],
  "instructor" | "institution_admin"
>;

const dashboardTitles: Record<DashboardRole, string> = {
  instructor: "Instructor workspace",
  institution_admin: "Institution workspace"
};

function message(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

function statusLabel(status: ManagedCourse["status"]): string {
  return status.replaceAll("_", " ");
}

function CourseList({
  courses,
  canEdit,
  canPublish,
  publishingId,
  onPublish,
  onEdit
}: {
  courses: ManagedCourse[];
  canEdit: boolean;
  canPublish: boolean;
  publishingId: string;
  onPublish: (course: ManagedCourse) => void;
  onEdit: (
    course: ManagedCourse,
    changes: CourseUpdateRequest
  ) => Promise<void>;
}) {
  const [editingId, setEditingId] = useState("");
  const [editError, setEditError] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCurriculum, setEditCurriculum] = useState<CourseSectionInput[]>([]);

  if (courses.length === 0) {
    return <p>No courses have been created in this workspace.</p>;
  }
  return (
    <ul className="application-list">
      {courses.map((course) => (
        <li key={course.id}>
          <h3>{course.title}</h3>
          <p>
            {course.category} · {course.level} · {statusLabel(course.status)}
          </p>
          <p>{course.description}</p>
          {course.rejectionReason && (
            <p>Review feedback: {course.rejectionReason}</p>
          )}
          {canEdit &&
            course.status !== "archived" && (
              <>
                <button
                  className="button button--secondary"
                  onClick={() => {
                    setEditingId(course.id);
                    setEditTitle(course.title);
                    setEditDescription(course.description);
                    setEditCurriculum(course.curriculum);
                    setEditError("");
                  }}
                  type="button"
                >
                  Edit course
                </button>
                {editingId === course.id && (
                  <form
                    className="auth-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void onEdit(course, {
                        title: editTitle.trim(),
                        description: editDescription.trim(),
                        curriculum: editCurriculum
                      })
                        .then(() => setEditingId(""))
                        .catch((error: unknown) =>
                          setEditError(
                            message(error, "Course changes could not be saved.")
                          )
                        );
                    }}
                  >
                    <label className="auth-field">
                      Course title
                      <input
                        maxLength={160}
                        minLength={3}
                        onChange={(event) =>
                          setEditTitle(event.currentTarget.value)
                        }
                        required
                        value={editTitle}
                      />
                    </label>
                    <CourseCurriculumEditor
                      onChange={setEditCurriculum}
                      sections={editCurriculum}
                    />
                    <label className="auth-field">
                      Description
                      <textarea
                        maxLength={5000}
                        onChange={(event) =>
                          setEditDescription(event.currentTarget.value)
                        }
                        required
                        value={editDescription}
                      />
                    </label>
                    {editError && (
                      <p
                        className="auth-message auth-message--error"
                        role="alert"
                      >
                        {editError}
                      </p>
                    )}
                    <button className="button button--primary" type="submit">
                      Save changes
                    </button>
                  </form>
                )}
              </>
            )}
          {canPublish && course.status !== "published" && (
            <button
              className="button button--primary"
              disabled={publishingId !== ""}
              onClick={() => onPublish(course)}
              type="button"
            >
              {publishingId === course.id ? "Publishing…" : "Publish course"}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function ExistingRoleDashboardPage({ role }: { role: DashboardRole }) {
  const { account, accessToken, logout } = useAuth();
  const [applications, setApplications] = useState<ApplicationStatusRecord[]>([]);
  const [institutions, setInstitutions] = useState<
    InstitutionWorkspaceRecord[]
  >([]);
  const [institutionCourses, setInstitutionCourses] = useState<
    Record<string, ManagedCourse[]>
  >({});
  const [instructorCourses, setInstructorCourses] = useState<ManagedCourse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [publishingCourseId, setPublishingCourseId] = useState("");
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let active = true;
    const applicationRequest = apiRequest<ApplicationStatusRecord[]>(
      "/applications/me",
      { accessToken, onUnauthorized: logout }
    );
    const workspaceRequest =
      role === "instructor"
        ? fetchMyManagedCourses(accessToken, logout).then((courses) => {
            if (active) {
              setInstructorCourses(courses);
            }
          })
        : fetchMyInstitutions(accessToken, logout).then(async (records) => {
            const courseLists = await Promise.all(
              records.map(async (institution) => {
                if (!institution.permissions.includes("course.edit")) {
                  return [institution.id, []] as const;
                }
                const courses = await fetchInstitutionCourses(
                  institution.id,
                  accessToken,
                  logout
                );
                return [institution.id, courses] as const;
              })
            );
            if (active) {
              setInstitutions(records);
              setInstitutionCourses(Object.fromEntries(courseLists));
            }
          });

    void Promise.all([applicationRequest, workspaceRequest])
      .then(([records]) => {
        if (active) {
          setApplications(records);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            message(error, "Workspace information could not be loaded.")
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [accessToken, logout, reloadCount, role]);

  const workspaceIsLoading = Boolean(accessToken) && isLoading;
  const visibleErrorMessage = accessToken
    ? errorMessage
    : "Sign in again to load your workspace.";
  const manageableCourseCount = institutions.reduce(
    (total, institution) =>
      total + (
        institution.permissions.includes("course.edit")
          ? institutionCourses[institution.id]?.length ?? 0
          : 0
      ),
    0
  );
  const pendingApplicationCount = applications.filter(
    (application) => application.status === "pending_review"
  ).length;

  if (!account) {
    return null;
  }

  async function createInstructorCourse(input: CourseCreateRequest) {
    if (!accessToken) {
      throw new Error("Sign in again before creating a course.");
    }
    try {
      const course = await createManagedCourse(input, accessToken, logout);
      setInstructorCourses((current) => [course, ...current]);
    } catch (error: unknown) {
      throw new Error(message(error, "Course could not be published."));
    }
  }

  async function createInstitutionCourse(
    institution: InstitutionWorkspaceRecord,
    input: CourseCreateRequest
  ) {
    if (!accessToken) {
      throw new Error("Sign in again before creating a course.");
    }
    try {
      const course = await createInstitutionCourseRequest(
        institution.id,
        input,
        accessToken,
        logout
      );
      setInstitutionCourses((current) => ({
        ...current,
        [institution.id]: [course, ...(current[institution.id] ?? [])]
      }));
    } catch (error: unknown) {
      throw new Error(message(error, "Course could not be published."));
    }
  }

  async function updateCourse(
    course: ManagedCourse,
    changes: CourseUpdateRequest,
    institution?: InstitutionWorkspaceRecord
  ) {
    if (!accessToken) {
      throw new Error("Sign in again before editing a course.");
    }
    const updated = institution
      ? await updateInstitutionCourse(
          institution.id,
          course.id,
          changes,
          accessToken,
          logout
        )
      : await updateManagedCourse(course.id, changes, accessToken, logout);
    if (institution) {
      setInstitutionCourses((current) => ({
        ...current,
        [institution.id]: (current[institution.id] ?? []).map((item) =>
          item.id === updated.id ? updated : item
        )
      }));
    } else {
      setInstructorCourses((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      );
    }
  }

  async function publishCourse(
    course: ManagedCourse,
    institution?: InstitutionWorkspaceRecord
  ) {
    if (!accessToken || publishingCourseId) {
      return;
    }
    setPublishingCourseId(course.id);
    setErrorMessage("");
    try {
      const published = institution
        ? await publishInstitutionCourse(
            institution.id,
            course.id,
            accessToken,
            logout
          )
        : await publishManagedCourse(course.id, accessToken, logout);
      if (institution) {
        setInstitutionCourses((current) => ({
          ...current,
          [institution.id]: (current[institution.id] ?? []).map((item) =>
            item.id === published.id ? published : item
          )
        }));
      } else {
        setInstructorCourses((current) =>
          current.map((item) => (item.id === published.id ? published : item))
        );
      }
    } catch (error: unknown) {
      setErrorMessage(
        message(error, "The course could not be published.")
      );
    } finally {
      setPublishingCourseId("");
    }
  }

  async function announceCourse(
    courseId: string,
    title: string,
    announcement: string,
    institution?: InstitutionWorkspaceRecord
  ): Promise<number> {
    if (!accessToken) {
      throw new Error("Sign in again before sending an announcement.");
    }
    try {
      const result = await publishCourseAnnouncement(
        courseId,
        title,
        announcement,
        accessToken,
        logout,
        institution?.id
      );
      return result.recipientCount;
    } catch (error: unknown) {
      throw new Error(message(error, "The announcement could not be sent."));
    }
  }

  return (
    <DashboardLayout
      account={account}
      actions={
        <Link className="button button--primary" to="/courses">
          Explore courses
        </Link>
      }
      navigationLabel={`${role === "instructor" ? "Instructor" : "Institution"} workspace navigation`}
      navigationItems={
        role === "instructor"
          ? [
              { label: "Overview", href: "#workspace-overview" },
              { label: "My courses", href: "#instructor-courses-title" },
              { label: "Create a course", href: "#create-course-title" },
              { label: "Applications", href: "#application-history-title" },
              { label: "Discover courses", to: "/courses" }
            ]
          : [
              { label: "Overview", href: "#workspace-overview" },
              { label: "Institutions", href: "#institution-list-title" },
              { label: "Courses & permissions", href: "#institution-list-title" },
              { label: "Application status", href: "#application-history-title" },
              { label: "Discover courses", to: "/courses" }
            ]
      }
      title={dashboardTitles[role]}
    >
        <DashboardPageHeader
          eyebrow={role === "instructor" ? "Teaching workspace" : "Organization"}
          title={role === "instructor" ? "Your teaching overview" : "Institution overview"}
          description={
            role === "instructor"
              ? "Manage your courses and teaching activity."
              : "Manage your approved institution memberships, courses, and applications."
          }
          action={
            role === "institution_admin" ? (
              <a className="button button--secondary" href="#institution-list-title">
                Manage courses
              </a>
            ) : undefined
          }
        />
        {role === "institution_admin" && !workspaceIsLoading && !visibleErrorMessage && (
          <div className="learner-stat-grid dashboard-stat-grid">
            <DashboardStatCard label="Institution memberships" value={institutions.length} />
            <DashboardStatCard label="Courses you can manage" value={manageableCourseCount} />
            <DashboardStatCard label="Pending applications" value={pendingApplicationCount} />
          </div>
        )}
        {visibleErrorMessage && (
          <div className="auth-message auth-message--error" role="alert">
            <p>{visibleErrorMessage}</p>
            {!workspaceIsLoading && accessToken && (
              <button
                className="button button--secondary"
                onClick={() => {
                  setIsLoading(true);
                  setErrorMessage("");
                  setReloadCount((count) => count + 1);
                }}
                type="button"
              >
                Reload workspace
              </button>
            )}
          </div>
        )}
        {workspaceIsLoading ? (
          <p role="status">Loading workspace…</p>
        ) : role === "instructor" ? (
          <div className="role-workspace">
            <section aria-labelledby="instructor-courses-title">
              <h2 id="instructor-courses-title">My courses</h2>
              <CourseList
                canEdit
                canPublish
                courses={instructorCourses}
                onEdit={(course, changes) =>
                  updateCourse(course, changes)
                }
                onPublish={(course) => void publishCourse(course)}
                publishingId={publishingCourseId}
              />
            </section>
            <section aria-labelledby="create-course-title">
              <h2 id="create-course-title">Create a course</h2>
              <p>Courses are published as soon as you create them.</p>
              <CourseDraftForm onCreate={createInstructorCourse} />
            </section>
            <InstructorPhysicalClassManager
              accessToken={accessToken}
              courses={instructorCourses}
              logout={logout}
            />
            <CourseAnnouncementForm
              courses={instructorCourses}
              onPublish={(courseId, title, announcement) =>
                announceCourse(courseId, title, announcement)
              }
            />
          </div>
        ) : (
          <div className="role-workspace">
            <section aria-labelledby="institution-list-title">
              <h2 id="institution-list-title">Your institutions</h2>
              {institutions.length === 0 ? (
                <p>
                  No active approved institution membership is associated with
                  this account.
                </p>
              ) : (
                institutions.map((institution) => {
                  const canCreate =
                    institution.permissions.includes("course.create");
                  return (
                    <article
                      className="institution-workspace"
                      key={institution.id}
                    >
                      <h3>{institution.displayName}</h3>
                      <p>
                        Status: {institution.status.replaceAll("_", " ")}
                      </p>
                      <p>
                        Permissions:{" "}
                        {institution.permissions.length > 0
                          ? institution.permissions.join(", ")
                          : "No permissions assigned"}
                      </p>
                      {institution.permissions.includes("course.edit") ? (
                        <section aria-label={`${institution.displayName} courses`}>
                          <h4>Institution courses</h4>
                          <CourseList
                            canEdit
                            canPublish
                            courses={institutionCourses[institution.id] ?? []}
                            onEdit={(course, changes) =>
                              updateCourse(course, changes, institution)
                            }
                            onPublish={(course) =>
                              void publishCourse(course, institution)
                            }
                            publishingId={publishingCourseId}
                          />
                          <CourseAnnouncementForm
                            courses={institutionCourses[institution.id] ?? []}
                            onPublish={(courseId, title, announcement) =>
                              announceCourse(
                                courseId,
                                title,
                                announcement,
                                institution
                              )
                            }
                          />
                        </section>
                      ) : (
                        <p>
                          Course listing requires the institution-scoped
                          course.edit permission.
                        </p>
                      )}
                      {canCreate ? (
                        <section>
                          <h4>Create institution course</h4>
                          <CourseDraftForm
                            onCreate={(input) =>
                              createInstitutionCourse(institution, input)
                            }
                          />
                        </section>
                      ) : (
                        <p>
                          Course creation requires the institution-scoped
                          course.create permission.
                        </p>
                      )}
                    </article>
                  );
                })
              )}
            </section>
          </div>
        )}

        <section aria-labelledby="application-history-title">
          <h2 id="application-history-title">Application status</h2>
          {workspaceIsLoading ? (
            <p role="status">Loading applications…</p>
          ) : applications.length === 0 ? (
            <p>No applications have been submitted.</p>
          ) : (
            <ul className="application-list">
              {applications.map((application) => (
                <li key={application.id}>
                  <h3>
                    {application.kind === "instructor"
                      ? "Instructor"
                      : "Institution"}
                  </h3>
                  <p>Status: {application.status.replaceAll("_", " ")}</p>
                  {application.rejectionReason && (
                    <p>Review feedback: {application.rejectionReason}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p>
            <Link to="/applications">Open application history</Link>
          </p>
        </section>

        <section aria-labelledby="unsupported-workflows-title">
          <h2 id="unsupported-workflows-title">Other workspace features</h2>
          <p>
            Course curriculum, learning materials, learner rosters, physical
            class scheduling, attendance, institutional membership management,
            and profile editing are not available in this prototype yet.
          </p>
        </section>
    </DashboardLayout>
  );
}

export function RoleDashboardPage({ role }: { role: DashboardRole }) {
  return role === "instructor"
    ? <InstructorDashboardPage />
    : <ExistingRoleDashboardPage role={role} />;
}

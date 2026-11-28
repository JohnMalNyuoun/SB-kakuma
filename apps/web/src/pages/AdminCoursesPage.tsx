import { useEffect, useState } from "react";
import type {
  AdminCourseDetail,
  AdminCourseRecord,
  CourseStatus,
  LearningMode,
  PaginatedResponse
} from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { AdminPagination, AdminSection } from "../components/AdminSection";
import {
  listAdminCourses,
  getAdminCourse,
  reviewAdminCourse
} from "../services/adminApi";
import { getAdminErrorMessage } from "../services/adminErrors";

const pageSize = 20;

export function AdminCoursesPage() {
  const { accessToken, logout } = useAuth();
  const [pageData, setPageData] =
    useState<PaginatedResponse<AdminCourseRecord> | null>(null);
  const [status, setStatus] = useState<CourseStatus | "">("");
  const [mode, setMode] = useState<LearningMode | "">("");
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [archiveReasons, setArchiveReasons] = useState<Record<string, string>>({});
  const [details, setDetails] = useState<Record<string, AdminCourseDetail>>({});

  useEffect(() => {
    let active = true;
    if (!accessToken) {
      setLoading(false);
      setError("Your administrator session is unavailable. Sign in again.");
      return;
    }
    setLoading(true);
    setError("");
    void listAdminCourses({
      ...(status ? { status } : {}),
      ...(mode ? { learningMode: mode } : {}),
      ...(category.trim() ? { category: category.trim() } : {}),
      ...(level.trim() ? { level: level.trim() } : {}),
      ...(search ? { search } : {}),
      page,
      pageSize
    }, { accessToken, onUnauthorized: logout })
      .then((result) => {
        if (active) setPageData(result);
      })
      .catch((requestError: unknown) => {
        if (active) setError(getAdminErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, category, level, logout, mode, page, reload, search, status]);

  async function review(
    courseId: string,
    action: "publish" | "reject" | "archive"
  ) {
    if (!accessToken || busyId) return;
    const body = action === "reject"
      ? { action, rejectionReason: rejectionReasons[courseId] ?? "" }
      : action === "archive"
        ? { action, reason: archiveReasons[courseId] ?? "" }
        : { action };
    setBusyId(courseId);
    setError("");
    try {
      await reviewAdminCourse(courseId, body, {
        accessToken,
        onUnauthorized: logout
      });
      setReload((value) => value + 1);
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    } finally {
      setBusyId(null);
    }
  }

  async function loadDetails(courseId: string) {
    if (!accessToken) return;
    try {
      const detail = await getAdminCourse(courseId, {
        accessToken,
        onUnauthorized: logout
      });
      setDetails((current) => ({ ...current, [courseId]: detail }));
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    }
  }

  const courses = pageData?.items ?? [];
  return (
    <AdminSection
      title="Course management"
      description="Search platform courses, inspect their ownership and review history, and publish, reject or archive them."
      loading={loading}
      error={error}
      empty={courses.length === 0}
      emptyMessage="No courses match these filters."
    >
      <div className="admin-filter-bar">
        <label className="admin-filter">
          Status
          <select
            onChange={(event) => {
              setStatus(event.currentTarget.value as CourseStatus | "");
              setPage(1);
            }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under review</option>
            <option value="published">Published</option>
            <option value="rejected">Rejected</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <label className="admin-filter">
          Learning mode
          <select
            onChange={(event) => {
              setMode(event.currentTarget.value as LearningMode | "");
              setPage(1);
            }}
            value={mode}
          >
            <option value="">All modes</option>
            <option value="online">Online</option>
            <option value="physical">Physical</option>
            <option value="hybrid">Hybrid</option>
          </select>
        </label>
        <label className="admin-filter">
          Category
          <input
            maxLength={80}
            onChange={(event) => {
              setCategory(event.currentTarget.value);
              setPage(1);
            }}
            value={category}
          />
        </label>
        <label className="admin-filter">
          Learning level
          <input
            maxLength={40}
            onChange={(event) => {
              setLevel(event.currentTarget.value);
              setPage(1);
            }}
            value={level}
          />
        </label>
        <form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(searchInput.trim());
            setPage(1);
          }}
        >
          <label className="admin-filter">
            Search courses
            <input
              maxLength={80}
              onChange={(event) => setSearchInput(event.currentTarget.value)}
              placeholder="Title, description or category"
              value={searchInput}
            />
          </label>
          <button className="button button--secondary" type="submit">Search</button>
        </form>
      </div>
      <div className="admin-record-list">
        {courses.map((course) => (
          <article className="admin-record-card" key={course.id}>
            <div className="admin-record-card__heading">
              <div>
                <p className="eyebrow">{course.category} · {course.level} · {course.learningMode}</p>
                <h2>{course.title}</h2>
                <p>Owner: {course.owner.fullName} · {course.owner.email}</p>
                {course.institution && (
                  <p>Institution: {course.institution.displayName} · {course.institution.status}</p>
                )}
              </div>
              <span className={`admin-status admin-status--${course.status}`}>
                {course.status.replace("_", " ")}
              </span>
            </div>
            <p>{course.description}</p>
            <details
              className="admin-details"
              onToggle={(event) => {
                if (event.currentTarget.open && !details[course.id]) {
                  void loadDetails(course.id);
                }
              }}
            >
              <summary>Course details and review history</summary>
              {details[course.id] ? (
                <>
                  <p><strong>Language:</strong> {details[course.id].language}</p>
                  <p><strong>Learning objectives:</strong> {details[course.id].learningObjectives.join(" · ")}</p>
                  <h3>Review history</h3>
                  {details[course.id].reviewHistory.length === 0 ? (
                    <p>No review events recorded.</p>
                  ) : (
                    <ul className="admin-activity-list">
                      {details[course.id].reviewHistory.map((event) => (
                        <li key={event.id}>
                          <span>{event.eventType.replace("_", " ")} by {event.actor.fullName}</span>
                          <time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString()}</time>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p>Open this section to load the persisted review history.</p>
              )}
            </details>
            {course.rejectionReason && <p><strong>Previous rejection:</strong> {course.rejectionReason}</p>}
            {(course.status === "submitted" || course.status === "under_review") && (
              <div className="admin-review-actions">
                <label className="admin-filter">
                  Rejection reason (required)
                  <textarea
                    maxLength={1000}
                    onChange={(event) =>
                      setRejectionReasons((current) => ({
                        ...current,
                        [course.id]: event.currentTarget.value
                      }))
                    }
                    value={rejectionReasons[course.id] ?? ""}
                  />
                </label>
                <div className="application-actions">
                  <button
                    className="button button--primary"
                    disabled={busyId !== null}
                    onClick={() => void review(course.id, "publish")}
                    type="button"
                  >
                    {busyId === course.id ? "Saving…" : "Approve and publish"}
                  </button>
                  <button
                    className="button button--secondary"
                    disabled={busyId !== null || !(rejectionReasons[course.id] ?? "").trim()}
                    onClick={() => void review(course.id, "reject")}
                    type="button"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
            {course.status === "published" && (
              <div className="admin-review-actions">
                <label className="admin-filter">
                  Archive reason (required)
                  <textarea
                    maxLength={1000}
                    onChange={(event) =>
                      setArchiveReasons((current) => ({
                        ...current,
                        [course.id]: event.currentTarget.value
                      }))
                    }
                    value={archiveReasons[course.id] ?? ""}
                  />
                </label>
                <button
                  className="button button--secondary"
                  disabled={
                    busyId !== null ||
                    (archiveReasons[course.id] ?? "").trim().length < 10
                  }
                  onClick={() => void review(course.id, "archive")}
                  type="button"
                >
                  Archive course
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
      {pageData && (
        <AdminPagination
          page={page}
          totalPages={pageData.pagination.totalPages}
          onChange={setPage}
        />
      )}
    </AdminSection>
  );
}

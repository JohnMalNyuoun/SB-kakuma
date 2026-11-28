import type { CourseEnrollmentRecord } from "@skillbridge/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { ApiClientError } from "../services/apiClient";
import { fetchMyEnrollments } from "../services/enrollmentApi";

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString();
}

export function LearnerMyLearningPage() {
  const { accessToken, logout } = useAuth();
  const [enrollments, setEnrollments] = useState<CourseEnrollmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void fetchMyEnrollments(accessToken, logout)
      .then((records) => {
        if (active) setEnrollments(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "Your enrolled courses could not be loaded."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, logout]);

  return (
    <section className="learner-workspace-content" aria-labelledby="my-learning-title">
      <div className="learner-discover">
        <div>
          <p className="eyebrow">Learning library</p>
          <h2 id="my-learning-title">My learning</h2>
          <p>Your enrollments, lesson progress, and course access.</p>
        </div>
        <Link className="button button--primary" to="/courses">Find a course</Link>
      </div>
      {loading && <p role="status">Loading your enrollments…</p>}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      {!loading && !errorMessage && enrollments.length === 0 && (
        <div className="course-empty-state">
          <h3>No courses enrolled</h3>
          <p>Explore the course catalogue and enroll to start learning.</p>
          <Link className="button button--primary" to="/courses">Browse courses</Link>
        </div>
      )}
      {!loading && !errorMessage && enrollments.length > 0 && (
        <div className="learner-enrollments">
          {enrollments.map((enrollment) => (
            <article className="learner-enrollment" key={enrollment.id}>
              <p className="eyebrow">{enrollment.course.category} · {enrollment.course.level}</p>
              <h3>{enrollment.course.title}</h3>
              <p>{enrollment.course.description}</p>
              <dl className="learner-course-meta">
                <div>
                  <dt>Provider</dt>
                  <dd>{enrollment.course.instructorName ?? enrollment.course.institutionName ?? "Not listed"}</dd>
                </div>
                <div>
                  <dt>Enrolled</dt>
                  <dd>{formatDate(enrollment.enrolledAt)}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{enrollment.status.replaceAll("_", " ")}</dd>
                </div>
                <div>
                  <dt>Lessons</dt>
                  <dd>{enrollment.completedLessons} of {enrollment.totalLessons} completed</dd>
                </div>
              </dl>
              <progress
                aria-label={`${enrollment.course.title} completion`}
                max={100}
                value={enrollment.progressPercent}
              />
              <p>{enrollment.progressPercent}% complete</p>
              <Link
                className="button button--primary"
                to={`/dashboard/courses/${encodeURIComponent(enrollment.course.id)}`}
              >
                {enrollment.status === "completed" ? "Review course" : "Continue learning"}
              </Link>
              <Link to={`/courses/${encodeURIComponent(enrollment.course.id)}`}>
                Course details
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

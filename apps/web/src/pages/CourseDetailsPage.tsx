import type { PublicCourse } from "@skillbridge/shared";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { ApiClientError } from "../services/apiClient";
import { fetchPublicCourse } from "../services/courseApi";
import { enrollInCourse } from "../services/enrollmentApi";

const learningModeLabels: Record<PublicCourse["learningMode"], string> = {
  online: "Online",
  physical: "In person",
  hybrid: "Hybrid"
};

export function CourseDetailsPage() {
  const { courseId } = useParams();
  const { account, accessToken, logout } = useAuth();
  const [enrollmentMessage, setEnrollmentMessage] = useState("");
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [result, setResult] = useState<{
    courseId: string;
    course?: PublicCourse;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!courseId) {
      return;
    }

    const controller = new AbortController();

    if (!accessToken) {
      return;
    }

    void fetchPublicCourse(courseId, accessToken, logout, controller.signal)
      .then((course) => {
        if (!controller.signal.aborted) {
          setResult({ courseId, course });
        }
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          const error =
            requestError instanceof ApiClientError &&
              requestError.code === "NOT_FOUND"
              ? "This course is unavailable or not published."
              : requestError instanceof ApiClientError
                ? requestError.message
                : "Course details could not be loaded. Try again."
          setResult({ courseId, error });
        }
      });

    return () => controller.abort();
  }, [accessToken, courseId, logout]);

  const isLoading = Boolean(courseId) && result?.courseId !== courseId;
  const currentResult =
    courseId && result?.courseId === courseId ? result : null;
  const course = currentResult?.course ?? null;
  const error = courseId
    ? currentResult?.error ?? null
    : "This course is unavailable or not published.";

  async function handleEnroll() {
    if (!courseId || !accessToken || isEnrolling) {
      return;
    }
    setIsEnrolling(true);
    setEnrollmentMessage("");
    try {
      await enrollInCourse(courseId, accessToken, logout);
      setEnrollmentMessage("You are enrolled. Your learning progress is ready.");
    } catch (requestError: unknown) {
      setEnrollmentMessage(
        requestError instanceof ApiClientError
          ? requestError.message
          : "Enrollment could not be completed. Please try again."
      );
    } finally {
      setIsEnrolling(false);
    }
  }

  return (
    <section className="course-details-section">
      <div className="container narrow">
        <Link className="course-back-link" to="/courses">
          Back to courses
        </Link>
        {isLoading && (
          <p className="course-status" role="status" aria-live="polite">
            Loading course details…
          </p>
        )}
        {error && (
          <div className="course-empty-state" role="alert">
            <h1>Course unavailable</h1>
            <p>{error}</p>
          </div>
        )}
        {!isLoading && !error && course && (
          <article className="course-details">
            <p className="eyebrow">{course.category}</p>
            <h1>{course.title}</h1>
            <p className="course-details__description">{course.description}</p>
            <dl className="course-details__metadata">
              <div>
                <dt>Learning mode</dt>
                <dd>{learningModeLabels[course.learningMode]}</dd>
              </div>
              <div>
                <dt>Level</dt>
                <dd>{course.level}</dd>
              </div>
              <div>
                <dt>Language</dt>
                <dd>{course.language}</dd>
              </div>
            </dl>
            <section aria-labelledby="course-objectives-title">
              <h2 id="course-objectives-title">Learning objectives</h2>
              <ul className="course-objectives">
                {course.learningObjectives.map((objective) => (
                  <li key={objective}>{objective}</li>
                ))}
              </ul>
            </section>
            {account?.role === "learner" ? (
              <div className="course-enrollment-action">
                <button
                  className="button button--primary"
                  disabled={isEnrolling}
                  onClick={() => void handleEnroll()}
                  type="button"
                >
                  {isEnrolling ? "Enrolling…" : "Enroll in this course"}
                </button>
                {enrollmentMessage && (
                  <p aria-live="polite" role="status">
                    {enrollmentMessage}
                  </p>
                )}
                {enrollmentMessage.startsWith("You are enrolled") && (
                  <Link to="/dashboard">Go to my courses</Link>
                )}
              </div>
            ) : account ? (
              <p>Enrollment is available to learner accounts.</p>
            ) : (
              <p>
                <Link to="/login" state={{ from: `/courses/${course.id}` }}>
                  Sign in as a learner
                </Link>{" "}
                to enroll in this course.
              </p>
            )}
          </article>
        )}
      </div>
    </section>
  );
}

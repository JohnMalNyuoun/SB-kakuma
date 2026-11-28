import type { CourseEnrollmentRecord, CourseLesson } from "@skillbridge/shared";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { ApiClientError } from "../services/apiClient";
import { fetchMyEnrollments } from "../services/enrollmentApi";
import { completeLesson } from "../services/learnerApi";

interface IndexedLesson {
  lesson: CourseLesson;
  sectionTitle: string;
}

export function LearnerClassroomPage() {
  const { courseId } = useParams();
  const { accessToken, logout } = useAuth();
  const [enrollment, setEnrollment] = useState<CourseEnrollmentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedLessonId, setSelectedLessonId] = useState("");

  useEffect(() => {
    if (!accessToken || !courseId) return;
    let active = true;
    void fetchMyEnrollments(accessToken, logout)
      .then((records) => {
        if (!active) return;
        const found = records.find((item) => item.course.id === courseId) ?? null;
        setEnrollment(found);
        setSelectedLessonId((current) =>
          current || found?.course.curriculum[0]?.lessons[0]?.id || ""
        );
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "Course materials could not be loaded."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, courseId, logout]);

  const lessons = useMemo<IndexedLesson[]>(
    () =>
      enrollment?.course.curriculum.flatMap((section) =>
        section.lessons.map((lesson) => ({ lesson, sectionTitle: section.title }))
      ) ?? [],
    [enrollment]
  );
  const selectedIndex = lessons.findIndex(
    ({ lesson }) => lesson.id === selectedLessonId
  );
  const current = selectedIndex >= 0 ? lessons[selectedIndex] : null;
  const previous = selectedIndex > 0 ? lessons[selectedIndex - 1] : undefined;
  const next = selectedIndex >= 0 && selectedIndex < lessons.length - 1
    ? lessons[selectedIndex + 1]
    : undefined;

  async function markComplete(lesson: CourseLesson) {
    if (!accessToken || !enrollment || saving || !courseId) return;
    setSaving(true);
    setErrorMessage("");
    try {
      const result = await completeLesson(
        enrollment.id,
        lesson.id,
        accessToken,
        logout
      );
      setEnrollment(result.enrollment);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.message
          : "Lesson progress could not be saved."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status">Opening your classroom…</p>;
  if (errorMessage && !enrollment) {
    return <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>;
  }
  if (!enrollment) {
    return (
      <section className="learner-workspace-content" role="alert">
        <h2>Course access unavailable</h2>
        <p>Classroom materials are only available to learners enrolled in this course.</p>
        <Link to="/dashboard/my-learning">Return to my learning</Link>
      </section>
    );
  }

  return (
    <section className="learner-workspace-content" aria-labelledby="classroom-title">
      <div className="learner-discover">
        <div>
          <p className="eyebrow">Course classroom</p>
          <h2 id="classroom-title">{enrollment.course.title}</h2>
          <p>{enrollment.completedLessons} of {enrollment.totalLessons} lessons complete · {enrollment.progressPercent}%</p>
        </div>
        <Link to="/dashboard/my-learning">Back to my learning</Link>
      </div>
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      {lessons.length === 0 ? (
        <div className="course-empty-state">
          <h3>Course materials are not available yet</h3>
          <p>The instructor has not added lessons to this course.</p>
        </div>
      ) : (
        <div className="learner-classroom-grid">
          <nav className="learner-lesson-list" aria-label="Course lessons">
            {enrollment.course.curriculum.map((section) => (
              <section key={section.id}>
                <h3>{section.title}</h3>
                <ol>
                  {section.lessons.map((lesson) => {
                    const complete = enrollment.completedLessonIds.includes(lesson.id);
                    return (
                      <li key={lesson.id}>
                        <button
                          aria-current={lesson.id === selectedLessonId ? "step" : undefined}
                          className="learner-lesson-list__item"
                          onClick={() => setSelectedLessonId(lesson.id)}
                          type="button"
                        >
                          {lesson.title}{complete ? " · Complete" : ""}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </nav>
          <article className="learner-lesson-content">
            {current ? (
              <>
                <p className="eyebrow">{current.sectionTitle}</p>
                <h3>{current.lesson.title}</h3>
                {current.lesson.contentType === "text" && current.lesson.content && (
                  <div className="learner-lesson-text">{current.lesson.content}</div>
                )}
                {current.lesson.contentType === "video" && current.lesson.videoUrl && (
                  <div className="learner-video">
                    <video controls preload="metadata" src={current.lesson.videoUrl}>
                      <a href={current.lesson.videoUrl} rel="noreferrer" target="_blank">
                        Open this video in a new tab
                      </a>
                    </video>
                    <a href={current.lesson.videoUrl} rel="noreferrer" target="_blank">
                      Open video source
                    </a>
                  </div>
                )}
                {current.lesson.resources.length > 0 && (
                  <section aria-labelledby="lesson-resources-title">
                    <h4 id="lesson-resources-title">Learning resources</h4>
                    <ul>
                      {current.lesson.resources.map((resource) => (
                        <li key={resource.url}>
                          <a href={resource.url} rel="noreferrer" target="_blank">
                            {resource.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <div className="learner-lesson-actions">
                  <button
                    className="button button--secondary"
                    disabled={!previous}
                    onClick={() => {
                      if (previous) setSelectedLessonId(previous.lesson.id);
                    }}
                    type="button"
                  >
                    Previous lesson
                  </button>
                  <button
                    className="button button--primary"
                    disabled={saving || enrollment.completedLessonIds.includes(current.lesson.id)}
                    onClick={() => void markComplete(current.lesson)}
                    type="button"
                  >
                    {saving
                      ? "Saving…"
                      : enrollment.completedLessonIds.includes(current.lesson.id)
                        ? "Lesson completed"
                        : "Mark lesson complete"}
                  </button>
                  <button
                    className="button button--secondary"
                    disabled={!next}
                    onClick={() => {
                      if (next) setSelectedLessonId(next.lesson.id);
                    }}
                    type="button"
                  >
                    Next lesson
                  </button>
                </div>
                {enrollment.status === "completed" && (
                  <p role="status">Course complete. Check Certificates for your issued certificate.</p>
                )}
              </>
            ) : (
              <p>Select a lesson to begin.</p>
            )}
          </article>
        </div>
      )}
    </section>
  );
}

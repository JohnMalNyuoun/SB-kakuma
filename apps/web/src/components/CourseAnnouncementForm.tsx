import type {
  CourseAnnouncementRecord,
  ManagedCourse
} from "@skillbridge/shared";
import { useState, type FormEvent } from "react";

export function CourseAnnouncementForm({
  courses,
  onPublish,
  onList
}: {
  courses: ManagedCourse[];
  onPublish: (
    courseId: string,
    title: string,
    message: string
  ) => Promise<number>;
  onList?: (courseId: string) => Promise<CourseAnnouncementRecord[]>;
}) {
  const publishedCourses = courses.filter((course) => course.status === "published");
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<CourseAnnouncementRecord[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(false);

  async function loadHistory() {
    if (!onList || !courseId || loadingHistory) return;
    setLoadingHistory(true);
    setHistoryError("");
    try {
      setHistory(await onList(courseId));
      setHistoryLoaded(true);
    } catch (error: unknown) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Announcement history could not be loaded."
      );
    } finally {
      setLoadingHistory(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !courseId) return;
    setSaving(true);
    setNotice("");
    setErrorMessage("");
    try {
      const recipients = await onPublish(courseId, title.trim(), message.trim());
      setNotice(
        recipients === 0
          ? "Announcement saved; no learners are currently enrolled."
          : `Announcement sent to ${recipients} enrolled ${recipients === 1 ? "learner" : "learners"}.`
      );
      setTitle("");
      setMessage("");
      if (onList) {
        await loadHistory();
      }
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : "The announcement could not be sent.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="learner-workspace-content" aria-labelledby="course-announcement-title">
      <h3 id="course-announcement-title">Course announcement</h3>
      {publishedCourses.length === 0 ? (
        <p>Announcements are available after a course is published.</p>
      ) : (
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label className="auth-field" htmlFor="announcement-course">
            Published course
            <select id="announcement-course" onChange={(event) => {
              setCourseId(event.currentTarget.value);
              setHistory([]);
              setHistoryLoaded(false);
            }} required value={courseId}>
              <option value="">Select a course</option>
              {publishedCourses.map((course) => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </select>
          </label>
          <label className="auth-field" htmlFor="announcement-title">
            Title
            <input id="announcement-title" maxLength={160} minLength={3} onChange={(event) => setTitle(event.currentTarget.value)} required value={title} />
          </label>
          <label className="auth-field" htmlFor="announcement-message">
            Message
            <textarea id="announcement-message" maxLength={2000} onChange={(event) => setMessage(event.currentTarget.value)} required value={message} />
          </label>
          <button className="button button--secondary" disabled={saving} type="submit">
            {saving ? "Sending…" : "Send announcement"}
          </button>
          {onList && (
            <button
              className="button button--secondary"
              disabled={loadingHistory}
              onClick={() => void loadHistory()}
              type="button"
            >
              {loadingHistory ? "Loading history…" : "View announcement history"}
            </button>
          )}
        </form>
      )}
      {historyError && <p className="auth-message auth-message--error" role="alert">{historyError}</p>}
      {history.length > 0 && (
        <ul className="application-list" aria-label="Previous course announcements">
          {history.map((announcement) => (
            <li key={announcement.id}>
              <h4>{announcement.title}</h4>
              <p>{announcement.message}</p>
              <p>{new Date(announcement.createdAt).toLocaleString()}</p>
            </li>
          ))}
        </ul>
      )}
      {onList && courseId && historyLoaded && history.length === 0 && !loadingHistory && (
        <p>No previous announcements are available for this course.</p>
      )}
      {notice && <p className="auth-message auth-message--success" role="status">{notice}</p>}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
    </section>
  );
}

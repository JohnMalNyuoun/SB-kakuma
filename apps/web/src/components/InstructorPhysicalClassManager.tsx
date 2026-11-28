import type { ManagedCourse, PhysicalClassRecord } from "@skillbridge/shared";
import { useEffect, useState, type FormEvent } from "react";
import { ApiClientError } from "../services/apiClient";
import {
  createPhysicalClass,
  fetchTeachingPhysicalClasses
} from "../services/learnerApi";

export function InstructorPhysicalClassManager({
  courses,
  accessToken,
  logout
}: {
  courses: ManagedCourse[];
  accessToken: string | null;
  logout: () => void;
}) {
  const [classes, setClasses] = useState<PhysicalClassRecord[]>([]);
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [location, setLocation] = useState("");
  const [attendanceCode, setAttendanceCode] = useState("");
  const [notice, setNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const availableCourses = courses.filter(
    (course) =>
      course.status === "published" &&
      course.learningMode !== "online"
  );
  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void fetchTeachingPhysicalClasses(accessToken, logout)
      .then((records) => {
        if (active) setClasses(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "The class schedule could not be loaded."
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || saving || !courseId) return;
    setSaving(true);
    setNotice("");
    setErrorMessage("");
    setAttendanceCode("");
    try {
      const result = await createPhysicalClass(
        {
          courseId,
          title: title.trim(),
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          location: location.trim()
        },
        accessToken,
        logout
      );
      setClasses((current) =>
        [...current, result.class].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      );
      setAttendanceCode(result.attendanceCode);
      setNotice("Class scheduled. Share this one-time check-in code with enrolled learners during the class.");
      setTitle("");
      setStartsAt("");
      setEndsAt("");
      setLocation("");
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.message
          : "The physical class could not be scheduled."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="learner-workspace-content" aria-labelledby="instructor-classes-title">
      <h2 id="instructor-classes-title">Physical class schedule</h2>
      <p>Schedule sessions for your published in-person or hybrid courses. The check-in code is shown only once.</p>
      {availableCourses.length === 0 ? (
        <p>Publish an in-person or hybrid course before scheduling a class.</p>
      ) : (
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label className="auth-field" htmlFor="physical-course">
            Course
            <select id="physical-course" onChange={(event) => setCourseId(event.currentTarget.value)} required value={courseId}>
              <option value="">Select a published course</option>
              {availableCourses.map((course) => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </select>
          </label>
          <label className="auth-field" htmlFor="physical-class-title">
            Class title
            <input id="physical-class-title" maxLength={160} onChange={(event) => setTitle(event.currentTarget.value)} required value={title} />
          </label>
          <label className="auth-field" htmlFor="physical-class-start">
            Starts at
            <input id="physical-class-start" onChange={(event) => setStartsAt(event.currentTarget.value)} required type="datetime-local" value={startsAt} />
          </label>
          <label className="auth-field" htmlFor="physical-class-end">
            Ends at
            <input id="physical-class-end" onChange={(event) => setEndsAt(event.currentTarget.value)} required type="datetime-local" value={endsAt} />
          </label>
          <label className="auth-field" htmlFor="physical-class-location">
            Location
            <input id="physical-class-location" maxLength={300} onChange={(event) => setLocation(event.currentTarget.value)} required value={location} />
          </label>
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? "Scheduling…" : "Schedule class"}
          </button>
        </form>
      )}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      {notice && (
        <div className="auth-message auth-message--success" role="status">
          <p>{notice}</p>
          <label className="auth-field" htmlFor="class-attendance-code-created">
            Check-in code
            <input id="class-attendance-code-created" readOnly value={attendanceCode} />
          </label>
        </div>
      )}
      {loading && <p role="status">Loading scheduled classes…</p>}
      {!loading && classes.length === 0 && <p>No physical classes are scheduled yet.</p>}
      {classes.length > 0 && (
        <ul className="learner-class-list">
          {classes.map((physicalClass) => (
            <li className="learner-panel" key={physicalClass.id}>
              <h3>{physicalClass.title}</h3>
              <p>{physicalClass.courseTitle}</p>
              <p>{new Date(physicalClass.startsAt).toLocaleString()} – {new Date(physicalClass.endsAt).toLocaleString()}</p>
              <p>{physicalClass.location}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

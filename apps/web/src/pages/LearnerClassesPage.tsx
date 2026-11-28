import type { PhysicalClassRecord } from "@skillbridge/shared";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../auth/useAuth";
import { useCurrentTime } from "../hooks/useCurrentTime";
import { ApiClientError } from "../services/apiClient";
import {
  checkInToPhysicalClass,
  fetchPhysicalClasses
} from "../services/learnerApi";

function classDate(value: string): string {
  return new Date(value).toLocaleString();
}

export function LearnerClassesPage() {
  const { accessToken, logout } = useAuth();
  const currentTime = useCurrentTime();
  const [classes, setClasses] = useState<PhysicalClassRecord[]>([]);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function loadClasses() {
    if (!accessToken) return;
    setErrorMessage("");
    try {
      setClasses(await fetchPhysicalClasses(accessToken, logout));
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.message
          : "Your class schedule could not be loaded."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void fetchPhysicalClasses(accessToken, logout)
      .then((records) => {
        if (active) setClasses(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "Your class schedule could not be loaded."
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

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || checkingIn || !code.trim()) return;
    setCheckingIn(true);
    setMessage("");
    setErrorMessage("");
    try {
      const attendance = await checkInToPhysicalClass(
        { code: code.trim() },
        accessToken,
        logout
      );
      setCode("");
      setMessage(
        `Attendance recorded for ${attendance.classTitle}: ${attendance.status}.`
      );
      await loadClasses();
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.message
          : "Attendance could not be recorded."
      );
    } finally {
      setCheckingIn(false);
    }
  }

  const upcoming = classes
    .filter((item) => new Date(item.endsAt).getTime() >= currentTime)
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt));

  return (
    <section className="learner-workspace-content" aria-labelledby="learner-classes-title">
      <div className="learner-discover">
        <div>
          <p className="eyebrow">On-site learning</p>
          <h2 id="learner-classes-title">Physical classes</h2>
          <p>Schedule and location information for classes in your enrolled courses.</p>
        </div>
      </div>
      <form className="learner-check-in-form" onSubmit={(event) => void submitCode(event)}>
        <label className="auth-field" htmlFor="class-attendance-code">
          Enter your class check-in code
          <input
            autoComplete="off"
            id="class-attendance-code"
            maxLength={128}
            minLength={16}
            onChange={(event) => setCode(event.currentTarget.value)}
            required
            value={code}
          />
        </label>
        <button className="button button--primary" disabled={checkingIn || !code.trim()} type="submit">
          {checkingIn ? "Checking in…" : "Record attendance"}
        </button>
        <p>Only codes issued by your instructor during the scheduled class window are accepted.</p>
      </form>
      {message && <p className="auth-message auth-message--success" role="status">{message}</p>}
      {errorMessage && (
        <div className="auth-message auth-message--error" role="alert">
          <p>{errorMessage}</p>
          {!loading && (
            <button className="button button--secondary" onClick={() => {
              setLoading(true);
              void loadClasses();
            }} type="button">
              Try again
            </button>
          )}
        </div>
      )}
      {loading && <p role="status">Loading your class schedule…</p>}
      {!loading && !errorMessage && upcoming.length === 0 && (
        <div className="course-empty-state">
          <h3>No upcoming classes</h3>
          <p>Upcoming physical or hybrid sessions for enrolled courses will appear here.</p>
        </div>
      )}
      {!loading && upcoming.length > 0 && (
        <ul className="learner-class-list">
          {upcoming.map((physicalClass) => (
            <li className="learner-panel" key={physicalClass.id}>
              <p className="eyebrow">{physicalClass.courseTitle}</p>
              <h3>{physicalClass.title}</h3>
              <p>{classDate(physicalClass.startsAt)} – {classDate(physicalClass.endsAt)}</p>
              <p>Location: {physicalClass.location}</p>
              {physicalClass.attendanceStatus && (
                <p>Attendance: {physicalClass.attendanceStatus}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function LearnerAttendancePage() {
  const { accessToken, logout } = useAuth();
  const currentTime = useCurrentTime();
  const [classes, setClasses] = useState<PhysicalClassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void fetchPhysicalClasses(accessToken, logout)
      .then((records) => {
        if (active) setClasses(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "Attendance history could not be loaded."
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

  const history = classes
    .filter((item) => item.attendanceStatus || new Date(item.endsAt).getTime() < currentTime)
    .sort((left, right) => right.startsAt.localeCompare(left.startsAt));

  return (
    <section className="learner-workspace-content" aria-labelledby="attendance-history-title">
      <p className="eyebrow">Participation</p>
      <h2 id="attendance-history-title">Attendance history</h2>
      {loading && <p role="status">Loading attendance history…</p>}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      {!loading && !errorMessage && history.length === 0 && (
        <div className="course-empty-state">
          <h3>No attendance records yet</h3>
          <p>Completed physical classes and verified check-ins will appear here.</p>
        </div>
      )}
      {!loading && history.length > 0 && (
        <ul className="learner-class-list">
          {history.map((item) => (
            <li className="learner-panel" key={item.id}>
              <p className="eyebrow">{item.courseTitle}</p>
              <h3>{item.title}</h3>
              <p>{classDate(item.startsAt)}</p>
              <p>Status: <strong>{item.attendanceStatus ?? "not recorded"}</strong></p>
              <p>{item.location}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

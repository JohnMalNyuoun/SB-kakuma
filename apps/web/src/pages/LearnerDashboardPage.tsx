import type {
  CertificateRecord,
  CourseEnrollmentRecord,
  PhysicalClassRecord,
  StudentNotificationRecord
} from "@skillbridge/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import {
  DashboardActivityFeed,
  DashboardEmptyState,
  DashboardPageHeader,
  DashboardStatCard
} from "../components/DashboardUI";
import { useCurrentTime } from "../hooks/useCurrentTime";
import { ApiClientError } from "../services/apiClient";
import { fetchMyEnrollments } from "../services/enrollmentApi";
import {
  fetchNotifications,
  fetchCertificates,
  fetchPhysicalClasses
} from "../services/learnerApi";

interface OverviewData {
  enrollments: CourseEnrollmentRecord[];
  certificates: CertificateRecord[];
  classes: PhysicalClassRecord[];
  notifications: StudentNotificationRecord[];
}

export function LearnerDashboardPage() {
  const { accessToken, logout } = useAuth();
  const currentTime = useCurrentTime();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let active = true;
    void Promise.all([
      fetchMyEnrollments(accessToken, logout),
      fetchCertificates(accessToken, logout),
      fetchPhysicalClasses(accessToken, logout),
      fetchNotifications(accessToken, logout)
    ])
      .then(([enrollments, certificates, classes, notifications]) => {
        if (active) {
          setData({
            enrollments,
            certificates,
            classes,
            notifications: notifications.items
          });
          setErrorMessage("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "Your learning overview could not be loaded."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, logout, reloadCount]);

  if (!accessToken) {
    return <p role="alert">Sign in again to load your learning overview.</p>;
  }

  if (loading) {
    return <p role="status">Loading your learning overview…</p>;
  }

  if (errorMessage || !data) {
    return (
      <div className="auth-message auth-message--error" role="alert">
        <p>{errorMessage || "Your learning overview is unavailable."}</p>
        <button
          className="button button--secondary"
          onClick={() => {
            setLoading(true);
            setReloadCount((current) => current + 1);
          }}
          type="button"
        >
          Try again
        </button>
      </div>
    );
  }

  const completed = data.enrollments.filter(
    (enrollment) => enrollment.status === "completed"
  );
  const inProgress = data.enrollments.filter(
    (enrollment) => enrollment.status === "in_progress"
  );
  const upcomingClasses = data.classes
    .filter((physicalClass) => new Date(physicalClass.endsAt).getTime() >= currentTime)
    .sort(
      (left, right) =>
        new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime()
    )
    .slice(0, 3);
  const recentActivity = data.enrollments
    .flatMap((enrollment) => [
      {
        id: `${enrollment.id}-enrolled`,
        title: `Enrolled in ${enrollment.course.title}`,
        date: enrollment.enrolledAt
      },
      ...(enrollment.completedAt
        ? [{
            id: `${enrollment.id}-completed`,
            title: `Completed ${enrollment.course.title}`,
            date: enrollment.completedAt
          }]
        : [])
    ])
    .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime())
    .slice(0, 5);
  const recentNotifications = [...data.notifications]
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, 4);

  return (
    <div className="learner-workspace-content">
      <section aria-labelledby="learner-overview-title">
        <DashboardPageHeader
          eyebrow="Your learning"
          title="Learning overview"
          description="Continue a course, check your classes, or review recent activity."
          action={
            <Link className="button button--primary" to="/courses">
              Discover courses
            </Link>
          }
        />
        <div className="learner-stat-grid">
          <DashboardStatCard label="My courses" value={data.enrollments.length} />
          <DashboardStatCard label="In progress" value={inProgress.length} />
          <DashboardStatCard label="Completed courses" value={completed.length} />
          <DashboardStatCard label="Certificates earned" value={data.certificates.length} />
        </div>
      </section>

      <section className="dashboard-panel" aria-labelledby="continue-learning-title">
        <div className="dashboard-panel__heading">
          <h2 id="continue-learning-title">Continue learning</h2>
          <Link to="/dashboard/my-learning">View my learning</Link>
        </div>
        {inProgress.length > 0 ? (
          <div className="dashboard-course-list">
            {inProgress.slice(0, 3).map((enrollment) => (
              <article className="dashboard-course-row" key={enrollment.id}>
                <div>
                  <p className="eyebrow">{enrollment.course.category}</p>
                  <h3>{enrollment.course.title}</h3>
                  <p>{enrollment.course.learningMode} · {enrollment.course.level}</p>
                </div>
                <div className="dashboard-course-row__progress">
                  <progress
                    aria-label={`${enrollment.course.title} progress`}
                    max={100}
                    value={enrollment.progressPercent}
                  />
                  <span>{enrollment.progressPercent}% complete</span>
                  <Link
                    className="button button--secondary"
                    to={`/dashboard/courses/${encodeURIComponent(enrollment.course.id)}`}
                  >
                    Continue learning
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <DashboardEmptyState
            title="Your learning journey starts here"
            action={
              <Link className="button button--primary" to="/courses">
                Explore courses
              </Link>
            }
          >
            Enroll in a course to see your progress and continue learning.
          </DashboardEmptyState>
        )}
      </section>

      <div className="learner-overview-grid">
        <section className="learner-panel" aria-labelledby="upcoming-classes-title">
          <div className="learner-panel__heading">
            <h2 id="upcoming-classes-title">Upcoming physical classes</h2>
            <Link to="/dashboard/classes">View all</Link>
          </div>
          {upcomingClasses.length ? (
            <ul className="learner-activity-list">
              {upcomingClasses.map((physicalClass) => (
                <li key={physicalClass.id}>
                  <strong>{physicalClass.title}</strong>
                  <span>{physicalClass.courseTitle} · {physicalClass.location}</span>
                  <time dateTime={physicalClass.startsAt}>
                    {new Date(physicalClass.startsAt).toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <p>No upcoming classes are scheduled for your enrolled courses.</p>
          )}
        </section>

        <DashboardActivityFeed
          title="Recent learning activity"
          items={recentActivity}
          emptyMessage="Your course activity will appear here after you enroll."
          action={<Link to="/dashboard/my-learning">My learning</Link>}
        />

        <DashboardActivityFeed
          title="Recent notifications"
          items={recentNotifications.map((notification) => ({
            id: notification.id,
            title: notification.title,
            date: notification.createdAt,
            detail: notification.message
          }))}
          emptyMessage="You are up to date. New course and class updates will appear here."
          action={<Link to="/dashboard/notifications">View notifications</Link>}
        />
      </div>
    </div>
  );
}

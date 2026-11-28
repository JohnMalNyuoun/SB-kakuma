import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { AdminDashboardData } from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { AdminSection } from "../components/AdminSection";
import { getAdminDashboard } from "../services/adminApi";
import { getAdminErrorMessage } from "../services/adminErrors";

const metricLabels: Array<{
  key: keyof AdminDashboardData["metrics"];
  label: string;
}> = [
  { key: "totalLearners", label: "Registered learners" },
  { key: "activeLearners", label: "Active learners" },
  { key: "suspendedLearners", label: "Suspended learners" },
  { key: "approvedInstructors", label: "Approved instructor accounts" },
  { key: "activeInstructors", label: "Active instructors" },
  { key: "suspendedInstructors", label: "Suspended instructors" },
  { key: "pendingInstructorApplications", label: "Instructor applications" },
  { key: "approvedInstitutions", label: "Approved institutions" },
  { key: "pendingInstitutionApplications", label: "Institution applications" },
  { key: "totalCourses", label: "Courses" },
  { key: "publishedCourses", label: "Published courses" },
  { key: "pendingCourseReviews", label: "Course reviews" }
];

export function AdminOverviewPage() {
  const { accessToken, logout } = useAuth();
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!accessToken) {
      setLoading(false);
      setError("Your administrator session is unavailable. Sign in again.");
      return;
    }
    void getAdminDashboard({ accessToken, onUnauthorized: logout })
      .then((data) => {
        if (active) setDashboard(data);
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
  }, [accessToken, logout]);

  return (
    <AdminSection
      title="Overview"
      description="Live platform activity and review queues."
      loading={loading}
      error={error}
      empty={!dashboard}
      emptyMessage="Dashboard information is unavailable."
    >
      {dashboard && (
        <div className="admin-dashboard">
          <section aria-label="Platform statistics" className="admin-metric-grid">
            {metricLabels.map(({ key, label }) => (
              <article className="admin-metric-card" key={key}>
                <span>{label}</span>
                <strong>{dashboard.metrics[key].toLocaleString()}</strong>
              </article>
            ))}
            {dashboard.enrollmentTrackingAvailable && (
              <article className="admin-metric-card">
                <span>Total enrollments</span>
                <strong>
                  {dashboard.metrics.totalEnrollments.toLocaleString()}
                </strong>
              </article>
            )}
          </section>

          <section aria-labelledby="admin-queue-heading" className="admin-panel">
            <div className="admin-panel__heading">
              <div>
                <p className="eyebrow">Needs attention</p>
                <h2 id="admin-queue-heading">Pending approval queue</h2>
              </div>
              <Link to="/admin/applications">Review applications</Link>
            </div>
            {dashboard.pendingApplications.length === 0 &&
            dashboard.pendingCourses.length === 0 ? (
              <p>No pending approvals.</p>
            ) : (
              <ul className="admin-activity-list">
                {dashboard.pendingApplications.map((application) => (
                  <li key={`application-${application.id}`}>
                    <span>{application.kind} application from {application.applicant.fullName}</span>
                    <Link to="/admin/applications">Review</Link>
                  </li>
                ))}
                {dashboard.pendingCourses.map((course) => (
                  <li key={`course-${course.id}`}>
                    <span>Course review: {course.title}</span>
                    <Link to="/admin/courses">Review</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="admin-two-column">
            <section aria-labelledby="admin-recent-users" className="admin-panel">
              <div className="admin-panel__heading">
                <h2 id="admin-recent-users">Recently registered</h2>
                <Link to="/admin/users">View users</Link>
              </div>
              {dashboard.recentRegistrations.length === 0 ? (
                <p>No registered users yet.</p>
              ) : (
                <ul className="admin-activity-list">
                  {dashboard.recentRegistrations.map((user) => (
                    <li key={user.id}>
                      <span>{user.fullName}<small>{user.email}</small></span>
                      <time dateTime={user.createdAt}>
                        {new Date(user.createdAt).toLocaleDateString()}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="admin-recent-courses" className="admin-panel">
              <div className="admin-panel__heading">
                <h2 id="admin-recent-courses">Recently published</h2>
                <Link to="/admin/courses">View courses</Link>
              </div>
              {dashboard.recentlyPublishedCourses.length === 0 ? (
                <p>No published courses yet.</p>
              ) : (
                <ul className="admin-activity-list">
                  {dashboard.recentlyPublishedCourses.map((course) => (
                    <li key={course.id}>
                      <span>{course.title}<small>{course.owner.fullName}</small></span>
                      <span>{course.category}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="admin-two-column">
            <section aria-labelledby="admin-recent-applications" className="admin-panel">
              <div className="admin-panel__heading">
                <h2 id="admin-recent-applications">Recent applications</h2>
                <Link to="/admin/applications">Application history</Link>
              </div>
              {dashboard.recentApplications.length === 0 ? (
                <p>No applications have been submitted.</p>
              ) : (
                <ul className="admin-activity-list">
                  {dashboard.recentApplications.map((application) => (
                    <li key={application.id}>
                      <span>{application.kind} · {application.applicant.fullName}</span>
                      <span className="admin-status">{application.status.replace("_", " ")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="admin-recent-actions" className="admin-panel">
              <div className="admin-panel__heading">
                <h2 id="admin-recent-actions">Recent administrator actions</h2>
                <Link to="/admin/activity">Activity log</Link>
              </div>
              {dashboard.recentAdministrativeActions.length === 0 ? (
                <p>No administrative actions recorded yet.</p>
              ) : (
                <ul className="admin-activity-list">
                  {dashboard.recentAdministrativeActions.map((event) => (
                    <li key={event.id}>
                      <span>
                        {event.action.replaceAll(".", " ")}
                        <small>{event.actor?.fullName ?? event.actorLabel ?? "Operator"} · {event.targetType}</small>
                      </span>
                      <time dateTime={event.occurredAt}>
                        {new Date(event.occurredAt).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section aria-labelledby="admin-alert-heading" className="admin-panel">
            <div className="admin-panel__heading">
              <h2 id="admin-alert-heading">Platform alerts</h2>
            </div>
            {dashboard.alerts.length === 0 ? (
              <p>No active platform alerts.</p>
            ) : (
              <ul className="admin-alert-list">
                {dashboard.alerts.map((alert) => (
                  <li className={`admin-alert admin-alert--${alert.severity}`} key={alert.code}>
                    {alert.message}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </AdminSection>
  );
}

import { Link, Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { DashboardLayout } from "../components/DashboardUI";

const navigationItems = [
  { label: "Overview", to: "/dashboard" },
  { label: "Discover courses", to: "/courses" },
  { label: "My learning", to: "/dashboard/my-learning" },
  { label: "Physical classes", to: "/dashboard/classes" },
  { label: "Attendance", to: "/dashboard/attendance" },
  { label: "Certificates", to: "/dashboard/certificates" },
  { label: "Notifications", to: "/dashboard/notifications" },
  { label: "My profile", to: "/dashboard/profile" },
  { label: "Settings", to: "/dashboard/settings" }
] as const;

export function LearnerDashboardLayout() {
  const { account } = useAuth();

  if (!account || account.role !== "learner") {
    return <Navigate replace to="/login" />;
  }

  return (
    <DashboardLayout
      account={account}
      actions={
        <Link className="button button--primary" to="/courses">
          Explore courses
        </Link>
      }
      navigationItems={navigationItems}
      navigationLabel="Learner workspace navigation"
      title="Learner workspace"
    >
      <Outlet />
    </DashboardLayout>
  );
}

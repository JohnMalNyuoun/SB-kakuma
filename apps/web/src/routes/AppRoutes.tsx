import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { ProtectedAdminRoute } from "../components/ProtectedAdminRoute";
import { AdminLayout } from "../layouts/AdminLayout";
import { SiteLayout } from "../layouts/SiteLayout";
import { AboutPage } from "../pages/AboutPage";
import { AdminApplicationsPage } from "../pages/AdminApplicationsPage";
import { AdminActivityPage } from "../pages/AdminActivityPage";
import { AdminCoursesPage } from "../pages/AdminCoursesPage";
import { AdminInstitutionsPage } from "../pages/AdminInstitutionsPage";
import { AdminOverviewPage } from "../pages/AdminOverviewPage";
import { AdminSettingsPage } from "../pages/AdminSettingsPage";
import { AdminUsersPage } from "../pages/AdminUsersPage";
import { ApplicationsPage } from "../pages/ApplicationsPage";
import { CourseCataloguePage } from "../pages/CourseCataloguePage";
import { CourseDetailsPage } from "../pages/CourseDetailsPage";
import { EmailVerificationPage } from "../pages/EmailVerificationPage";
import { HomePage } from "../pages/HomePage";
import { LearnerDashboardPage } from "../pages/LearnerDashboardPage";
import { LearnerDashboardLayout } from "../layouts/LearnerDashboardLayout";
import { LearnerMyLearningPage } from "../pages/LearnerMyLearningPage";
import { LearnerClassroomPage } from "../pages/LearnerClassroomPage";
import { LearnerAttendancePage, LearnerClassesPage } from "../pages/LearnerClassesPage";
import {
  CertificateVerificationPage,
  LearnerCertificatesPage
} from "../pages/LearnerCertificatesPage";
import { LearnerNotificationsPage } from "../pages/LearnerNotificationsPage";
import { LearnerProfilePage } from "../pages/LearnerProfilePage";
import { LearnerSettingsPage } from "../pages/LearnerSettingsPage";
import { LearningOpportunitiesPage } from "../pages/LearningOpportunitiesPage";
import { LoginPage } from "../pages/LoginPage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { RegisterPage } from "../pages/RegisterPage";
import { ProtectedLearnerRoute } from "../components/ProtectedLearnerRoute";
import { RoleDashboardPage } from "../pages/RoleDashboardPage";

function LearnerClassroomRoute() {
  const { courseId } = useParams();
  return <LearnerClassroomPage key={courseId} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="admin"
        element={
          <ProtectedAdminRoute>
            <AdminLayout />
          </ProtectedAdminRoute>
        }
      >
        <Route index element={<AdminOverviewPage />} />
        <Route path="applications" element={<AdminApplicationsPage />} />
        <Route path="courses" element={<AdminCoursesPage />} />
        <Route path="users" element={<AdminUsersPage />} />
        <Route path="institutions" element={<AdminInstitutionsPage />} />
        <Route path="activity" element={<AdminActivityPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
      </Route>
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />
        <Route path="about" element={<AboutPage />} />
        <Route
          path="learning-opportunities"
          element={<LearningOpportunitiesPage />}
        />
        <Route
          path="courses"
          element={
            <ProtectedLearnerRoute
              allowedRoles={[
                "learner",
                "instructor",
                "institution_admin",
                "platform_admin"
              ]}
            >
              <CourseCataloguePage />
            </ProtectedLearnerRoute>
          }
        />
        <Route
          path="courses/:courseId"
          element={
            <ProtectedLearnerRoute
              allowedRoles={[
                "learner",
                "instructor",
                "institution_admin",
                "platform_admin"
              ]}
            >
              <CourseDetailsPage />
            </ProtectedLearnerRoute>
          }
        />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="verify-email" element={<EmailVerificationPage />} />
        <Route
          path="certificates/verify/:verificationId"
          element={<CertificateVerificationPage />}
        />
        <Route
          path="applications"
          element={
            <ProtectedLearnerRoute
              allowedRoles={[
                "learner",
                "instructor",
                "institution_admin",
                "platform_admin"
              ]}
            >
              <ApplicationsPage />
            </ProtectedLearnerRoute>
          }
        />
        <Route
          path="dashboard"
          element={
            <ProtectedLearnerRoute>
              <LearnerDashboardLayout />
            </ProtectedLearnerRoute>
          }
        >
          <Route index element={<LearnerDashboardPage />} />
          <Route path="my-learning" element={<LearnerMyLearningPage />} />
          <Route path="courses/:courseId" element={<LearnerClassroomRoute />} />
          <Route path="classes" element={<LearnerClassesPage />} />
          <Route path="attendance" element={<LearnerAttendancePage />} />
          <Route path="certificates" element={<LearnerCertificatesPage />} />
          <Route path="notifications" element={<LearnerNotificationsPage />} />
          <Route path="profile" element={<LearnerProfilePage />} />
          <Route path="settings" element={<LearnerSettingsPage />} />
        </Route>
        <Route
          path="learner/dashboard"
          element={<Navigate replace to="/dashboard" />}
        />
        <Route
          path="instructor"
          element={
            <ProtectedLearnerRoute allowedRoles={["instructor"]}>
              <RoleDashboardPage role="instructor" />
            </ProtectedLearnerRoute>
          }
        />
        <Route
          path="instructor/dashboard"
          element={<Navigate replace to="/instructor" />}
        />
        <Route
          path="institution"
          element={
            <ProtectedLearnerRoute allowedRoles={["institution_admin"]}>
              <RoleDashboardPage role="institution_admin" />
            </ProtectedLearnerRoute>
          }
        />
        <Route
          path="institution/dashboard"
          element={<Navigate replace to="/institution" />}
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

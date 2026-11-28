import type { ReactNode } from "react";
import type { AccountRole } from "@skillbridge/shared";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth/useAuth";

export function ProtectedLearnerRoute({
  children,
  allowedRoles = ["learner"]
}: {
  children: ReactNode;
  allowedRoles?: readonly AccountRole[];
}) {
  const { account, status, logout } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <main className="auth-page">
        <p className="auth-status" role="status">
          Checking your account…
        </p>
      </main>
    );
  }

  if (status !== "authenticated" || !account) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  if (!allowedRoles.includes(account.role)) {
    return (
      <main className="auth-page">
        <section className="auth-card" aria-labelledby="workspace-denied-title">
          <h1 id="workspace-denied-title">Workspace unavailable</h1>
          <p>
            This workspace is not available to your account.
          </p>
          <button className="button button--primary" onClick={logout} type="button">
            Log out
          </button>
        </section>
      </main>
    );
  }

  return children;
}

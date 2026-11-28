import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth/useAuth";

export function ProtectedAdminRoute({ children }: { children: ReactNode }) {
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

  if (account.role !== "platform_admin" || account.status !== "active") {
    return (
      <main className="auth-page">
        <section className="auth-card" aria-labelledby="admin-denied-title">
          <h1 id="admin-denied-title">Platform administration unavailable</h1>
          <p>This workspace is not available to your account.</p>
          <button className="button button--primary" onClick={logout} type="button">
            Log out
          </button>
        </section>
      </main>
    );
  }

  return children;
}

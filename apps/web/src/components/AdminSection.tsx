import type { ReactNode } from "react";

export function AdminSection({
  title,
  description,
  loading,
  error,
  empty,
  emptyMessage,
  children
}: {
  title: string;
  description: string;
  loading: boolean;
  error: string;
  empty: boolean;
  emptyMessage: string;
  children: ReactNode;
}) {
  return (
    <main className="admin-content">
      <header className="admin-page-heading">
        <p className="eyebrow">Platform administration</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      {error && (
        <p className="auth-message auth-message--error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className="admin-state" role="status">Loading {title.toLowerCase()}…</p>
      ) : empty ? (
        <p className="admin-state">{emptyMessage}</p>
      ) : (
        children
      )}
    </main>
  );
}

export function AdminPagination({
  page,
  totalPages,
  onChange
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="admin-pagination" aria-label="Pagination">
      <button
        className="button button--secondary"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        type="button"
      >
        Previous
      </button>
      <span aria-live="polite">Page {page} of {totalPages}</span>
      <button
        className="button button--secondary"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        type="button"
      >
        Next
      </button>
    </nav>
  );
}

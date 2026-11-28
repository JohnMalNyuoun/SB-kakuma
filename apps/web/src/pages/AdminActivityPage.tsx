import { useEffect, useState } from "react";
import type {
  AdminActivityRecord,
  PaginatedResponse
} from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { AdminPagination, AdminSection } from "../components/AdminSection";
import { listAdminActivity } from "../services/adminApi";
import { getAdminErrorMessage } from "../services/adminErrors";

const pageSize = 25;

export function AdminActivityPage() {
  const { accessToken, logout } = useAuth();
  const [pageData, setPageData] =
    useState<PaginatedResponse<AdminActivityRecord> | null>(null);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [action, setAction] = useState("");
  const [actionInput, setActionInput] = useState("");
  const [targetType, setTargetType] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!accessToken) {
      setLoading(false);
      setError("Your administrator session is unavailable. Sign in again.");
      return;
    }
    setLoading(true);
    setError("");
    void listAdminActivity({
      ...(search ? { search } : {}),
      ...(action ? { action } : {}),
      ...(targetType ? { targetType } : {}),
      page,
      pageSize
    }, { accessToken, onUnauthorized: logout })
      .then((result) => {
        if (active) setPageData(result);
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
  }, [accessToken, action, logout, page, search, targetType]);

  const events = pageData?.items ?? [];
  return (
    <AdminSection
      title="Activity and audit log"
      description="Search paginated administrative actions with actor, target, time and recorded reason."
      loading={loading}
      error={error}
      empty={events.length === 0}
      emptyMessage="No administrative events match these filters."
    >
      <div className="admin-filter-bar">
        <label className="admin-filter">
          Target type
          <select
            onChange={(event) => {
              setTargetType(event.currentTarget.value);
              setPage(1);
            }}
            value={targetType}
          >
            <option value="">All targets</option>
            <option value="account">Account</option>
            <option value="application">Application</option>
            <option value="course">Course</option>
            <option value="institution">Institution</option>
            <option value="membership">Membership</option>
            <option value="platform_settings">Platform settings</option>
          </select>
        </label>
        <form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setAction(actionInput.trim());
            setSearch(searchInput.trim());
            setPage(1);
          }}
        >
          <label className="admin-filter">
            Action type
            <input
              maxLength={100}
              onChange={(event) => setActionInput(event.currentTarget.value)}
              placeholder="e.g. course.published"
              value={actionInput}
            />
          </label>
          <label className="admin-filter">
            Search activity
            <input
              maxLength={80}
              onChange={(event) => setSearchInput(event.currentTarget.value)}
              placeholder="Action, target or reason"
              value={searchInput}
            />
          </label>
          <button className="button button--secondary" type="submit">Apply filters</button>
        </form>
      </div>
      <ol className="admin-record-list">
        {events.map((event) => (
          <li className="admin-record-card" key={event.id}>
            <div className="admin-record-card__heading">
              <div>
                <p className="eyebrow">{event.targetType} · {event.targetId}</p>
                <h2>{event.action.replace(/\./g, " ")}</h2>
                <p>
                  {event.actor?.fullName ?? event.actorLabel ?? "Operator"}
                </p>
              </div>
              <time dateTime={event.occurredAt}>
                {new Date(event.occurredAt).toLocaleString()}
              </time>
            </div>
            {event.reason && <p><strong>Reason:</strong> {event.reason}</p>}
          </li>
        ))}
      </ol>
      {pageData && (
        <AdminPagination
          page={page}
          totalPages={pageData.pagination.totalPages}
          onChange={setPage}
        />
      )}
    </AdminSection>
  );
}

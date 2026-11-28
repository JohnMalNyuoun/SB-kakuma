import { useEffect, useState } from "react";
import type {
  AccountRole,
  AccountStatus,
  AdminUserRecord,
  PaginatedResponse
} from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { AdminPagination, AdminSection } from "../components/AdminSection";
import { changeAdminUserStatus, listAdminUsers } from "../services/adminApi";
import { getAdminErrorMessage } from "../services/adminErrors";

const pageSize = 25;

export function AdminUsersPage() {
  const { account, accessToken, logout } = useAuth();
  const [pageData, setPageData] =
    useState<PaginatedResponse<AdminUserRecord> | null>(null);
  const [role, setRole] = useState<AccountRole | "">("");
  const [status, setStatus] = useState<AccountStatus | "">("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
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
    void listAdminUsers({
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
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
  }, [accessToken, logout, page, reload, role, search, status]);

  async function changeStatus(user: AdminUserRecord) {
    if (!accessToken || busyId) return;
    const nextStatus = user.status === "active" ? "suspended" : "active";
    const reason = reasons[user.id]?.trim() ?? "";
    if (reason.length < 10) return;
    setBusyId(user.id);
    setError("");
    try {
      await changeAdminUserStatus(user.id, { status: nextStatus, reason }, {
        accessToken,
        onUnauthorized: logout
      });
      setReload((value) => value + 1);
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    } finally {
      setBusyId(null);
    }
  }

  const users = pageData?.items ?? [];
  return (
    <AdminSection
      title="Users"
      description="Search accounts, inspect public profile and status information, and suspend or reactivate eligible accounts."
      loading={loading}
      error={error}
      empty={users.length === 0}
      emptyMessage="No users match these filters."
    >
      <div className="admin-filter-bar">
        <label className="admin-filter">
          Role
          <select
            onChange={(event) => {
              setRole(event.currentTarget.value as AccountRole | "");
              setPage(1);
            }}
            value={role}
          >
            <option value="">All roles</option>
            <option value="learner">Learner</option>
            <option value="instructor">Instructor</option>
            <option value="institution_admin">Institution administrator</option>
            <option value="platform_admin">Platform administrator</option>
          </select>
        </label>
        <label className="admin-filter">
          Status
          <select
            onChange={(event) => {
              setStatus(event.currentTarget.value as AccountStatus | "");
              setPage(1);
            }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="pending_verification">Pending</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="disabled">Disabled</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(searchInput.trim());
            setPage(1);
          }}
        >
          <label className="admin-filter">
            Search users
            <input
              maxLength={80}
              onChange={(event) => setSearchInput(event.currentTarget.value)}
              placeholder="Name or email"
              value={searchInput}
            />
          </label>
          <button className="button button--secondary" type="submit">Search</button>
        </form>
      </div>
      <div className="admin-record-list">
        {users.map((user) => {
          const canChangeStatus =
            user.id !== account?.id &&
            (user.status === "active" || user.status === "suspended");
          return (
            <article className="admin-record-card" key={user.id}>
              <div className="admin-record-card__heading">
                <div>
                  <p className="eyebrow">{user.role.replace("_", " ")}</p>
                  <h2>{user.fullName}</h2>
                  <p>{user.email}</p>
                </div>
                <span className={`admin-status admin-status--${user.status}`}>
                  {user.status === "pending_verification"
                    ? "pending"
                    : user.status.replace("_", " ")}
                </span>
              </div>
              <p className="admin-metadata">
                Registered {new Date(user.createdAt).toLocaleString()}
              </p>
              {canChangeStatus ? (
                <div className="admin-review-actions">
                  <label className="admin-filter">
                    Reason (at least 10 characters)
                    <textarea
                      maxLength={1000}
                      onChange={(event) =>
                        setReasons((current) => ({
                          ...current,
                          [user.id]: event.currentTarget.value
                        }))
                      }
                      value={reasons[user.id] ?? ""}
                    />
                  </label>
                  <button
                    className={
                      user.status === "active"
                        ? "button button--danger"
                        : "button button--primary"
                    }
                    disabled={
                      busyId !== null ||
                      (reasons[user.id] ?? "").trim().length < 10
                    }
                    onClick={() => void changeStatus(user)}
                    type="button"
                  >
                    {busyId === user.id
                      ? "Saving…"
                      : user.status === "active"
                        ? user.role === "platform_admin"
                          ? "Suspend Platform Admin"
                          : "Suspend account"
                        : user.role === "platform_admin"
                          ? "Reactivate Platform Admin"
                          : "Reactivate account"}
                  </button>
                </div>
              ) : user.role === "platform_admin" ? (
                <p className="admin-metadata">
                  {user.id === account?.id
                    ? "You cannot change your own Platform Admin status."
                    : "Another active Platform Admin must authorize this change. The last active administrator cannot be suspended."}
                </p>
              ) : null}
            </article>
          );
        })}
      </div>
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

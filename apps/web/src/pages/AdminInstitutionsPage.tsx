import { useEffect, useState } from "react";
import {
  INSTITUTION_SCOPED_PERMISSIONS,
  type AdminInstitutionDetail,
  type AdminInstitutionRecord,
  type InstitutionStatus,
  type InstitutionScopedPermission,
  type PaginatedResponse
} from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { AdminPagination, AdminSection } from "../components/AdminSection";
import {
  changeAdminInstitutionStatus,
  changeInstitutionMembershipPermissions,
  getAdminInstitution,
  listAdminInstitutions
} from "../services/adminApi";
import { getAdminErrorMessage } from "../services/adminErrors";

const pageSize = 20;

export function AdminInstitutionsPage() {
  const { accessToken, logout } = useAuth();
  const [pageData, setPageData] =
    useState<PaginatedResponse<AdminInstitutionRecord> | null>(null);
  const [status, setStatus] = useState<InstitutionStatus | "">("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [details, setDetails] = useState<Record<string, AdminInstitutionDetail>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [membershipReasons, setMembershipReasons] = useState<Record<string, string>>({});
  const [membershipPermissions, setMembershipPermissions] =
    useState<Record<string, InstitutionScopedPermission[]>>({});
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
    void listAdminInstitutions({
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
  }, [accessToken, logout, page, reload, search, status]);

  async function loadDetail(id: string) {
    if (!accessToken) return;
    try {
      const detail = await getAdminInstitution(id, {
        accessToken,
        onUnauthorized: logout
      });
      setDetails((current) => ({ ...current, [id]: detail }));
      setMembershipPermissions((current) => {
        const next = { ...current };
        for (const membership of detail.memberships.items) {
          next[membership.id] = membership.permissions;
        }
        return next;
      });
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    }
  }

  async function loadMembershipPage(institutionId: string, membershipPage: number) {
    if (!accessToken) return;
    try {
      const detail = await getAdminInstitution(
        institutionId,
        { accessToken, onUnauthorized: logout },
        { page: membershipPage, pageSize }
      );
      setDetails((current) => ({ ...current, [institutionId]: detail }));
      setMembershipPermissions((current) => {
        const next = { ...current };
        for (const membership of detail.memberships.items) {
          next[membership.id] = membership.permissions;
        }
        return next;
      });
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    }
  }

  async function changeStatus(institution: AdminInstitutionRecord) {
    if (!accessToken || busyId) return;
    const reason = reasons[institution.id]?.trim() ?? "";
    if (reason.length < 10) return;
    const nextStatus =
      institution.status === "approved" ? "suspended" : "approved";
    setBusyId(institution.id);
    setError("");
    try {
      const detail = await changeAdminInstitutionStatus(
        institution.id,
        { status: nextStatus, reason },
        { accessToken, onUnauthorized: logout }
      );
      setDetails((current) => ({ ...current, [institution.id]: detail }));
      setReload((value) => value + 1);
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    } finally {
      setBusyId(null);
    }
  }

  async function savePermissions(
    institutionId: string,
    membershipId: string
  ) {
    if (!accessToken || busyId) return;
    const reason = membershipReasons[membershipId]?.trim() ?? "";
    if (reason.length < 10) return;
    setBusyId(membershipId);
    setError("");
    try {
      await changeInstitutionMembershipPermissions(
        institutionId,
        membershipId,
        {
          permissions: membershipPermissions[membershipId] ?? [],
          reason
        },
        { accessToken, onUnauthorized: logout }
      );
      await loadMembershipPage(
        institutionId,
        details[institutionId]?.memberships.pagination.page ?? 1
      );
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    } finally {
      setBusyId(null);
    }
  }

  const institutions = pageData?.items ?? [];
  return (
    <AdminSection
      title="Institutions"
      description="Inspect institution status, memberships and institution-scoped permissions."
      loading={loading}
      error={error}
      empty={institutions.length === 0}
      emptyMessage="No institutions match these filters."
    >
      <div className="admin-filter-bar">
        <label className="admin-filter">
          Status
          <select
            onChange={(event) => {
              setStatus(event.currentTarget.value as InstitutionStatus | "");
              setPage(1);
            }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="pending_review">Pending review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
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
            Search institutions
            <input
              maxLength={80}
              onChange={(event) => setSearchInput(event.currentTarget.value)}
              placeholder="Institution name"
              value={searchInput}
            />
          </label>
          <button className="button button--secondary" type="submit">Search</button>
        </form>
      </div>
      <div className="admin-record-list">
        {institutions.map((institution) => {
          const detail = details[institution.id];
          return (
            <article className="admin-record-card" key={institution.id}>
              <div className="admin-record-card__heading">
                <div>
                  <p className="eyebrow">Institution</p>
                  <h2>{institution.displayName}</h2>
                  <p>{institution.memberCount} membership records</p>
                </div>
                <span className={`admin-status admin-status--${institution.status}`}>
                  {institution.status.replace("_", " ")}
                </span>
              </div>
              <p className="admin-metadata">
                Registered {new Date(institution.createdAt).toLocaleString()}
              </p>
              <button
                className="button button--secondary"
                onClick={() => void loadDetail(institution.id)}
                type="button"
              >
                {detail ? "Refresh institution details" : "View memberships"}
              </button>
              {detail && (
                <section className="admin-memberships" aria-label={`${institution.displayName} memberships`}>
                  <h3>Associated administrators and instructors</h3>
                  {detail.memberships.items.length === 0 ? (
                    <p>No membership records are associated with this institution.</p>
                  ) : (
                    detail.memberships.items.map((membership) => {
                      const selected =
                        membershipPermissions[membership.id] ??
                        membership.permissions;
                      return (
                        <article className="admin-membership" key={membership.id}>
                          <div>
                            <strong>{membership.account.fullName}</strong>
                            <span>{membership.account.email}</span>
                            <span>{membership.account.role.replace("_", " ")} · {membership.status}</span>
                          </div>
                          <fieldset>
                            <legend>Institution-scoped permissions</legend>
                            <div className="admin-permission-grid">
                              {INSTITUTION_SCOPED_PERMISSIONS.map((permission) => (
                                <label key={permission}>
                                  <input
                                    checked={selected.includes(permission)}
                                    onChange={(event) =>
                                      setMembershipPermissions((current) => ({
                                        ...current,
                                        [membership.id]: event.currentTarget.checked
                                          ? [...selected, permission]
                                          : selected.filter((item) => item !== permission)
                                      }))
                                    }
                                    type="checkbox"
                                  />
                                  {permission}
                                </label>
                              ))}
                            </div>
                          </fieldset>
                          <label className="admin-filter">
                            Permission change reason
                            <textarea
                              maxLength={1000}
                              onChange={(event) =>
                                setMembershipReasons((current) => ({
                                  ...current,
                                  [membership.id]: event.currentTarget.value
                                }))
                              }
                              value={membershipReasons[membership.id] ?? ""}
                            />
                          </label>
                          <button
                            className="button button--secondary"
                            disabled={
                              busyId !== null ||
                              (membershipReasons[membership.id] ?? "").trim().length < 10
                            }
                            onClick={() => void savePermissions(institution.id, membership.id)}
                            type="button"
                          >
                            Save permissions
                          </button>
                        </article>
                      );
                    })
                  )}
                  {detail.memberships.pagination.totalPages > 1 && (
                    <AdminPagination
                      page={detail.memberships.pagination.page}
                      totalPages={detail.memberships.pagination.totalPages}
                      onChange={(membershipPage) =>
                        void loadMembershipPage(institution.id, membershipPage)
                      }
                    />
                  )}
                </section>
              )}
              {(institution.status === "approved" || institution.status === "suspended") && (
                <div className="admin-review-actions">
                  <label className="admin-filter">
                    Status change reason (at least 10 characters)
                    <textarea
                      maxLength={1000}
                      onChange={(event) =>
                        setReasons((current) => ({
                          ...current,
                          [institution.id]: event.currentTarget.value
                        }))
                      }
                      value={reasons[institution.id] ?? ""}
                    />
                  </label>
                  <button
                    className={
                      institution.status === "approved"
                        ? "button button--danger"
                        : "button button--primary"
                    }
                    disabled={
                      busyId !== null ||
                      (reasons[institution.id] ?? "").trim().length < 10
                    }
                    onClick={() => void changeStatus(institution)}
                    type="button"
                  >
                    {institution.status === "approved" ? "Suspend institution" : "Reactivate institution"}
                  </button>
                </div>
              )}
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

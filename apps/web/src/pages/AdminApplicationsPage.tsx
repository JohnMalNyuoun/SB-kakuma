import { useEffect, useState } from "react";
import type {
  AdminApplicationDetail,
  AdminApplicationListRecord,
  ApplicationKind,
  ApplicationStatus,
  PaginatedResponse
} from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { AdminPagination, AdminSection } from "../components/AdminSection";
import {
  decideAdminApplication,
  getAdminApplication,
  listAdminApplications
} from "../services/adminApi";
import { getAdminErrorMessage } from "../services/adminErrors";

const pageSize = 20;

export function AdminApplicationsPage() {
  const { accessToken, logout } = useAuth();
  const [pageData, setPageData] =
    useState<PaginatedResponse<AdminApplicationListRecord> | null>(null);
  const [kind, setKind] = useState<ApplicationKind | "">("");
  const [status, setStatus] = useState<ApplicationStatus | "">("pending_review");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, AdminApplicationDetail>>({});

  useEffect(() => {
    let active = true;
    if (!accessToken) {
      setLoading(false);
      setError("Your administrator session is unavailable. Sign in again.");
      return;
    }
    setLoading(true);
    setError("");
    void listAdminApplications({
      ...(kind ? { kind } : {}),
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
  }, [accessToken, kind, logout, page, reload, search, status]);

  async function decide(
    applicationId: string,
    decision: "approve" | "reject"
  ) {
    if (!accessToken || busyId) return;
    const body = decision === "approve"
      ? { decision }
      : { decision, rejectionReason: rejectionReasons[applicationId] ?? "" };
    setBusyId(applicationId);
    setError("");
    try {
      await decideAdminApplication(applicationId, body, {
        accessToken,
        onUnauthorized: logout
      });
      setDetails((current) => {
        const next = { ...current };
        delete next[applicationId];
        return next;
      });
      setReload((value) => value + 1);
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    } finally {
      setBusyId(null);
    }
  }

  async function toggleReviewHistory(applicationId: string) {
    if (detailId === applicationId) {
      setDetailId(null);
      return;
    }
    setDetailId(applicationId);
    if (!accessToken || details[applicationId]) return;

    setDetailLoadingId(applicationId);
    setError("");
    try {
      const detail = await getAdminApplication(applicationId, {
        accessToken,
        onUnauthorized: logout
      });
      setDetails((current) => ({ ...current, [applicationId]: detail }));
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    } finally {
      setDetailLoadingId(null);
    }
  }

  const applications = pageData?.items ?? [];
  return (
    <AdminSection
      title="Applications"
      description="Review instructor and institution applications, decisions and reviewer history."
      loading={loading}
      error={error}
      empty={applications.length === 0}
      emptyMessage="No applications match these filters."
    >
      <div className="admin-filter-bar">
        <label className="admin-filter">
          Type
          <select
            onChange={(event) => {
              setKind(event.currentTarget.value as ApplicationKind | "");
              setPage(1);
            }}
            value={kind}
          >
            <option value="">All types</option>
            <option value="instructor">Instructor</option>
            <option value="institution">Institution</option>
          </select>
        </label>
        <label className="admin-filter">
          Status
          <select
            onChange={(event) => {
              setStatus(event.currentTarget.value as ApplicationStatus | "");
              setPage(1);
            }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="pending_review">Pending review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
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
            Search applications
            <input
              maxLength={80}
              onChange={(event) => setSearchInput(event.currentTarget.value)}
              placeholder="Applicant or application details"
              value={searchInput}
            />
          </label>
          <button className="button button--secondary" type="submit">Search</button>
        </form>
      </div>
      <div className="admin-record-list">
        {applications.map((application) => (
          <article className="admin-record-card" key={application.id}>
            <div className="admin-record-card__heading">
              <div>
                <p className="eyebrow">{application.kind} application</p>
                <h2>{application.applicant.fullName}</h2>
                <p>{application.applicant.email}</p>
              </div>
              <span className={`admin-status admin-status--${application.status}`}>
                {application.status.replace("_", " ")}
              </span>
            </div>
            {application.professionalSummary && <p>{application.professionalSummary}</p>}
            {application.expertise && <p><strong>Expertise:</strong> {application.expertise.join(", ")}</p>}
            {application.qualifications && <p><strong>Qualifications:</strong> {application.qualifications}</p>}
            {application.legalName && <p><strong>Legal name:</strong> {application.legalName}</p>}
            {application.website && <p><strong>Website:</strong> {application.website}</p>}
            {application.location && <p><strong>Location:</strong> {application.location}</p>}
            {application.registrationIdentifier && <p><strong>Registration:</strong> {application.registrationIdentifier}</p>}
            <p className="admin-metadata">
              Submitted {new Date(application.createdAt).toLocaleString()}
              {application.decidedAt && ` · Reviewed ${new Date(application.decidedAt).toLocaleString()}`}
              {application.reviewer && ` by ${application.reviewer.fullName}`}
            </p>
            {application.rejectionReason && (
              <p><strong>Rejection reason:</strong> {application.rejectionReason}</p>
            )}
            <button
              className="button button--secondary"
              onClick={() => void toggleReviewHistory(application.id)}
              type="button"
            >
              {detailId === application.id ? "Hide review history" : "Review history"}
            </button>
            {detailId === application.id && (
              <div className="admin-review-history" aria-live="polite">
                {detailLoadingId === application.id && <p>Loading review history…</p>}
                {!detailLoadingId && details[application.id]?.reviewHistory.length === 0 && (
                  <p>No administrative decisions have been recorded.</p>
                )}
                {details[application.id]?.reviewHistory.map((event) => (
                  <p key={event.id}>
                    <strong>{event.action.replace(/\./g, " ")}</strong>
                    {" · "}
                    {event.actor?.fullName ?? event.actorLabel ?? "Administrator"}
                    {" · "}
                    {new Date(event.occurredAt).toLocaleString()}
                    {event.reason && ` · ${event.reason}`}
                  </p>
                ))}
              </div>
            )}
            {application.status === "pending_review" && (
              <div className="admin-review-actions">
                <label className="admin-filter">
                  Rejection reason (required to reject)
                  <textarea
                    maxLength={1000}
                    onChange={(event) =>
                      setRejectionReasons((current) => ({
                        ...current,
                        [application.id]: event.currentTarget.value
                      }))
                    }
                    value={rejectionReasons[application.id] ?? ""}
                  />
                </label>
                <div className="application-actions">
                  <button
                    className="button button--primary"
                    disabled={busyId !== null}
                    onClick={() => void decide(application.id, "approve")}
                    type="button"
                  >
                    {busyId === application.id ? "Saving…" : "Approve"}
                  </button>
                  <button
                    className="button button--secondary"
                    disabled={busyId !== null || !(rejectionReasons[application.id] ?? "").trim()}
                    onClick={() => void decide(application.id, "reject")}
                    type="button"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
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

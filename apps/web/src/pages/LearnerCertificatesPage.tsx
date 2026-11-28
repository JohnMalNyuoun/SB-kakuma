import type { CertificateRecord } from "@skillbridge/shared";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { ApiClientError } from "../services/apiClient";
import { fetchCertificates, verifyCertificate } from "../services/learnerApi";

export function LearnerCertificatesPage() {
  const { accessToken, logout } = useAuth();
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void fetchCertificates(accessToken, logout)
      .then((records) => {
        if (active) setCertificates(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "Your certificates could not be loaded."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, logout]);

  return (
    <section className="learner-workspace-content" aria-labelledby="learner-certificates-title">
      <p className="eyebrow">Achievements</p>
      <h2 id="learner-certificates-title">Certificates</h2>
      <p>Certificates are issued after all lessons in a course with published curriculum are completed.</p>
      {loading && <p role="status">Loading your certificates…</p>}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      {!loading && !errorMessage && certificates.length === 0 && (
        <div className="course-empty-state">
          <h3>No certificates yet</h3>
          <p>Complete every lesson in an eligible course to earn its certificate.</p>
        </div>
      )}
      {!loading && certificates.length > 0 && (
        <ul className="learner-class-list">
          {certificates.map((certificate) => (
            <li className="learner-panel" key={certificate.id}>
              <p className="eyebrow">Issued {new Date(certificate.issuedAt).toLocaleDateString()}</p>
              <h3>{certificate.courseTitle}</h3>
              <p>Certificate awarded to {certificate.learnerName}</p>
              <Link to={`/certificates/verify/${encodeURIComponent(certificate.verificationId)}`}>
                View certificate verification
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CertificateVerificationPage() {
  const { verificationId } = useParams();
  const [result, setResult] = useState<{
    verificationId: string;
    certificate?: CertificateRecord;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!verificationId) return;
    let active = true;
    void verifyCertificate(verificationId)
      .then((certificate) => {
        if (active) setResult({ verificationId, certificate });
      })
      .catch((error: unknown) => {
        if (active) {
          setResult({
            verificationId,
            error: error instanceof ApiClientError && error.code === "NOT_FOUND"
              ? "No certificate matches this verification identifier."
              : error instanceof ApiClientError
                ? error.message
                : "Certificate verification is unavailable."
          });
        }
      });
    return () => {
      active = false;
    };
  }, [verificationId]);

  const current = verificationId && result?.verificationId === verificationId ? result : null;
  return (
    <main className="course-details-section">
      <div className="container narrow">
        <section className="course-details" aria-labelledby="certificate-verification-title">
          <p className="eyebrow">SkillBridge certificate service</p>
          <h1 id="certificate-verification-title">Certificate verification</h1>
          {!current && <p role="status">Checking certificate…</p>}
          {current?.error && <p className="auth-message auth-message--error" role="alert">{current.error}</p>}
          {current?.certificate && (
            <div className="certificate-verification-card">
              <p>This certificate is valid.</p>
              <h2>{current.certificate.courseTitle}</h2>
              <p>Awarded to {current.certificate.learnerName}</p>
              <p>Issued {new Date(current.certificate.issuedAt).toLocaleDateString()}</p>
              <p>Verification ID: <code>{current.certificate.verificationId}</code></p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

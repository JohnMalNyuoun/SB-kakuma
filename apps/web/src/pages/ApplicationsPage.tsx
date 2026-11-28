import { useEffect, useState, type FormEvent } from "react";
import type {
  ApplicationKind,
  ApplicationStatusRecord,
  InstitutionApplicationRequest,
  InstitutionWorkspaceRecord,
  InstructorApplicationRequest
} from "@skillbridge/shared";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import {
  clearRegistrationApplicationDraft,
  readRegistrationApplicationDraft
} from "../auth/registrationApplicationDraft";
import { ApiClientError, apiRequest } from "../services/apiClient";

function applicationMessage(error: unknown): string {
  return error instanceof ApiClientError
    ? error.message
    : "The request could not be completed. Please try again.";
}

export function ApplicationsPage() {
  const { account, accessToken, logout } = useAuth();
  const navigate = useNavigate();
  const [registrationDraft] = useState(readRegistrationApplicationDraft);
  const [kind, setKind] = useState<ApplicationKind>(
    registrationDraft?.kind ?? "instructor"
  );
  const [professionalSummary, setProfessionalSummary] = useState(
    registrationDraft?.kind === "instructor"
      ? registrationDraft.input.professionalSummary
      : ""
  );
  const [expertise, setExpertise] = useState(
    registrationDraft?.kind === "instructor"
      ? registrationDraft.input.expertise.join(", ")
      : ""
  );
  const [qualifications, setQualifications] = useState(
    registrationDraft?.kind === "instructor"
      ? registrationDraft.input.qualifications
      : ""
  );
  const [teachingExperience, setTeachingExperience] = useState(
    registrationDraft?.kind === "instructor"
      ? registrationDraft.input.teachingExperience ?? ""
      : ""
  );
  const [legalName, setLegalName] = useState(
    registrationDraft?.kind === "institution"
      ? registrationDraft.input.legalName
      : ""
  );
  const [website, setWebsite] = useState(
    registrationDraft?.kind === "institution"
      ? registrationDraft.input.website
      : ""
  );
  const [location, setLocation] = useState(
    registrationDraft?.kind === "institution"
      ? registrationDraft.input.location
      : ""
  );
  const [registrationIdentifier, setRegistrationIdentifier] = useState(
    registrationDraft?.kind === "institution"
      ? registrationDraft.input.registrationIdentifier
      : ""
  );
  const [institutionType, setInstitutionType] = useState(
    registrationDraft?.kind === "institution"
      ? registrationDraft.input.institutionType ?? ""
      : ""
  );
  const [institutionDescription, setInstitutionDescription] = useState(
    registrationDraft?.kind === "institution"
      ? registrationDraft.input.description ?? ""
      : ""
  );
  const [contactPhone, setContactPhone] = useState(
    registrationDraft?.kind === "institution"
      ? registrationDraft.input.contactPhone ?? ""
      : ""
  );
  const [submissionError, setSubmissionError] = useState("");
  const [loadedApplications, setLoadedApplications] = useState<{
    accessToken: string;
    records: ApplicationStatusRecord[];
  } | null>(null);
  const [applicationLoadError, setApplicationLoadError] = useState<{
    accessToken: string;
    message: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const canLoadApplications = Boolean(accessToken);
  const applications =
    loadedApplications?.accessToken === accessToken
      ? loadedApplications.records
      : [];
  const loadError =
    applicationLoadError?.accessToken === accessToken
      ? applicationLoadError.message
      : "";
  const errorMessage = submissionError || loadError;
  const isLoading =
    canLoadApplications &&
    loadedApplications?.accessToken !== accessToken &&
    applicationLoadError?.accessToken !== accessToken;

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let active = true;
    void apiRequest<ApplicationStatusRecord[]>("/applications/me", {
      accessToken,
      onUnauthorized: logout
    })
      .then((records) => {
        if (active) {
          setLoadedApplications({ accessToken, records });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setApplicationLoadError({
            accessToken,
            message: applicationMessage(error)
          });
        }
      });

    return () => {
      active = false;
    };
  }, [accessToken, logout]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setSubmissionError("");
    try {
      const input: InstructorApplicationRequest | InstitutionApplicationRequest =
        kind === "instructor"
          ? {
              professionalSummary,
              expertise: expertise
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean),
              qualifications,
              ...(teachingExperience.trim()
                ? { teachingExperience: teachingExperience.trim() }
                : {})
            }
          : {
              legalName,
              website,
              location,
              registrationIdentifier,
              ...(institutionType ? { institutionType } : {}),
              ...(institutionDescription
                ? { description: institutionDescription }
                : {}),
              ...(contactPhone ? { contactPhone } : {})
            };
      if (kind === "institution") {
        await apiRequest<InstitutionWorkspaceRecord>("/institutions/register", {
          method: "POST",
          accessToken,
          onUnauthorized: logout,
          body: JSON.stringify(input)
        });
        const draftCleared = clearRegistrationApplicationDraft();
        navigate("/login", {
          replace: true,
          state: {
            notice: draftCleared
              ? "Your institution workspace is ready. Sign in again to continue as an institution administrator."
              : "Your institution workspace is ready. Sign in again to continue as an institution administrator; the saved form could not be cleared from this browser."
          }
        });
        return;
      }

      const application = await apiRequest<ApplicationStatusRecord>(
        "/applications/instructor",
        {
          method: "POST",
          accessToken,
          onUnauthorized: logout,
          body: JSON.stringify(input)
        }
      );
      setLoadedApplications((current) => ({
        accessToken,
        records: [
          application,
          ...(current?.accessToken === accessToken ? current.records : [])
        ]
      }));
      const draftCleared = clearRegistrationApplicationDraft();
      setSubmissionError(
        draftCleared
          ? ""
          : "Your application was submitted successfully, but this browser could not clear the saved draft."
      );
      setApplicationLoadError(null);
    } catch (error: unknown) {
      setSubmissionError(applicationMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-page">
      <div className="auth-card">
        <p className="eyebrow">SkillBridge applications</p>
        <h1>Applications</h1>

        {account?.role === "learner" && (
          <>
            <p className="auth-intro">
              Instructor applications are reviewed by the SkillBridge platform
              team. Institution accounts receive access immediately after
              registration.
            </p>
            <form
              aria-label="Submit an application"
              className="auth-form"
              onSubmit={handleSubmit}
            >
              <label className="auth-field" htmlFor="application-kind">
                Application type
                <select
                  id="application-kind"
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (value === "instructor" || value === "institution") {
                      setKind(value);
                    }
                  }}
                  value={kind}
                >
                  <option value="instructor">Instructor</option>
                  <option value="institution">Institution</option>
                </select>
              </label>

              {kind === "instructor" ? (
                <>
                  <label className="auth-field" htmlFor="instructor-summary">
                    Professional summary
                    <textarea
                      id="instructor-summary"
                      maxLength={2000}
                      onChange={(event) =>
                        setProfessionalSummary(event.currentTarget.value)
                      }
                      required
                      value={professionalSummary}
                    />
                  </label>
                  <label className="auth-field" htmlFor="instructor-expertise">
                    Areas of expertise (comma separated)
                    <input
                      id="instructor-expertise"
                      maxLength={2000}
                      onChange={(event) => setExpertise(event.currentTarget.value)}
                      required
                      value={expertise}
                    />
                  </label>
                  <label className="auth-field" htmlFor="instructor-qualifications">
                        Professional background / qualifications
                    <textarea
                      id="instructor-qualifications"
                      maxLength={2000}
                      onChange={(event) =>
                        setQualifications(event.currentTarget.value)
                      }
                      required
                      value={qualifications}
                    />
                  </label>
                  <label className="auth-field" htmlFor="instructor-teaching-experience">
                    Teaching experience
                    <textarea
                      id="instructor-teaching-experience"
                      maxLength={2000}
                      onChange={(event) =>
                        setTeachingExperience(event.currentTarget.value)
                      }
                      required
                      value={teachingExperience}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="auth-field" htmlFor="institution-name">
                    Legal/display name
                    <input
                      id="institution-name"
                      maxLength={200}
                      onChange={(event) => setLegalName(event.currentTarget.value)}
                      required
                      value={legalName}
                    />
                  </label>
                  <label className="auth-field" htmlFor="institution-website">
                    Website
                    <input
                      id="institution-website"
                      maxLength={2048}
                      onChange={(event) => setWebsite(event.currentTarget.value)}
                      required
                      type="url"
                      value={website}
                    />
                  </label>
                  <label className="auth-field" htmlFor="institution-location">
                    Location
                    <input
                      id="institution-location"
                      maxLength={300}
                      onChange={(event) => setLocation(event.currentTarget.value)}
                      required
                      value={location}
                    />
                  </label>
                  <label className="auth-field" htmlFor="institution-registration">
                    Registration identifier
                    <input
                      id="institution-registration"
                      maxLength={120}
                      onChange={(event) =>
                        setRegistrationIdentifier(event.currentTarget.value)
                      }
                      required
                      value={registrationIdentifier}
                    />
                  </label>
                  <label className="auth-field" htmlFor="institution-type">
                    Institution type
                    <input
                      id="institution-type"
                      maxLength={100}
                      onChange={(event) =>
                        setInstitutionType(event.currentTarget.value)
                      }
                      value={institutionType}
                    />
                  </label>
                  <label className="auth-field" htmlFor="institution-description">
                    Description
                    <textarea
                      id="institution-description"
                      maxLength={2000}
                      onChange={(event) =>
                        setInstitutionDescription(event.currentTarget.value)
                      }
                      value={institutionDescription}
                    />
                  </label>
                  <label className="auth-field" htmlFor="institution-contact-phone">
                    Contact phone
                    <input
                      id="institution-contact-phone"
                      maxLength={40}
                      onChange={(event) => setContactPhone(event.currentTarget.value)}
                      type="tel"
                      value={contactPhone}
                    />
                  </label>
                </>
              )}

              {errorMessage && (
                <p className="auth-message auth-message--error" role="alert">
                  {errorMessage}
                </p>
              )}
              <button
                className="button button--primary auth-submit"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting ? "Submitting…" : "Submit application"}
              </button>
            </form>
          </>
        )}

        {account?.role !== "learner" && (
          <p className="auth-intro">
            You can review the status of applications associated with your account.
          </p>
        )}

        <h2>Your application status</h2>
        {isLoading ? (
          <p role="status">Loading applications…</p>
        ) : applications.length === 0 ? (
          <p>No applications have been submitted.</p>
        ) : (
          <ul className="application-list">
            {applications.map((application) => (
              <li key={application.id}>
                <h3>{application.kind === "instructor" ? "Instructor" : "Institution"}</h3>
                <p>Status: {application.status.replaceAll("_", " ")}</p>
                {application.rejectionReason && (
                  <p>Reason: {application.rejectionReason}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        {errorMessage && !isLoading && (
          <p className="auth-message auth-message--error" role="alert">
            {errorMessage}
          </p>
        )}
      </div>
    </section>
  );
}

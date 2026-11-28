import { useRef, useState, type FormEvent } from "react";
import type {
  InstitutionRegistrationRequest,
  InstructorRegistrationRequest,
  LearnerRegistrationAccepted,
  LearnerRegistrationRequest
} from "@skillbridge/shared";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import {
  clearRegistrationApplicationDraft,
  saveRegistrationApplicationDraft
} from "../auth/registrationApplicationDraft";
import { ApiClientError, apiRequest } from "../services/apiClient";

type RegistrationIntent = "learner" | "instructor" | "institution";

function validateRegistration(
  input: LearnerRegistrationRequest,
  confirmation: string
): string | null {
  if (!input.fullName.trim() || input.fullName.trim().length > 100) {
    return "Enter your name using no more than 100 characters.";
  }
  if (
    input.email.trim().length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())
  ) {
    return "Enter a valid email address.";
  }
  if (input.password.length < 12 || input.password.length > 128) {
    return "Your password must be between 12 and 128 characters.";
  }
  if (input.password !== confirmation) {
    return "The passwords do not match.";
  }

  return null;
}

function getRegistrationErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.message;
  }
  return "We could not submit your registration. Please try again.";
}

export function RegisterPage() {
  const [intent, setIntent] = useState<RegistrationIntent>("learner");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [professionalTitle, setProfessionalTitle] = useState("");
  const [biography, setBiography] = useState("");
  const [teachingExperience, setTeachingExperience] = useState("");
  const [subjectAreas, setSubjectAreas] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [institutionType, setInstitutionType] = useState("");
  const [institutionLocation, setInstitutionLocation] = useState("");
  const [institutionDescription, setInstitutionDescription] = useState("");
  const [institutionWebsite, setInstitutionWebsite] = useState("");
  const [registrationIdentifier, setRegistrationIdentifier] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionLock = useRef(false);
  const navigate = useNavigate();
  const { login } = useAuth();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionLock.current) {
      return;
    }

    const request: LearnerRegistrationRequest = {
      fullName: fullName.trim(),
      email: email.trim(),
      password
    };
    const validationError = validateRegistration(request, confirmation);
    if (validationError) {
      setErrorMessage(validationError);
      setAccepted(false);
      return;
    }

    if (intent === "instructor") {
      const expertise = subjectAreas
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      if (
        professionalTitle.trim().length < 2 ||
        professionalTitle.trim().length > 200 ||
        biography.trim().length < 10 ||
        biography.trim().length > 2000 ||
        teachingExperience.trim().length > 2000 ||
        expertise.length === 0 ||
        expertise.length > 20 ||
        expertise.some((item) => item.length > 100)
      ) {
        setErrorMessage("Complete the instructor profile fields with valid values.");
        return;
      }
    } else if (intent === "institution") {
      const institutionInput: InstitutionRegistrationRequest = {
        ...request,
        legalName: institutionName.trim(),
        website: institutionWebsite.trim(),
        location: institutionLocation.trim(),
        registrationIdentifier: registrationIdentifier.trim(),
        institutionType: institutionType.trim(),
        description: institutionDescription.trim(),
        contactPhone: contactPhone.trim()
      };
      if (
        !institutionInput.legalName ||
        institutionInput.legalName.length > 200 ||
        !institutionInput.website ||
        !/^https?:\/\/.+/i.test(institutionInput.website) ||
        institutionInput.website.length > 2048 ||
        !institutionInput.location ||
        institutionInput.location.length > 300 ||
        !institutionInput.registrationIdentifier ||
        institutionInput.registrationIdentifier.length > 120 ||
        !institutionInput.institutionType ||
        institutionInput.institutionType.length > 100 ||
        !institutionInput.description ||
        institutionInput.description.length > 2000 ||
        !institutionInput.contactPhone ||
        institutionInput.contactPhone.length > 40
      ) {
        setErrorMessage("Complete the institution application fields with valid values.");
        return;
      }
      if (
        !saveRegistrationApplicationDraft({
          kind: "institution",
          input: {
            legalName: institutionInput.legalName,
            website: institutionInput.website,
            location: institutionInput.location,
            registrationIdentifier: institutionInput.registrationIdentifier,
            institutionType: institutionInput.institutionType,
            description: institutionInput.description,
            contactPhone: institutionInput.contactPhone
          }
        })
      ) {
        setErrorMessage(
          "Your account was not submitted because this browser could not save the application draft. Allow session storage and try again."
        );
        return;
      }
    }

    submissionLock.current = true;
    setIsSubmitting(true);
    setErrorMessage("");
    setAccepted(false);

    try {
      const registrationInput: LearnerRegistrationRequest | InstructorRegistrationRequest | InstitutionRegistrationRequest =
        intent === "institution"
          ? {
              ...request,
              legalName: institutionName.trim(),
              website: institutionWebsite.trim(),
              location: institutionLocation.trim(),
              registrationIdentifier: registrationIdentifier.trim(),
              institutionType: institutionType.trim(),
              description: institutionDescription.trim(),
              contactPhone: contactPhone.trim()
            }
          : intent === "instructor"
            ? {
              ...request,
              professionalTitle: professionalTitle.trim(),
              biography: biography.trim(),
              ...(teachingExperience.trim()
                ? { teachingExperience: teachingExperience.trim() }
                : {}),
              teachingSubjects: subjectAreas
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean)
              }
            : request;
      const registrationPath =
        intent === "instructor"
          ? "/auth/register/instructor"
          : intent === "institution"
            ? "/auth/register/institution"
            : "/auth/register";
      const response = await apiRequest<LearnerRegistrationAccepted>(
        registrationPath,
        {
          method: "POST",
          body: JSON.stringify(registrationInput)
        }
      );
      if (response.accepted !== true) {
        throw new Error("Registration acceptance response is invalid.");
      }
      setAccepted(true);
      try {
        const account = await login({
          email: request.email,
          password: request.password
        });
        if (
          (intent === "instructor" && account.role !== "instructor") ||
          (intent === "learner" && account.role !== "learner") ||
          (intent === "institution" &&
            account.role !== "institution_admin" &&
            account.role !== "learner")
        ) {
          throw new Error("The new account received an unexpected role.");
        }
        if (intent === "institution" && account.role === "learner") {
          navigate("/applications", { replace: true });
          return;
        }
        if (intent === "institution") {
          clearRegistrationApplicationDraft();
        }
        navigate(
          intent === "institution"
            ? "/institution"
            : account.role === "instructor"
              ? "/instructor"
              : "/dashboard",
          { replace: true }
        );
        return;
      } catch (loginError: unknown) {
        setErrorMessage(
          loginError instanceof ApiClientError &&
            loginError.code === "UNAUTHORIZED"
            ? "Registration was accepted, but sign-in failed. Check your email and password; if this email already has an account, use its existing password."
            : "Registration was accepted, but automatic sign-in could not be completed. Continue to sign in and retry."
        );
      }
      setPassword("");
      setConfirmation("");
    } catch (error: unknown) {
      setErrorMessage(getRegistrationErrorMessage(error));
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-page">
      <div className="auth-card">
        <p className="eyebrow">Join SkillBridge</p>
        <h1>Create your account</h1>
        <p className="auth-intro">
          Select how you want to use SkillBridge. Individual instructors can
          teach immediately, and institutions receive access as soon as their
          account is created.
        </p>

        {accepted ? (
          <div className="auth-message auth-message--success" role="status">
            {intent === "instructor" ? (
              <>
                <p>
                  If a new instructor account was accepted, sign in to use the
                  instructor workspace. Individual instructors do not require
                  administrator approval.
                </p>
              </>
            ) : intent === "institution" ? (
              <>
                <p>
                  Institution registration was accepted.
                </p>
              </>
            ) : (
              <p>
                If a new account was accepted, sign in to use SkillBridge.
              </p>
            )}
            {errorMessage && (
              <p className="auth-message auth-message--error" role="alert">
                {errorMessage}
              </p>
            )}
            <p>
              <Link to="/login">Continue to sign in</Link>
            </p>
          </div>
        ) : (
          <form
            aria-label="Create SkillBridge account"
            className="auth-form"
            onSubmit={handleSubmit}
          >
            <label className="auth-field" htmlFor="register-intent">
              I am joining as
              <select
                id="register-intent"
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (
                    value === "learner" ||
                    value === "instructor" ||
                    value === "institution"
                  ) {
                    setIntent(value);
                    setErrorMessage("");
                  }
                }}
                value={intent}
              >
                <option value="learner">Student / Learner</option>
                <option value="instructor">Individual instructor</option>
                <option value="institution">Institution</option>
              </select>
            </label>

            {intent === "institution" && (
              <label className="auth-field" htmlFor="register-institution-name">
                Institution name
                <input
                  id="register-institution-name"
                  maxLength={200}
                  onChange={(event) => setInstitutionName(event.currentTarget.value)}
                  required
                  value={institutionName}
                />
              </label>
            )}

            <label className="auth-field" htmlFor="register-name">
              {intent === "institution" ? "Official contact name" : "Full name"}
              <input
                autoComplete="name"
                id="register-name"
                maxLength={100}
                onChange={(event) => setFullName(event.currentTarget.value)}
                required
                type="text"
                value={fullName}
              />
            </label>

            <label className="auth-field" htmlFor="register-email">
              {intent === "institution" ? "Official contact email" : "Email address"}
              <input
                autoComplete="email"
                id="register-email"
                maxLength={320}
                onChange={(event) => setEmail(event.currentTarget.value)}
                required
                type="email"
                value={email}
              />
            </label>

            {intent === "instructor" && (
              <>
                <label className="auth-field" htmlFor="register-title">
                  Professional title or expertise
                  <input
                    id="register-title"
                    maxLength={200}
                    minLength={2}
                    onChange={(event) =>
                      setProfessionalTitle(event.currentTarget.value)
                    }
                    required
                    value={professionalTitle}
                  />
                </label>
                <label className="auth-field" htmlFor="register-biography">
                  Instructor biography
                  <textarea
                    id="register-biography"
                    maxLength={2000}
                    minLength={10}
                    onChange={(event) => setBiography(event.currentTarget.value)}
                    required
                    value={biography}
                  />
                </label>
                <label className="auth-field" htmlFor="register-experience">
                  Teaching experience (optional)
                  <textarea
                    id="register-experience"
                    maxLength={2000}
                    onChange={(event) =>
                      setTeachingExperience(event.currentTarget.value)
                    }
                    value={teachingExperience}
                  />
                </label>
                <label className="auth-field" htmlFor="register-subjects">
                  Teaching subjects or categories (comma separated)
                  <input
                    id="register-subjects"
                    maxLength={2000}
                    onChange={(event) => setSubjectAreas(event.currentTarget.value)}
                    placeholder="e.g. Mathematics, Data science"
                    required
                    value={subjectAreas}
                  />
                </label>
              </>
            )}

            {intent === "institution" && (
              <>
                <label className="auth-field" htmlFor="register-institution-type">
                  Institution type
                  <input
                    id="register-institution-type"
                    maxLength={100}
                    onChange={(event) => setInstitutionType(event.currentTarget.value)}
                    required
                    value={institutionType}
                  />
                </label>
                <label className="auth-field" htmlFor="register-institution-location">
                  Location
                  <input
                    id="register-institution-location"
                    maxLength={300}
                    onChange={(event) =>
                      setInstitutionLocation(event.currentTarget.value)
                    }
                    required
                    value={institutionLocation}
                  />
                </label>
                <label className="auth-field" htmlFor="register-institution-description">
                  Description
                  <textarea
                    id="register-institution-description"
                    maxLength={2000}
                    onChange={(event) =>
                      setInstitutionDescription(event.currentTarget.value)
                    }
                    required
                    value={institutionDescription}
                  />
                </label>
                <label className="auth-field" htmlFor="register-institution-website">
                  Website
                  <input
                    id="register-institution-website"
                    maxLength={2048}
                    onChange={(event) =>
                      setInstitutionWebsite(event.currentTarget.value)
                    }
                    required
                    type="url"
                    value={institutionWebsite}
                  />
                </label>
                <label className="auth-field" htmlFor="register-institution-id">
                  Registration identifier
                  <input
                    id="register-institution-id"
                    maxLength={120}
                    onChange={(event) =>
                      setRegistrationIdentifier(event.currentTarget.value)
                    }
                    required
                    value={registrationIdentifier}
                  />
                </label>
                <label className="auth-field" htmlFor="register-contact-phone">
                  Contact phone
                  <input
                    autoComplete="tel"
                    id="register-contact-phone"
                    maxLength={40}
                    onChange={(event) => setContactPhone(event.currentTarget.value)}
                    required
                    type="tel"
                    value={contactPhone}
                  />
                </label>
              </>
            )}

            <label className="auth-field" htmlFor="register-password">
              Password
              <span className="password-input">
                <input
                  aria-label="Password"
                  autoComplete="new-password"
                  id="register-password"
                  maxLength={128}
                  minLength={12}
                  onChange={(event) => setPassword(event.currentTarget.value)}
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                />
                <button
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  type="button"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </span>
              <span className="auth-hint">Use 12 to 128 characters.</span>
            </label>

            <label className="auth-field" htmlFor="register-confirm-password">
              Confirm password
              <input
                autoComplete="new-password"
                id="register-confirm-password"
                maxLength={128}
                minLength={12}
                onChange={(event) => setConfirmation(event.currentTarget.value)}
                required
                type={showPassword ? "text" : "password"}
                value={confirmation}
              />
            </label>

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
              {isSubmitting ? "Submitting…" : "Create account"}
            </button>
          </form>
        )}

        <p className="auth-switch">
          Already registered? <Link to="/login">Log in</Link>
        </p>
      </div>
    </section>
  );
}

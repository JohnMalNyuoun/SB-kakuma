import { useEffect, useState, type FormEvent } from "react";
import type { AccountRole } from "@skillbridge/shared";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import {
  AuthenticationCancelledError,
  AuthenticationUnavailableError,
  PlatformAdminMfaRequiredError
} from "../auth/authErrors";
import { ApiClientError } from "../services/apiClient";

function getLoginErrorMessage(error: unknown): string {
  if (error instanceof AuthenticationCancelledError) {
    return error.message;
  }
  if (error instanceof AuthenticationUnavailableError) {
    return error.message;
  }
  if (error instanceof ApiClientError && error.code === "UNAUTHORIZED") {
    return "Invalid email or password. Use the same email and password you entered when creating the account.";
  }
  if (error instanceof ApiClientError) {
    return error.message;
  }

  return "We could not sign you in. Please try again.";
}

function getLandingPath(role: AccountRole): string {
  if (role === "platform_admin") {
    return "/admin";
  }
  if (role === "learner") {
    return "/dashboard";
  }
  if (role === "instructor") {
    return "/instructor";
  }
  if (role === "institution_admin") {
    return "/institution";
  }
  return "/applications";
}

export function LoginPage() {
  const {
    account,
    status,
    login,
    completePlatformAdminMfa,
    mfaRecoveryCodes,
    acknowledgeMfaRecoveryCodes,
    logout
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const notice =
    typeof location.state === "object" &&
    location.state !== null &&
    "notice" in location.state &&
    typeof location.state.notice === "string"
      ? location.state.notice
      : "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaChallenge, setMfaChallenge] =
    useState<PlatformAdminMfaRequiredError["challenge"] | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (notice && status === "authenticated") {
      logout();
    }
  }, [logout, notice, status]);

  if (
    status === "authenticated" &&
    account?.role === "platform_admin" &&
    mfaRecoveryCodes
  ) {
    return (
      <section className="auth-page">
        <div className="auth-card">
          <p className="eyebrow">Platform Admin security</p>
          <h1>Save your recovery codes</h1>
          <p className="auth-intro">
            These codes are shown once. Store them in a secure place separate
            from your authenticator. Each code can be used once.
          </p>
          {notice && <p className="auth-message" role="status">{notice}</p>}
          <ul aria-label="Platform Admin recovery codes">
            {mfaRecoveryCodes.map((code) => (
              <li key={code}>
                <code>{code}</code>
              </li>
            ))}
          </ul>
          <button
            className="button button--primary auth-submit"
            onClick={() => {
              acknowledgeMfaRecoveryCodes();
              navigate("/admin", { replace: true });
            }}
            type="button"
          >
            I saved these codes
          </button>
        </div>
      </section>
    );
  }

  if (status === "authenticated" && account && !notice) {
    return <Navigate to={getLandingPath(account.role)} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setErrorMessage("");
    setIsSubmitting(true);

    try {
      if (mfaChallenge) {
        const completion = await completePlatformAdminMfa(
          mfaChallenge,
          mfaCode.trim()
        );
        if (!completion.recoveryCodes) {
          navigate(getLandingPath(completion.account.role), { replace: true });
        }
        return;
      }

      const currentAccount = await login({ email: email.trim(), password });
      navigate(getLandingPath(currentAccount.role), { replace: true });
    } catch (error: unknown) {
      if (error instanceof PlatformAdminMfaRequiredError) {
        setMfaChallenge(error.challenge);
        setMfaCode("");
        return;
      }
      setErrorMessage(getLoginErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-page">
      <div className="auth-card">
        {mfaChallenge ? (
          <>
            <p className="eyebrow">Platform Admin security</p>
            <h1>
              {mfaChallenge.setupRequired
                ? "Set up an authenticator"
                : "Verify your sign-in"}
            </h1>
            {mfaChallenge.setupRequired ? (
              <p className="auth-intro">
                Add this account to an authenticator app, then enter the
                six-digit code it displays. Keep the setup key private.
              </p>
            ) : (
              <p className="auth-intro">
                Enter the six-digit authenticator code or one of your
                single-use recovery codes.
              </p>
            )}
            {mfaChallenge.authenticatorSecret && (
              <p className="auth-message">
                Setup key: <code>{mfaChallenge.authenticatorSecret}</code>
              </p>
            )}
            <form
              aria-label="Verify Platform Admin sign in"
              className="auth-form"
              onSubmit={handleSubmit}
            >
              <label className="auth-field" htmlFor="login-mfa-code">
                {mfaChallenge.setupRequired
                  ? "Authenticator code"
                  : "Authenticator or recovery code"}
                <input
                  autoComplete="one-time-code"
                  id="login-mfa-code"
                  maxLength={64}
                  onChange={(event) => setMfaCode(event.currentTarget.value)}
                  required
                  value={mfaCode}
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
                {isSubmitting ? "Verifying…" : "Verify and sign in"}
              </button>
              <button
                className="button auth-submit"
                disabled={isSubmitting}
                onClick={() => {
                  setMfaChallenge(null);
                  setMfaCode("");
                  setErrorMessage("");
                }}
                type="button"
              >
                Return to login
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="eyebrow">SkillBridge account</p>
            <h1>Welcome back</h1>
            <p className="auth-intro">
              Learners, instructors, institution administrators, and platform
              administrators can sign in with their SkillBridge account.
            </p>
            {notice && <p className="auth-message" role="status">{notice}</p>}

            <form aria-label="Log in" className="auth-form" onSubmit={handleSubmit}>
              <label className="auth-field" htmlFor="login-email">
                Email address
                <input
                  autoComplete="email"
                  id="login-email"
                  maxLength={320}
                  onChange={(event) => setEmail(event.currentTarget.value)}
                  required
                  type="email"
                  value={email}
                />
              </label>

              <div className="auth-field">
                <label htmlFor="login-password">Password</label>
                <span className="password-input">
                  <input
                    autoComplete="current-password"
                    id="login-password"
                    maxLength={128}
                    onChange={(event) => setPassword(event.currentTarget.value)}
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <button
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    className="password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    type="button"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </span>
              </div>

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
                {isSubmitting ? "Signing in…" : "Log in"}
              </button>
            </form>

            <p className="auth-switch">
              New to SkillBridge?{" "}
              <Link to="/register">Create an account</Link>
            </p>
          </>
        )}
      </div>
    </section>
  );
}

import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { ApiClientError } from "../services/apiClient";
import { changeLearnerPassword } from "../services/learnerApi";

export function LearnerSettingsPage() {
  const { accessToken, logout } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || saving) return;
    if (newPassword !== confirmPassword) {
      setErrorMessage("The new password and confirmation do not match.");
      return;
    }
    setSaving(true);
    setMessage("");
    setErrorMessage("");
    try {
      await changeLearnerPassword(currentPassword, newPassword, accessToken, logout);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("Password changed. Sign in again to continue.");
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.message
          : "Your password could not be changed."
      );
    } finally {
      setSaving(false);
    }
  }

  function signInAgain() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <section className="learner-workspace-content" aria-labelledby="learner-settings-title">
      <p className="eyebrow">Security</p>
      <h2 id="learner-settings-title">Settings</h2>
      <p>Change your password. Password updates require your current password and end the current session.</p>
      {message && (
        <div className="auth-message auth-message--success" role="status">
          <p>{message}</p>
          <button className="button button--secondary" onClick={signInAgain} type="button">
            Sign in again
          </button>
        </div>
      )}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label className="auth-field" htmlFor="current-password">
          Current password
          <input
            autoComplete="current-password"
            id="current-password"
            onChange={(event) => setCurrentPassword(event.currentTarget.value)}
            required
            type="password"
            value={currentPassword}
          />
        </label>
        <label className="auth-field" htmlFor="new-password">
          New password
          <input
            autoComplete="new-password"
            id="new-password"
            minLength={12}
            onChange={(event) => setNewPassword(event.currentTarget.value)}
            required
            type="password"
            value={newPassword}
          />
        </label>
        <label className="auth-field" htmlFor="confirm-password">
          Confirm new password
          <input
            autoComplete="new-password"
            id="confirm-password"
            minLength={12}
            onChange={(event) => setConfirmPassword(event.currentTarget.value)}
            required
            type="password"
            value={confirmPassword}
          />
        </label>
        <button
          className="button button--primary"
          disabled={saving || !currentPassword || newPassword.length < 12 || newPassword !== confirmPassword}
          type="submit"
        >
          {saving ? "Updating…" : "Change password"}
        </button>
      </form>
    </section>
  );
}

import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/useAuth";
import { ApiClientError } from "../services/apiClient";
import { updateLearnerProfile } from "../services/learnerApi";

export function LearnerProfilePage() {
  const { account, accessToken, logout, updateDisplayName } = useAuth();
  const [fullName, setFullName] = useState(account?.fullName ?? "");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || saving) return;
    setSaving(true);
    setMessage("");
    setErrorMessage("");
    try {
      const updated = await updateLearnerProfile(fullName.trim(), accessToken, logout);
      updateDisplayName(updated.fullName);
      setFullName(updated.fullName);
      setMessage("Your profile has been updated.");
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError
          ? error.message
          : "Your profile could not be updated."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!account) return null;

  return (
    <section className="learner-workspace-content" aria-labelledby="learner-profile-title">
      <p className="eyebrow">Account</p>
      <h2 id="learner-profile-title">My profile</h2>
      {message && <p className="auth-message auth-message--success" role="status">{message}</p>}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      <form className="auth-form learner-profile-form" onSubmit={(event) => void submit(event)}>
        <label className="auth-field" htmlFor="learner-full-name">
          Full name
          <input
            autoComplete="name"
            id="learner-full-name"
            maxLength={100}
            minLength={2}
            onChange={(event) => setFullName(event.currentTarget.value)}
            required
            value={fullName}
          />
        </label>
        <label className="auth-field">
          Email
          <input readOnly value={account.email} />
        </label>
        <label className="auth-field">
          Account type
          <input readOnly value="Learner" />
        </label>
        <p>Profile picture upload is not available in this version.</p>
        <button className="button button--primary" disabled={saving || fullName.trim().length < 2} type="submit">
          {saving ? "Saving…" : "Save profile"}
        </button>
      </form>
    </section>
  );
}

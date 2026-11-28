import { useEffect, useState } from "react";
import type { AdminSettingsRecord } from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { AdminSection } from "../components/AdminSection";
import { getAdminSettings, updateAdminSettings } from "../services/adminApi";
import { getAdminErrorMessage } from "../services/adminErrors";

function splitNames(value: string): string[] {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function AdminSettingsPage() {
  const { accessToken, logout } = useAuth();
  const [settings, setSettings] = useState<AdminSettingsRecord | null>(null);
  const [categories, setCategories] = useState("");
  const [levels, setLevels] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (!accessToken) {
      setLoading(false);
      setError("Your administrator session is unavailable. Sign in again.");
      return;
    }
    void getAdminSettings({ accessToken, onUnauthorized: logout })
      .then((result) => {
        if (!active) return;
        setSettings(result);
        setCategories(result.categories.join("\n"));
        setLevels(result.learningLevels.join("\n"));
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
  }, [accessToken, logout]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const updated = await updateAdminSettings(
        {
          categories: splitNames(categories),
          learningLevels: splitNames(levels),
          reason: reason.trim()
        },
        { accessToken, onUnauthorized: logout }
      );
      setSettings(updated);
      setCategories(updated.categories.join("\n"));
      setLevels(updated.learningLevels.join("\n"));
      setReason("");
      setSuccess("Platform settings saved.");
    } catch (requestError: unknown) {
      setError(getAdminErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminSection
      title="Platform settings"
      description="Manage persisted course categories and learning levels."
      loading={loading}
      error={error}
      empty={!settings}
      emptyMessage="Platform settings are unavailable."
    >
      {settings && (
        <form className="admin-settings-form" onSubmit={(event) => void save(event)}>
          <p>
            Categories and levels are stored in the platform database. Existing
            values used by courses cannot be removed.
          </p>
          <label className="admin-filter">
            Course categories (one per line)
            <textarea
              maxLength={10000}
              onChange={(event) => setCategories(event.currentTarget.value)}
              rows={8}
              value={categories}
            />
          </label>
          <label className="admin-filter">
            Learning levels (one per line)
            <textarea
              maxLength={3000}
              onChange={(event) => setLevels(event.currentTarget.value)}
              rows={5}
              value={levels}
            />
          </label>
          <label className="admin-filter">
            Change reason (at least 10 characters)
            <textarea
              maxLength={1000}
              onChange={(event) => setReason(event.currentTarget.value)}
              required
              value={reason}
            />
          </label>
          <button
            className="button button--primary"
            disabled={saving || reason.trim().length < 10}
            type="submit"
          >
            {saving ? "Saving…" : "Save settings"}
          </button>
          {settings.updatedAt && (
            <p className="admin-metadata">
              Last updated {new Date(settings.updatedAt).toLocaleString()}
            </p>
          )}
          {success && <p className="auth-message auth-message--success" role="status">{success}</p>}
        </form>
      )}
    </AdminSection>
  );
}

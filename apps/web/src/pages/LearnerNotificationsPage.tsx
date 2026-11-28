import type { StudentNotificationPage } from "@skillbridge/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { ApiClientError } from "../services/apiClient";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from "../services/learnerApi";

export function LearnerNotificationsPage() {
  const { accessToken, logout } = useAuth();
  const [feed, setFeed] = useState<StudentNotificationPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void fetchNotifications(accessToken, logout)
      .then((result) => {
        if (active) setFeed(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof ApiClientError
              ? error.message
              : "Notifications could not be loaded."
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

  async function markOneRead(id: string) {
    if (!accessToken || saving || !feed) return;
    setSaving(true);
    setErrorMessage("");
    try {
      const updated = await markNotificationRead(id, accessToken, logout);
      setFeed({
        items: feed.items.map((item) => item.id === id ? updated : item),
        unreadCount: Math.max(0, feed.unreadCount - 1)
      });
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError ? error.message : "The notification could not be updated."
      );
    } finally {
      setSaving(false);
    }
  }

  async function markAllRead() {
    if (!accessToken || saving || !feed) return;
    setSaving(true);
    setErrorMessage("");
    try {
      await markAllNotificationsRead(accessToken, logout);
      const readAt = new Date().toISOString();
      setFeed({
        unreadCount: 0,
        items: feed.items.map((item) => ({ ...item, readAt: item.readAt ?? readAt }))
      });
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiClientError ? error.message : "Notifications could not be marked read."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="learner-workspace-content" aria-labelledby="learner-notifications-title">
      <div className="learner-discover">
        <div>
          <p className="eyebrow">Updates</p>
          <h2 id="learner-notifications-title">Notifications</h2>
          <p>{feed?.unreadCount ?? 0} unread</p>
        </div>
        {Boolean(feed?.unreadCount) && (
          <button className="button button--secondary" disabled={saving} onClick={() => void markAllRead()} type="button">
            Mark all as read
          </button>
        )}
      </div>
      {loading && <p role="status">Loading notifications…</p>}
      {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
      {!loading && feed?.items.length === 0 && (
        <div className="course-empty-state">
          <h3>No notifications</h3>
          <p>Enrollment confirmations, course updates, class schedules, and certificates will appear here.</p>
        </div>
      )}
      {!loading && feed && feed.items.length > 0 && (
        <ul className="learner-class-list">
          {feed.items.map((item) => (
            <li className={`learner-panel${item.readAt ? "" : " learner-panel--unread"}`} key={item.id}>
              <div className="learner-panel__heading">
                <h3>{item.title}</h3>
                {!item.readAt && (
                  <button className="button button--secondary" disabled={saving} onClick={() => void markOneRead(item.id)} type="button">
                    Mark as read
                  </button>
                )}
              </div>
              <p>{item.message}</p>
              <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
              {item.targetUrl && <p><Link to={item.targetUrl}>Open related item</Link></p>}
              <p>{item.readAt ? "Read" : "Unread"}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

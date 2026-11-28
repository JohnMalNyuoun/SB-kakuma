import type { ReactNode } from "react";
import type { CurrentUserAccount } from "@skillbridge/shared";
import { Link } from "react-router-dom";
import {
  WorkspaceNavigation,
  type WorkspaceNavigationItem
} from "./WorkspaceNavigation";

const roleDescriptions: Record<CurrentUserAccount["role"], string> = {
  learner: "Your personal learning space",
  instructor: "Create courses and support your learners",
  institution_admin: "Manage your institution's learning workspace",
  platform_admin: "Platform administration"
};

const roleLabels: Record<CurrentUserAccount["role"], string> = {
  learner: "Learner",
  instructor: "Instructor",
  institution_admin: "Institution",
  platform_admin: "Platform administrator"
};

function initials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function profilePath(role: CurrentUserAccount["role"]): string | null {
  if (role === "learner") {
    return "/dashboard/profile";
  }
  if (role === "instructor") {
    return "/instructor#instructor-profile";
  }
  return null;
}

export function DashboardHeader({
  account,
  title,
  actions
}: {
  account: CurrentUserAccount;
  title: string;
  actions?: ReactNode;
}) {
  const accountProfilePath = profilePath(account.role);

  return (
    <header className="dashboard-header" id="workspace-overview">
      <div className="dashboard-header__welcome">
        <p className="eyebrow">{title}</p>
        <div className="dashboard-header__identity">
          <h1>Welcome, {account.fullName}</h1>
          <span className="dashboard-role-badge">{roleLabels[account.role]}</span>
        </div>
        <p>{roleDescriptions[account.role]}</p>
      </div>
      <div className="dashboard-header__actions">
        {actions}
        <details className="dashboard-profile">
          <summary aria-label={`${account.fullName} account menu`}>
            <span aria-hidden="true" className="dashboard-profile__avatar">
              {initials(account.fullName)}
            </span>
            <span className="dashboard-profile__name">{account.fullName}</span>
          </summary>
          <div className="dashboard-profile__menu">
            <strong>{account.email}</strong>
            {accountProfilePath && (
              <Link to={accountProfilePath}>My profile</Link>
            )}
          </div>
        </details>
      </div>
    </header>
  );
}

export function DashboardLayout({
  account,
  title,
  navigationLabel,
  navigationItems,
  actions,
  children
}: {
  account: CurrentUserAccount;
  title: string;
  navigationLabel: string;
  navigationItems: readonly WorkspaceNavigationItem[];
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="auth-page workspace-page dashboard-shell">
      <div className="workspace-layout dashboard-layout">
        <WorkspaceNavigation
          label={navigationLabel}
          items={navigationItems}
        />
        <div className="auth-card workspace-card learner-dashboard dashboard-content">
          <DashboardHeader account={account} title={title} actions={actions} />
          <div className="dashboard-content__body">{children}</div>
        </div>
      </div>
    </section>
  );
}

export function DashboardPageHeader({
  eyebrow,
  title,
  description,
  action
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="dashboard-page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function DashboardStatCard({
  label,
  value,
  detail
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <article className="dashboard-stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </article>
  );
}

export function DashboardEmptyState({
  title,
  children,
  action
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="dashboard-empty-state">
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function DashboardActivityFeed({
  title,
  items,
  emptyMessage,
  action
}: {
  title: string;
  items: Array<{ id: string; title: string; date: string; detail?: string }>;
  emptyMessage: string;
  action?: ReactNode;
}) {
  return (
    <section className="dashboard-panel" aria-label={title}>
      <div className="dashboard-panel__heading">
        <h2>{title}</h2>
        {action}
      </div>
      {items.length > 0 ? (
        <ul className="dashboard-activity-feed">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.title}</strong>
                {item.detail && <span>{item.detail}</span>}
              </div>
              <time dateTime={item.date}>
                {new Date(item.date).toLocaleDateString()}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dashboard-muted">{emptyMessage}</p>
      )}
    </section>
  );
}

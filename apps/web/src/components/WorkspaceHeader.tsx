import type { CurrentUserAccount } from "@skillbridge/shared";

const roleLabels: Record<CurrentUserAccount["role"], string> = {
  learner: "Learner",
  instructor: "Instructor",
  institution_admin: "Institution administrator",
  platform_admin: "Platform administrator"
};

export function WorkspaceHeader({
  title,
  account,
  showAccountStatus = true
}: {
  title: string;
  account: CurrentUserAccount;
  showAccountStatus?: boolean;
}) {
  return (
    <header className="workspace-header">
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">{title}</p>
          <h1>Welcome, {account.fullName}</h1>
        </div>
      </div>
      <dl className="account-details">
        <div>
          <dt>Email</dt>
          <dd>{account.email}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>{roleLabels[account.role]}</dd>
        </div>
        {showAccountStatus && (
          <div>
            <dt>Account status</dt>
            <dd>{account.status.replaceAll("_", " ")}</dd>
          </div>
        )}
      </dl>
    </header>
  );
}

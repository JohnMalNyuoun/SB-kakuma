import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { Brand } from "../components/Brand";
import { LogoutButton } from "../components/LogoutButton";

const navigation = [
  { to: "/admin", label: "Overview", end: true },
  { to: "/admin/applications", label: "Applications" },
  { to: "/admin/courses", label: "Courses" },
  { to: "/admin/users", label: "Users" },
  { to: "/admin/institutions", label: "Institutions" },
  { to: "/admin/activity", label: "Activity and audit" },
  { to: "/admin/settings", label: "Platform settings" }
];

export function AdminLayout() {
  const { account } = useAuth();
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-header__brand">
          <Brand />
          <span>Platform administration</span>
        </div>
        <button
          aria-controls="admin-navigation"
          aria-expanded={mobileNavigationOpen}
          aria-label={mobileNavigationOpen ? "Close navigation" : "Open navigation"}
          className="admin-menu-button"
          onClick={() => setMobileNavigationOpen((open) => !open)}
          type="button"
        >
          <span aria-hidden="true">{mobileNavigationOpen ? "×" : "☰"}</span>
        </button>
        <div className="admin-profile">
          <span className="admin-profile__name">{account?.fullName}</span>
          <span className="admin-profile__email">{account?.email}</span>
          <LogoutButton />
        </div>
      </header>
      <div className="admin-workspace">
        <nav
          aria-label="Platform administration"
          className={`admin-navigation${mobileNavigationOpen ? " admin-navigation--open" : ""}`}
          id="admin-navigation"
        >
          {navigation.map((item) => (
            <NavLink
              end={item.end}
              key={item.to}
              onClick={() => setMobileNavigationOpen(false)}
              to={item.to}
              className={({ isActive }) =>
                isActive
                  ? "admin-navigation__link admin-navigation__link--active"
                  : "admin-navigation__link"
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <Outlet />
      </div>
    </div>
  );
}

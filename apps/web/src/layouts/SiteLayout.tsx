import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import type { AccountRole } from "@skillbridge/shared";
import { useAuth } from "../auth/useAuth";
import { Brand } from "../components/Brand";
import { Icon } from "../components/Icon";
import { LogoutButton } from "../components/LogoutButton";
import { isDemoMode } from "../config/demoMode";

interface NavigationItem {
  label: string;
  to: string;
}

const publicNavigation: readonly NavigationItem[] = [
  { label: "Home", to: "/" },
  { label: "About", to: "/about" },
  { label: "Learning formats", to: "/learning-opportunities" },
  { label: "Log in", to: "/login" },
  { label: "Create account", to: "/register" }
];

const workspaceNavigation: Record<AccountRole, readonly NavigationItem[]> = {
  learner: [
    { label: "Browse courses", to: "/courses" },
    { label: "Learner workspace", to: "/dashboard" },
    { label: "Applications", to: "/applications" }
  ],
  instructor: [
    { label: "Browse courses", to: "/courses" },
    { label: "Instructor workspace", to: "/instructor" },
    { label: "Application history", to: "/applications" }
  ],
  institution_admin: [
    { label: "Browse courses", to: "/courses" },
    { label: "Institution workspace", to: "/institution" },
    { label: "Application history", to: "/applications" }
  ],
  platform_admin: [
    { label: "Browse courses", to: "/courses" },
    { label: "Platform administration", to: "/admin" }
  ]
};

const roleLabels: Record<AccountRole, string> = {
  learner: "Learner",
  instructor: "Instructor",
  institution_admin: "Institution administrator",
  platform_admin: "Platform administrator"
};

const currentYear = new Date().getFullYear();

export function SiteLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { account } = useAuth();
  const navigation = account
    ? workspaceNavigation[account.role]
    : publicNavigation;

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="site-header">
        <div className="container nav-container">
          <Brand />
          <button
            className="menu-button"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="primary-navigation"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name={menuOpen ? "close" : "menu"} />
          </button>
          <nav
            id="primary-navigation"
            className={menuOpen ? "primary-nav primary-nav--open" : "primary-nav"}
            aria-label="Primary navigation"
          >
            {navigation.map((item) => (
              <NavLink
                key={item.to}
                end={item.to === "/"}
                to={item.to}
                className={({ isActive }) =>
                  isActive ? "nav-link nav-link--active" : "nav-link"
                }
                onClick={closeMenu}
              >
                {item.label}
              </NavLink>
            ))}
            {account && (
              <>
                <div className="nav-identity" aria-label="Signed-in account">
                  <span className="nav-identity__name">{account.fullName}</span>
                  <span className="nav-identity__role">
                    {roleLabels[account.role]}
                  </span>
                </div>
                <LogoutButton onLoggedOut={closeMenu} />
              </>
            )}
          </nav>
        </div>
      </header>

      {isDemoMode && (
        <aside className="demo-banner" role="status">
          Demonstration environment — use demo data only; do not enter sensitive
          information.
        </aside>
      )}

      <main id="main-content">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div>
            <Brand />
            <p className="footer-description">
              Free learning opportunities for a global community.
            </p>
          </div>
          <nav aria-label="Footer navigation">
            <p className="footer-heading">Explore</p>
            <Link to="/about">About SkillBridge</Link>
            <Link to="/learning-opportunities">Learning formats</Link>
          </nav>
          <div>
            <p className="footer-heading">Learning without borders</p>
            <p className="footer-description">
              Online, physical classroom and hybrid learning.
            </p>
          </div>
        </div>
        <div className="container footer-bottom">
          <p>&copy; {currentYear} SkillBridge</p>
        </div>
      </footer>
    </div>
  );
}

import { useState } from "react";
import { NavLink } from "react-router-dom";

export type WorkspaceNavigationItem =
  | { label: string; to: string }
  | { label: string; href: `#${string}` };

export function WorkspaceNavigation({
  items,
  label
}: {
  items: readonly WorkspaceNavigationItem[];
  label: string;
}) {
  const [activeAnchor, setActiveAnchor] = useState(
    () => typeof window === "undefined" ? "" : window.location.hash
  );
  const [isOpen, setIsOpen] = useState(false);
  return (
    <nav aria-label={label} className={`workspace-sidebar${isOpen ? " workspace-sidebar--open" : ""}`}>
      <div className="workspace-sidebar__header">
        <p className="eyebrow">Workspace</p>
        <button
          aria-controls="workspace-navigation-menu"
          aria-expanded={isOpen}
          className="workspace-sidebar__toggle"
          onClick={() => setIsOpen((open) => !open)}
          type="button"
        >
          Menu
        </button>
      </div>
      <div className="workspace-sidebar__menu" id="workspace-navigation-menu">
        {items.map((item) =>
          "to" in item ? (
            <NavLink
              className={({ isActive }) =>
                `workspace-sidebar__link${isActive ? " workspace-sidebar__link--active" : ""}`
              }
              end={item.to === "/dashboard"}
              key={item.to}
              onClick={() => setIsOpen(false)}
              to={item.to}
            >
              {item.label}
            </NavLink>
          ) : (
            <a
              aria-current={activeAnchor === item.href ? "location" : undefined}
              className={`workspace-sidebar__link${activeAnchor === item.href ? " workspace-sidebar__link--active" : ""}`}
              href={item.href}
              key={`${item.href}:${item.label}`}
              onClick={() => {
                setActiveAnchor(item.href);
                setIsOpen(false);
              }}
            >
              {item.label}
            </a>
          )
        )}
      </div>
    </nav>
  );
}
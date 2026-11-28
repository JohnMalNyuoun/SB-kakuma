import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { WorkspaceNavigation } from "./WorkspaceNavigation";

describe("workspace navigation", () => {
  it("opens the mobile menu and closes it after choosing a destination", () => {
    render(
      <MemoryRouter>
        <WorkspaceNavigation
          items={[
            { label: "Overview", href: "#overview" },
            { label: "My learning", to: "/dashboard/my-learning" }
          ]}
          label="Learner workspace navigation"
        />
      </MemoryRouter>
    );

    const menuButton = screen.getByRole("button", { name: "Menu" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("link", { name: "My learning" }));
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
  });
});

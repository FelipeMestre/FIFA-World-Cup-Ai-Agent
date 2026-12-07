import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HomeSidebar } from "@/features/chat/components/home-sidebar";

function renderSidebar({ isGuest }: { isGuest: boolean }) {
  render(
    <HomeSidebar
      conversations={[]}
      activeId={null}
      isLoading={false}
      loadError={null}
      userName={isGuest ? "Guest" : "Ada Scout"}
      isAdmin={false}
      isGuest={isGuest}
      isMobileOpen={false}
      onMobileClose={vi.fn()}
      onNewChat={vi.fn()}
      onRename={vi.fn()}
      onLogout={vi.fn()}
    />,
  );
}

describe("HomeSidebar account row", () => {
  it("offers a guest a way to sign in instead of a log out that would drop their chats", () => {
    renderSidebar({ isGuest: true });

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
  });

  it("keeps Log out for a registered user", () => {
    renderSidebar({ isGuest: false });

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });
});

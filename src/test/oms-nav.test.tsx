import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseSession, mockSignOut, mockResetOmsAuthTokenCache } = vi.hoisted(() => ({
  mockUseSession: vi.fn(),
  mockSignOut: vi.fn(),
  mockResetOmsAuthTokenCache: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => mockUseSession(),
  signOut: () => mockSignOut(),
}));

vi.mock("@/lib/omsApi", () => ({
  resetOmsAuthTokenCache: () => mockResetOmsAuthTokenCache(),
  omsApi: {},
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import { OmsNav } from "@/components/oms/OmsNav";
import { getCachedOmsIdentity, setCachedOmsIdentity } from "@/lib/omsSessionCache";

function renderNav(initialEntry = "/oms/season", props?: { isAdmin?: boolean; xpBalance?: number | null }) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <OmsNav xpBalance={props?.xpBalance ?? 240} isAdmin={props?.isAdmin ?? false} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("OmsNav", () => {
  beforeEach(() => {
    mockUseSession.mockReset();
    mockSignOut.mockReset();
    mockResetOmsAuthTokenCache.mockReset();
    mockSignOut.mockResolvedValue(undefined);
    setCachedOmsIdentity({ xpBalance: null, isAdmin: false });
  });

  it("shows Log out button when signed in and clears OMS caches on confirmation", async () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", name: "Alice" } },
      isPending: false,
    });

    renderNav("/oms/season", { isAdmin: true, xpBalance: 350 });

    const logoutBtn = screen.getByRole("button", { name: "Log out" });
    fireEvent.click(logoutBtn);

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Log out of Open Minds Society?")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Log out" }));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });
    expect(mockResetOmsAuthTokenCache).toHaveBeenCalledTimes(1);
    expect(getCachedOmsIdentity()).toEqual({ xpBalance: null, isAdmin: false });
  });

  it("places Admin in the top header (not mobile bottom nav) for admins", () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "admin-1", name: "Admin" } },
      isPending: false,
    });

    renderNav("/oms/admin", { isAdmin: true });

    const header = screen.getByRole("banner", { name: "OMS Navigation" });
    const mobileNav = screen.getByRole("navigation", { name: "OMS Mobile Navigation" });
    const adminLinks = within(header).getAllByRole("link", { name: "Admin" });
    expect(adminLinks.length).toBeGreaterThanOrEqual(1);
    expect(adminLinks[0]).toHaveAttribute("href", "/oms/admin");
    expect(within(mobileNav).getByText("Season")).toBeInTheDocument();
    expect(within(mobileNav).getByText("Leaderboard")).toBeInTheDocument();
    expect(within(mobileNav).getByText("Swag")).toBeInTheDocument();
    expect(within(mobileNav).getByText("Profile")).toBeInTheDocument();
    expect(within(mobileNav).queryByText("Admin")).not.toBeInTheDocument();
  });

  it("renders Leaderboard (not Niches) in both desktop and mobile navigation", () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", name: "Alice" } },
      isPending: false,
    });

    renderNav("/oms/season?tab=standings");

    const desktopNav = screen.getByRole("navigation", { name: "OMS Desktop Navigation" });
    const mobileNav = screen.getByRole("navigation", { name: "OMS Mobile Navigation" });
    expect(within(desktopNav).getByRole("link", { name: "Leaderboard" })).toHaveAttribute(
      "href",
      "/oms/season?tab=standings"
    );
    expect(within(mobileNav).getByRole("link", { name: "Leaderboard" })).toHaveAttribute(
      "href",
      "/oms/season?tab=standings"
    );
    expect(within(desktopNav).queryByRole("link", { name: "Niches" })).not.toBeInTheDocument();
    expect(within(mobileNav).queryByRole("link", { name: "Niches" })).not.toBeInTheDocument();
  });

  it("shows Sign in link and hides navs and XP when signed out", () => {
    setCachedOmsIdentity({ xpBalance: 350, isAdmin: true });
    mockUseSession.mockReturnValue({
      data: null,
      isPending: false,
    });

    renderNav("/oms/season");

    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "OMS Desktop Navigation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "OMS Mobile Navigation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Leaderboard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Season" })).not.toBeInTheDocument();
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toBeInTheDocument();
  });
});

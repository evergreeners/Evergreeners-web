import { render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseSession, mockGetMe, mockGetPublicLeaderboard } = vi.hoisted(() => ({
  mockUseSession: vi.fn(),
  mockGetMe: vi.fn(),
  mockGetPublicLeaderboard: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => mockUseSession(),
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/omsApi", () => ({
  resetOmsAuthTokenCache: vi.fn(),
  omsApi: {
    getMe: () => mockGetMe(),
    getPublicLeaderboard: () => mockGetPublicLeaderboard(),
    acceptInvite: vi.fn(),
  },
}));

import OmsLanding from "@/pages/OmsLanding";

function renderLanding() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/oms"]}>
        <OmsLanding />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("OmsLanding", () => {
  beforeEach(() => {
    mockUseSession.mockReset();
    mockGetMe.mockReset();
    mockGetPublicLeaderboard.mockReset();
    mockGetPublicLeaderboard.mockResolvedValue({
      started: false,
      season: null,
      leaderboard: [],
    });
  });

  it("hides niches, standings, and OMS nav links when signed out", async () => {
    mockUseSession.mockReturnValue({ data: null, isPending: false });

    renderLanding();

    expect(await screen.findByText(/Open Minds\./i)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "OMS" })).toBeInTheDocument();
    expect(screen.getByText("Open Minds Society")).toBeInTheDocument();
    expect(screen.getByText("Sharper Craft.")).toBeInTheDocument();
    expect(screen.getByText("What the Society Does")).toBeInTheDocument();
    expect(screen.getByText("Debate")).toBeInTheDocument();
    expect(screen.getByText("Teach")).toBeInTheDocument();
    expect(screen.getByText("Converse")).toBeInTheDocument();
    expect(screen.getByText("Periodic Seasons")).toBeInTheDocument();

    // Niches (areas of inquiry), standings, and nav links are hidden when signed out
    expect(screen.queryByText("Six Areas of Inquiry")).not.toBeInTheDocument();
    expect(screen.queryByText("Tech & Innovation")).not.toBeInTheDocument();
    expect(screen.queryByText("Between Seasons")).not.toBeInTheDocument();
    expect(screen.queryByText("Season Standings")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "OMS Desktop Navigation" })).not.toBeInTheDocument();
    expect(mockGetPublicLeaderboard).not.toHaveBeenCalled();

    // No online status indicators or heavy season cards
    expect(screen.queryByText(/All systems normal/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Season 1 is live/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Verified Member/i)).not.toBeInTheDocument();

    expect(
      screen.getAllByRole("link", { name: /Sign in with Evergreeners/i }).length
    ).toBeGreaterThan(0);
  });

  it("renders the season leaderboard with member names when signed in and a season has started", async () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", name: "Amina" } },
      isPending: false,
    });
    mockGetMe.mockResolvedValue({
      hasAccess: true,
      isAdmin: false,
      isMember: true,
      hasAcceptedInvite: true,
      xpBalance: 500,
      pendingInvites: [],
    });
    mockGetPublicLeaderboard.mockResolvedValue({
      started: true,
      season: {
        id: 1,
        number: 1,
        name: "Season 1",
        status: "active",
        memberCount: 3,
        startsAt: "2026-01-10T00:00:00.000Z",
        endsAt: null,
      },
      leaderboard: [
        {
          rank: 1,
          name: "Amina Bello",
          username: "amina",
          image: null,
          points: 320,
          seasonXp: 320,
          wins: 3,
          battlesCompleted: 4,
        },
        {
          rank: 2,
          name: "Bola Ade",
          username: "bola",
          image: null,
          points: 240,
          seasonXp: 240,
          wins: 2,
          battlesCompleted: 4,
        },
        {
          rank: 3,
          name: "Chidi Okafor",
          username: "chidi",
          image: null,
          points: 180,
          seasonXp: 180,
          wins: 1,
          battlesCompleted: 3,
        },
      ],
    });

    renderLanding();

    expect(await screen.findByText("Season Standings")).toBeInTheDocument();
    expect(screen.getByText("Amina Bello")).toBeInTheDocument();
    expect(screen.getByText("Bola Ade")).toBeInTheDocument();
    expect(screen.getByText("Chidi Okafor")).toBeInTheDocument();
    expect(screen.getByText("320 XP")).toBeInTheDocument();
    expect(screen.getByText("240 XP")).toBeInTheDocument();
    expect(screen.getByText("180 XP")).toBeInTheDocument();
    const aminaRow = screen.getByText("Amina Bello").closest("li");
    expect(aminaRow).not.toBeNull();
    expect(within(aminaRow!).getByText("01")).toBeInTheDocument();
    expect(screen.queryByText("Between Seasons")).not.toBeInTheDocument();
  });

  it("renders tied competition ranks and prizes-not-finalized notice when signed in", async () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", name: "Amina" } },
      isPending: false,
    });
    mockGetMe.mockResolvedValue({
      hasAccess: true,
      isAdmin: false,
      isMember: true,
      hasAcceptedInvite: true,
      xpBalance: 200,
      pendingInvites: [],
    });
    mockGetPublicLeaderboard.mockResolvedValue({
      started: true,
      prizesFinalized: false,
      season: {
        id: 2,
        number: 2,
        name: "Season 2",
        status: "active",
        memberCount: 3,
        startsAt: null,
        endsAt: null,
      },
      leaderboard: [
        { rank: 1, tied: true, name: "Amina Bello", username: "amina", image: null, points: 200, seasonXp: 200, wins: 2, battlesCompleted: 2, prizeLabel: "1st Place" },
        { rank: 1, tied: true, name: "Bola Ade", username: "bola", image: null, points: 200, seasonXp: 200, wins: 2, battlesCompleted: 2, prizeLabel: "1st Place" },
        { rank: 3, tied: false, name: "Chidi Okafor", username: "chidi", image: null, points: 100, seasonXp: 100, wins: 1, battlesCompleted: 2, prizeLabel: "3rd Place" },
      ],
    });

    renderLanding();

    expect(await screen.findByText(/Prizes yet to be finalized/i)).toBeInTheDocument();
    expect(screen.getAllByText("01 =").length).toBe(2);
    expect(screen.getAllByText("1st Place").length).toBe(2);
    expect(screen.getByText("3rd Place")).toBeInTheDocument();
  });

  it("renders Next Season Forming fallback for a draft season without exposing a leaderboard when signed in", async () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", name: "Amina" } },
      isPending: false,
    });
    mockGetMe.mockResolvedValue({
      hasAccess: true,
      isAdmin: false,
      isMember: true,
      hasAcceptedInvite: true,
      xpBalance: 0,
      pendingInvites: [],
    });
    mockGetPublicLeaderboard.mockResolvedValue({
      started: false,
      season: {
        id: 2,
        number: 2,
        name: "Season 2",
        status: "draft",
        memberCount: 4,
        startsAt: null,
        endsAt: null,
      },
      leaderboard: [],
    });

    renderLanding();

    expect(await screen.findByText("Next Season Forming")).toBeInTheDocument();
    expect(screen.getByText(/Season 2 is preparing its roster with 4 members seated/i)).toBeInTheDocument();
    expect(screen.queryByText("Season Standings")).not.toBeInTheDocument();
  });

  it("renders Open Season Hub CTA when signed in as a member", async () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", name: "Amina" } },
      isPending: false,
    });
    mockGetMe.mockResolvedValue({
      hasAccess: true,
      isAdmin: false,
      isMember: true,
      hasAcceptedInvite: true,
      xpBalance: 420,
      pendingInvites: [],
    });

    renderLanding();

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: /Open Season Hub/i }).length).toBeGreaterThan(0);
    });
  });
});

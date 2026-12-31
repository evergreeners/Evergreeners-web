import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseSession, mockGetSeason, mockGetHolidayMode } = vi.hoisted(() => ({
  mockUseSession: vi.fn(),
  mockGetSeason: vi.fn(),
  mockGetHolidayMode: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => mockUseSession(),
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/omsApi", () => ({
  resetOmsAuthTokenCache: vi.fn(),
  omsApi: {
    getHolidayMode: () => mockGetHolidayMode(),
    getSeason: () => mockGetSeason(),
    getMyInvites: vi.fn().mockResolvedValue({ invites: [] }),
    acceptInvite: vi.fn(),
  },
}));

vi.mock("@/components/oms/OmsWinterCanvas", () => ({
  OmsWinterCanvas: () => null,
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
    mockGetSeason.mockReset();
    mockGetHolidayMode.mockResolvedValue({ holidayEnabled: false });
  });

  it("renders guest hero, 3-stage OMS v2 arc, priority XP, and interactive Focus explorer", async () => {
    mockUseSession.mockReturnValue({ data: null, isPending: false });

    renderLanding();

    expect(
      await screen.findByText("A private circle for sharp arguments and honest craft.")
    ).toBeInTheDocument();
    expect(screen.getByText("Battles")).toBeInTheDocument();
    expect(screen.getByText("Open Session")).toBeInTheDocument();
    expect(screen.getByText("Open Dialogue")).toBeInTheDocument();
    expect(screen.getByText("+120 XP")).toBeInTheDocument();
    expect(screen.getByText("+80 XP")).toBeInTheDocument();

    // Default Focus shows Tech sub-niches
    expect(screen.getByText("Backend & Systems")).toBeInTheDocument();

    // Switch Focus tab
    fireEvent.click(screen.getByRole("tab", { name: "Business & Entrepreneurship" }));
    expect(screen.getByText("Startups & Strategy")).toBeInTheDocument();
    expect(screen.getByText("Product Management")).toBeInTheDocument();

    // Guest sees Sign in CTA
    expect(screen.getByRole("link", { name: /Sign in with Evergreeners/i })).toBeInTheDocument();
  });

  it("renders live member card with Open Season Hub CTA when signed in", async () => {
    window.localStorage.setItem("oms_v2_flashcard_seen_v1:u1", "1");
    mockUseSession.mockReturnValue({
      data: { user: { id: "u1", name: "Amina" } },
      isPending: false,
    });
    mockGetSeason.mockResolvedValue({
      seasons: [],
      activeSeason: {
        id: 1,
        number: 1,
        name: "Season 1",
        status: "draft",
        flowVersion: 2,
        lockedAt: null,
        endsAt: null,
        createdAt: "2026-12-31T00:00:00.000Z",
      },
      members: [{ id: 1 }, { id: 2 }],
      battles: [],
      episodes: [],
      leaderboard: [],
      awards: null,
      categories: [],
      currentUser: {
        id: "u1",
        name: "Amina",
        username: "amina",
        image: null,
        role: "user",
        isOmsAdmin: false,
        xpBalance: 420,
        memberId: 1,
      },
    });

    renderLanding();

    await waitFor(() => {
      expect(screen.getByText("Season 1 is live")).toBeInTheDocument();
    });
    expect(screen.getByText(/2 members on roster/i)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Open Season Hub/i }).length).toBeGreaterThan(0);
  });
});

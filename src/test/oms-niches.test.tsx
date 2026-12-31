import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OmsSeasonPayload } from "@/lib/omsApi";
import { OMS_FOCUS_CATALOGUE } from "@/lib/omsNiches";

const { mockUseSession, mockGetSeason, mockSaveMyNiches } = vi.hoisted(() => ({
  mockUseSession: vi.fn(),
  mockGetSeason: vi.fn(),
  mockSaveMyNiches: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => mockUseSession(),
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/omsApi", () => ({
  resetOmsAuthTokenCache: vi.fn(),
  omsApi: {
    getNiches: (seasonId?: number) => mockGetSeason(seasonId),
    getSeason: (seasonId?: number) => mockGetSeason(seasonId),
    saveMyNiches: (seasonId: number, choices: unknown[]) =>
      mockSaveMyNiches(seasonId, choices),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import OmsNiches from "@/pages/OmsNiches";

function buildSeasonPayload(overrides?: Partial<OmsSeasonPayload>): OmsSeasonPayload {
  return {
    seasons: [
      {
        id: 1,
        number: 1,
        name: "Season 1",
        status: "draft",
        flowVersion: 2,
        isClosedTest: false,
        lockedAt: null,
        startsAt: null,
        stage1EndsAt: null,
        stage2EndsAt: null,
        endsAt: null,
      },
    ],
    activeSeason: {
      id: 1,
      number: 1,
      name: "Season 1",
      status: "draft",
      flowVersion: 2,
      isClosedTest: false,
      lockedAt: null,
      startsAt: null,
      stage1EndsAt: null,
      stage2EndsAt: null,
      endsAt: null,
    },
    members: [],
    battles: [],
    episodes: [],
    leaderboard: [],
    awards: null,
    categories: [],
    focusCatalogue: OMS_FOCUS_CATALOGUE,
    myNiches: [],
    memberNichesByUserId: {},
    currentUser: {
      id: "user-1",
      name: "Alice",
      email: "alice@evergreeners.dev",
      username: "alice",
      image: null,
      role: "user",
      isOmsAdmin: false,
      xpBalance: 120,
      memberId: 1,
    },
    ...overrides,
  } as OmsSeasonPayload;
}

function renderNiches() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/oms/niches"]}>
        <OmsNiches />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("OmsNiches page", () => {
  beforeEach(() => {
    mockUseSession.mockReset();
    mockGetSeason.mockReset();
    mockSaveMyNiches.mockReset();
    mockUseSession.mockReturnValue({
      data: { user: { id: "user-1", name: "Alice" } },
      isPending: false,
    });
    mockGetSeason.mockResolvedValue(buildSeasonPayload());
    mockSaveMyNiches.mockImplementation(async (_seasonId: number, choices: unknown[]) => ({
      ok: true,
      choices,
    }));
  });

  it("renders the niche editor and saves ranked priorities for the active season", async () => {
    renderNiches();

    expect(await screen.findByText("Your Focus & Sub-Niche Priorities")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: /Focus & Sub-Niche Priorities/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Select All" }));
    fireEvent.click(
      screen.getByRole("button", { name: /Save Priorities \(\d+\)/ })
    );

    await waitFor(() => {
      expect(mockSaveMyNiches).toHaveBeenCalledTimes(1);
    });
    expect(mockSaveMyNiches.mock.calls[0][0]).toBe(1);
    expect(mockSaveMyNiches.mock.calls[0][1].length).toBeGreaterThan(0);
  });

  it("shows the closed-test notice and keeps the picker read-only when locked", async () => {
    const lockedSeason = {
      id: 4,
      number: 4,
      name: "Season 4",
      status: "drawn" as const,
      flowVersion: 2 as const,
      isClosedTest: true,
      lockedAt: "2026-12-30T00:00:00.000Z",
      startsAt: null,
      stage1EndsAt: null,
      stage2EndsAt: null,
      endsAt: null,
    };
    mockGetSeason.mockResolvedValue(
      buildSeasonPayload({
        seasons: [lockedSeason],
        activeSeason: lockedSeason,
      })
    );

    renderNiches();

    expect(await screen.findByText(/Closed Testing Mode:/i)).toBeInTheDocument();
    expect(screen.getByText(/read-only for the draw/i)).toBeInTheDocument();
    expect(screen.getByText("Locked for Draw")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save Priorities/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("shows a sign-in prompt for signed-out visitors", async () => {
    mockUseSession.mockReturnValue({ data: null, isPending: false });

    renderNiches();

    expect(await screen.findByText("Sign in required")).toBeInTheDocument();
    expect(mockGetSeason).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from "vitest";
import { type ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OmsXpHistory } from "@/components/oms/OmsXpHistory";
import type { OmsBattleInfo, OmsEpisodeInfo, OmsMyXpResponse, OmsXpEntry } from "@/lib/omsApi";
import {
  formatXpAmount,
  formatXpEntryDate,
  getXpReasonMeta,
  sortXpEntries,
} from "@/lib/omsXp";

function makeEntry(overrides: Partial<OmsXpEntry> = {}): OmsXpEntry {
  return {
    id: 1,
    userId: "user-1",
    seasonId: 1,
    amount: 40,
    reason: "battle_finish",
    battleId: 10,
    episodeId: null,
    redemptionId: null,
    idempotencyKey: "key-1",
    createdAt: "2026-01-02T12:00:00.000Z",
    ...overrides,
  };
}

function renderHistory(
  props: Partial<ComponentProps<typeof OmsXpHistory>> = {}
) {
  return render(
    <MemoryRouter>
      <OmsXpHistory
        data={null}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        {...props}
      />
    </MemoryRouter>
  );
}

describe("omsXp helpers", () => {
  it("formats signed XP amounts", () => {
    expect(formatXpAmount(40)).toBe("+40 XP");
    expect(formatXpAmount(100)).toBe("+100 XP");
    expect(formatXpAmount(30)).toBe("+30 XP");
    expect(formatXpAmount(50)).toBe("+50 XP");
    expect(formatXpAmount(-200)).toBe("-200 XP");
    expect(formatXpAmount(1000)).toBe(`+${(1000).toLocaleString()} XP`);
    expect(formatXpAmount(0)).toBe("0 XP");
  });

  it("maps supported XP reasons to readable labels", () => {
    expect(getXpReasonMeta("battle_finish").label).toBe("Battle Completed");
    expect(getXpReasonMeta("battle_win").label).toBe("Battle Won");
    expect(getXpReasonMeta("battle_judge").label).toBe("Battle Judging");
    expect(getXpReasonMeta("battle_peer").label).toBe("Battle Peer Votes");
    expect(getXpReasonMeta("episode").label).toBe("Episode Activity");
    expect(getXpReasonMeta("reward_redemption").label).toBe("Reward Redemption");
  });

  it("humanizes unknown XP reasons without exposing raw enum strings", () => {
    const meta = getXpReasonMeta("future_bonus");
    expect(meta.label).toBe("Future Bonus");
    expect(meta.label).not.toContain("_");
    expect(getXpReasonMeta("toString").label).toBe("ToString");
    expect(getXpReasonMeta(null).label).toBe("XP Activity");
  });

  it("sorts entries newest first deterministically without mutating the input", () => {
    const entries = [
      makeEntry({ id: 1, createdAt: "2026-01-01T00:00:00.000Z" }),
      makeEntry({ id: 2, createdAt: "2026-01-03T00:00:00.000Z" }),
      makeEntry({ id: 3, createdAt: "2026-01-02T00:00:00.000Z" }),
      makeEntry({ id: 4, createdAt: "2026-01-02T00:00:00.000Z" }),
      makeEntry({ id: 5, createdAt: "not-a-date" }),
    ];
    const originalOrder = entries.map((entry) => entry.id);

    const sorted = sortXpEntries(entries);

    expect(sorted.map((entry) => entry.id)).toEqual([2, 4, 3, 1, 5]);
    expect(entries.map((entry) => entry.id)).toEqual(originalOrder);
  });

  it("formats dates safely and falls back for invalid values", () => {
    const iso = "2026-01-02T12:00:00.000Z";
    expect(formatXpEntryDate(iso)).toBe(new Date(iso).toLocaleDateString());
    expect(formatXpEntryDate("not-a-date")).toBe("Date unavailable");
    expect(formatXpEntryDate(null)).toBe("Date unavailable");
  });
});

describe("OmsXpHistory", () => {
  it("renders balance, labeled signed entries, references, and newest-first order", () => {
    const onOpenBattle = vi.fn();
    const battles: OmsBattleInfo[] = [
      {
        id: 10,
        seasonId: 1,
        pairingId: 1,
        topic: "Topic One",
        category: "cat",
        topicStatus: "approved",
        topicApprovedBy: null,
        scheduledAt: null,
        rescheduleCount: 0,
        status: "completed",
        forfeitedByMemberId: null,
        winnerMemberId: 1,
        memberAAvgScore: 80,
        memberBAvgScore: 70,
        completedAt: "2026-01-02T12:00:00.000Z",
        memberAId: 1,
        memberBId: 2,
        topicPickerId: 1,
        memberA: null,
        memberB: null,
        topicPicker: null,
        judges: [],
        scores: [],
      },
    ];
    const episodes: OmsEpisodeInfo[] = [
      {
        id: 7,
        seasonId: 1,
        memberAId: 1,
        memberBId: 2,
        format: "podcast",
        title: "Finale Pod",
        recordingUrl: null,
        recordedAt: "2026-01-04T12:00:00.000Z",
      },
    ];
    const data: OmsMyXpResponse = {
      balance: 240,
      entries: [
        makeEntry({
          id: 1,
          amount: 40,
          reason: "battle_finish",
          battleId: 10,
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
        makeEntry({
          id: 5,
          amount: -200,
          reason: "reward_redemption",
          battleId: null,
          redemptionId: 3,
          createdAt: "2026-01-05T00:00:00.000Z",
        }),
        makeEntry({
          id: 3,
          amount: 30,
          reason: "battle_judge",
          battleId: 11,
          createdAt: "2026-01-03T00:00:00.000Z",
        }),
        makeEntry({
          id: 4,
          amount: 50,
          reason: "episode",
          battleId: null,
          episodeId: 7,
          createdAt: "2026-01-04T00:00:00.000Z",
        }),
        makeEntry({
          id: 2,
          amount: 100,
          reason: "battle_win",
          battleId: 10,
          createdAt: "2026-01-02T00:00:00.000Z",
        }),
      ],
    };

    renderHistory({ data, battles, episodes, onOpenBattle });

    expect(screen.getByText("240 XP")).toBeInTheDocument();
    expect(screen.getByText("Battle Completed")).toBeInTheDocument();
    expect(screen.getByText("Battle Won")).toBeInTheDocument();
    expect(screen.getByText("Battle Judging")).toBeInTheDocument();
    expect(screen.getByText("Episode Activity")).toBeInTheDocument();
    expect(screen.getByText("Reward Redemption")).toBeInTheDocument();
    expect(screen.getByText("+40 XP")).toBeInTheDocument();
    expect(screen.getByText("+100 XP")).toBeInTheDocument();
    expect(screen.getByText("+30 XP")).toBeInTheDocument();
    expect(screen.getByText("+50 XP")).toBeInTheDocument();
    expect(screen.getByText("-200 XP")).toBeInTheDocument();
    expect(screen.getByText(/Episode #7 · Finale Pod/)).toBeInTheDocument();

    const redemptionLink = screen.getByRole("link", { name: /Reward redemption #3/ });
    expect(redemptionLink).toHaveAttribute("href", "/oms/rewards");

    const battleButton = screen.getAllByRole("button", { name: /Battle #10 · Topic One/ })[0];
    fireEvent.click(battleButton);
    expect(onOpenBattle).toHaveBeenCalledWith(battles[0]);
    expect(screen.getByText("Battle #11")).toBeInTheDocument();

    const items = screen.getAllByRole("listitem").map((item) => item.textContent ?? "");
    expect(items[0]).toContain("Reward Redemption");
    expect(items[1]).toContain("Episode Activity");
    expect(items[2]).toContain("Battle Judging");
    expect(items[3]).toContain("Battle Won");
    expect(items[4]).toContain("Battle Completed");
  });

  it("shows loading skeleton while fetching", () => {
    const { container } = renderHistory({ loading: true });
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.getByText("Loading XP history...")).toBeInTheDocument();
  });

  it("shows an error state with a retry action", () => {
    const onRetry = vi.fn();
    renderHistory({ loading: false, error: true, onRetry });

    expect(screen.getByText("Unable to load XP history")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows balance and an empty state when there are no entries", () => {
    renderHistory({ data: { balance: 120, entries: [] } });

    expect(screen.getByText("120 XP")).toBeInTheDocument();
    expect(screen.getByText("No XP history yet")).toBeInTheDocument();
  });

  it("shows fallback references and safe dates for incomplete ledger rows", () => {
    renderHistory({
      data: {
        balance: 40,
        entries: [
          makeEntry({
            id: 9,
            battleId: null,
            createdAt: "not-a-date",
          }),
        ],
      },
    });

    expect(screen.getByText("Reference unavailable")).toBeInTheDocument();
    expect(screen.getByText("Date unavailable")).toBeInTheDocument();
  });

  it("displays per-season battleNumber instead of raw global battleId", () => {
    renderHistory({
      data: {
        balance: 18,
        entries: [
          makeEntry({
            id: 21,
            amount: 18,
            reason: "battle_peer",
            battleId: 342,
            battleNumber: 3,
          }),
        ],
      },
    });

    expect(screen.getByText("Battle Peer Votes")).toBeInTheDocument();
    expect(screen.getByText("Battle #3")).toBeInTheDocument();
    expect(screen.queryByText("Battle #342")).not.toBeInTheDocument();
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OmsStandingsView } from "@/components/oms/OmsStandingsView";
import { OmsFixturesBoard } from "@/components/oms/OmsFixturesBoard";
import type { OmsBattleInfo, OmsLeaderboardRow } from "@/lib/omsApi";

const mockLeaderboard: OmsLeaderboardRow[] = [
  {
    rank: 1,
    memberId: 1,
    userId: "u1",
    name: "Amina Bello",
    username: "amina",
    image: null,
    totalXp: 320,
    seasonXp: 320,
    battleXp: 200,
    openSessionXp: 20,
    openDialogueXp: 100,
    wins: 2,
    battlesCompleted: 2,
    judgedCount: 1,
    categoriesCovered: [],
  },
  {
    rank: 2,
    memberId: 2,
    userId: "u2",
    name: "Bola Ade",
    username: "bola",
    image: null,
    totalXp: 140,
    seasonXp: 140,
    battleXp: 100,
    openSessionXp: 40,
    openDialogueXp: 0,
    wins: 1,
    battlesCompleted: 2,
    judgedCount: 3,
    categoriesCovered: [],
  },
];

describe("OmsStandingsView", () => {
  it("renders top-3 podium, pinned user standing, and switches leaderboard modes", () => {
    const onSelectBreakdown = vi.fn();
    render(
      <OmsStandingsView
        leaderboard={mockLeaderboard}
        flowVersion={2}
        currentUserId="u2"
        onSelectBreakdown={onSelectBreakdown}
      />
    );

    expect(screen.getByLabelText("Your current standing")).toBeInTheDocument();
    expect(screen.getByLabelText("Top 3 Podium")).toBeInTheDocument();
    expect(screen.getByLabelText("Season XP distribution")).toBeInTheDocument();
    expect(screen.getByText(/Your Standing · Bola Ade/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Judges/i }));
    expect(screen.getAllByText("3 judged").length).toBeGreaterThan(0);
  });
});

describe("OmsFixturesBoard", () => {
  it("groups fixtures by stage with progress indicators, PR #286 badges, and opens battle on click", () => {
    const onOpenBattle = vi.fn();
    const memberA = {
      id: 1,
      seasonId: 1,
      userId: "u1",
      displayName: "Amina",
      createdAt: "2026-01-01T00:00:00Z",
      name: "Amina",
      username: "amina",
      image: null,
      role: "member",
    };
    const memberB = {
      id: 2,
      seasonId: 1,
      userId: "u2",
      displayName: "Bola",
      createdAt: "2026-01-01T00:00:00Z",
      name: "Bola",
      username: "bola",
      image: null,
      role: "member",
    };
    const battles: OmsBattleInfo[] = [
      {
        id: 10,
        battleNumber: 1,
        seasonId: 1,
        pairingId: 1,
        battleFormat: "submission",
        topic: null,
        category: null,
        topicStatus: "pending",
        topicApprovedBy: null,
        scheduledAt: null,
        rescheduleCount: 0,
        status: "scheduled",
        forfeitedByMemberId: null,
        winnerMemberId: null,
        memberAAvgScore: null,
        memberBAvgScore: null,
        completedAt: null,
        memberAId: 1,
        memberBId: 2,
        topicPickerId: 1,
        memberA,
        memberB,
        topicPicker: memberA,
        judges: [],
        scores: [],
      },
    ];

    render(
      <OmsFixturesBoard
        battles={battles}
        currentMemberId={1}
        onOpenBattle={onOpenBattle}
      />
    );

    expect(screen.getByLabelText("Fixture stage overview")).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();
    expect(screen.getByText("Submission")).toBeInTheDocument();
    expect(screen.getByLabelText("Fixture progress: 1/3 Topic")).toBeInTheDocument();
    expect(screen.getByText("Amina")).toBeInTheDocument();
    expect(screen.getByText("Bola")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Amina"));
    expect(onOpenBattle).toHaveBeenCalledWith(battles[0]);
  });
});

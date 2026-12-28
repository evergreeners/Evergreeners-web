export interface OmsLeaderboardMemberLike {
    id: number;
    userId: string;
    displayName: string;
    name: string;
    username: string | null;
    image: string | null;
}

export interface OmsLeaderboardBattleLike {
    memberAId: number;
    memberBId: number;
    category: string | null;
    topicStatus: string;
    status: string;
    winnerMemberId: number | null;
}

export interface OmsLeaderboardScoreLike {
    judgeMemberId: number;
}

export interface OmsLeaderboardRow {
    memberId: number;
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    totalXp: number;
    seasonXp: number;
    wins: number;
    battlesCompleted: number;
    judgedCount: number;
    categoriesCovered: string[];
}

export interface BuildOmsLeaderboardInput {
    members: OmsLeaderboardMemberLike[];
    battles: OmsLeaderboardBattleLike[];
    scores: OmsLeaderboardScoreLike[];
    xpTotalByUserId: ReadonlyMap<string, number>;
    seasonXpByUserId?: ReadonlyMap<string, number>;
}

/**
 * Builds season standings using ledger-summed XP balances (which carry over
 * across seasons) and season-specific battle/judging activity.
 */
export function buildOmsLeaderboardRows(input: BuildOmsLeaderboardInput): OmsLeaderboardRow[] {
    const categoriesByMember = new Map<number, Set<string>>();
    const winsByMember = new Map<number, number>();
    const battlesCompletedByMember = new Map<number, number>();
    const judgedCountByMember = new Map<number, number>();

    for (const battle of input.battles) {
        if (
            battle.category &&
            (battle.topicStatus === 'approved' || battle.status === 'completed')
        ) {
            if (!categoriesByMember.has(battle.memberAId)) {
                categoriesByMember.set(battle.memberAId, new Set());
            }
            if (!categoriesByMember.has(battle.memberBId)) {
                categoriesByMember.set(battle.memberBId, new Set());
            }
            categoriesByMember.get(battle.memberAId)!.add(battle.category);
            categoriesByMember.get(battle.memberBId)!.add(battle.category);
        }

        if (battle.status === 'completed' || battle.status === 'forfeit') {
            battlesCompletedByMember.set(
                battle.memberAId,
                (battlesCompletedByMember.get(battle.memberAId) ?? 0) + 1
            );
            battlesCompletedByMember.set(
                battle.memberBId,
                (battlesCompletedByMember.get(battle.memberBId) ?? 0) + 1
            );
            if (battle.winnerMemberId) {
                winsByMember.set(
                    battle.winnerMemberId,
                    (winsByMember.get(battle.winnerMemberId) ?? 0) + 1
                );
            }
        }
    }

    for (const score of input.scores) {
        judgedCountByMember.set(
            score.judgeMemberId,
            (judgedCountByMember.get(score.judgeMemberId) ?? 0) + 1
        );
    }

    return input.members
        .map((member) => {
            const totalXp = input.xpTotalByUserId.get(member.userId) ?? 0;
            const seasonXp = input.seasonXpByUserId
                ? (input.seasonXpByUserId.get(member.userId) ?? 0)
                : totalXp;
            return {
                memberId: member.id,
                userId: member.userId,
                name: member.displayName || member.name,
                username: member.username,
                image: member.image,
                totalXp,
                seasonXp,
                wins: winsByMember.get(member.id) ?? 0,
                battlesCompleted: battlesCompletedByMember.get(member.id) ?? 0,
                judgedCount: judgedCountByMember.get(member.id) ?? 0,
                categoriesCovered: Array.from(categoriesByMember.get(member.id) ?? []),
            };
        })
        .sort((a, b) => b.totalXp - a.totalXp || b.wins - a.wins || a.memberId - b.memberId);
}

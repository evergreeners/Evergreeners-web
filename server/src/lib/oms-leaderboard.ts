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
    judgeMemberId: number | null;
}

export interface OmsLeaderboardEventItem {
    id: string;
    stage: 'battle' | 'open_session' | 'open_dialogue' | 'judge_bonus' | 'episode';
    label: string;
    points: number;
    createdAt: string;
    meta?: string | null;
}

export interface OmsLeaderboardRow {
    rank: number;
    tied: boolean;
    memberId: number;
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    totalXp: number;
    seasonXp: number;
    battleXp: number;
    openSessionXp: number;
    openDialogueXp: number;
    judgeXp: number;
    wins: number;
    battlesCompleted: number;
    judgedCount: number;
    categoriesCovered: string[];
    eventBreakdown: OmsLeaderboardEventItem[];
}

export interface BuildOmsLeaderboardInput {
    members: OmsLeaderboardMemberLike[];
    battles: OmsLeaderboardBattleLike[];
    scores: OmsLeaderboardScoreLike[];
    xpTotalByUserId: ReadonlyMap<string, number>;
    seasonXpByUserId?: ReadonlyMap<string, number>;
    eventBreakdownByUserId?: ReadonlyMap<string, OmsLeaderboardEventItem[]>;
    hideJudgeCounts?: boolean;
}

export const OMS_STARTED_SEASON_STATUSES = new Set(['drawn', 'active', 'completed']);

export function isOmsSeasonStartedStatus(status: string | null | undefined): boolean {
    return Boolean(status && OMS_STARTED_SEASON_STATUSES.has(status));
}

export interface OmsPublicLeaderboardEntry {
    rank: number;
    tied: boolean;
    name: string;
    username: string | null;
    image: string | null;
    points: number;
    seasonXp: number;
    wins: number;
    battlesCompleted: number;
    prizeLabel?: string | null;
}

export interface OmsPublicLeaderboardSeason {
    id: number;
    number: number;
    name: string;
    status: 'draft' | 'locked' | 'drawn' | 'active' | 'completed';
    memberCount: number;
    startsAt: string | null;
    endsAt: string | null;
}

export interface OmsPublicLeaderboardPayload {
    started: boolean;
    season: OmsPublicLeaderboardSeason | null;
    leaderboard: OmsPublicLeaderboardEntry[];
    prizesFinalized?: boolean;
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    return value;
}

export function buildPublicOmsLeaderboardPayload(input: {
    season: {
        id: number;
        number: number;
        name: string;
        status: string;
        startsAt?: Date | string | null;
        endsAt?: Date | string | null;
    } | null;
    memberCount: number;
    rows: OmsLeaderboardRow[];
    prizesFinalized?: boolean;
    resolvePrizeLabel?: (rank: number) => string | null;
}): OmsPublicLeaderboardPayload {
    if (!input.season) {
        return {
            started: false,
            season: null,
            leaderboard: [],
            ...(input.prizesFinalized !== undefined ? { prizesFinalized: input.prizesFinalized } : {}),
        };
    }

    const started = isOmsSeasonStartedStatus(input.season.status) && input.rows.length > 0;
    const season: OmsPublicLeaderboardSeason = {
        id: input.season.id,
        number: input.season.number,
        name: input.season.name,
        status: input.season.status as OmsPublicLeaderboardSeason['status'],
        memberCount: input.memberCount,
        startsAt: toIsoOrNull(input.season.startsAt),
        endsAt: toIsoOrNull(input.season.endsAt),
    };

    if (!started) {
        return {
            started: false,
            season,
            leaderboard: [],
            ...(input.prizesFinalized !== undefined ? { prizesFinalized: input.prizesFinalized } : {}),
        };
    }

    return {
        started: true,
        season,
        ...(input.prizesFinalized !== undefined ? { prizesFinalized: input.prizesFinalized } : {}),
        leaderboard: input.rows.map((row, idx) => {
            const rank = typeof row.rank === 'number' && row.rank >= 1 ? row.rank : idx + 1;
            const prizeLabel = input.resolvePrizeLabel ? input.resolvePrizeLabel(rank) : undefined;
            return {
                rank,
                tied: Boolean(row.tied),
                name: row.name,
                username: row.username,
                image: row.image,
                points: row.totalXp,
                seasonXp: row.seasonXp,
                wins: row.wins,
                battlesCompleted: row.battlesCompleted,
                ...(prizeLabel !== undefined ? { prizeLabel } : {}),
            };
        }),
    };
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
        if (typeof score.judgeMemberId !== 'number') continue;
        judgedCountByMember.set(
            score.judgeMemberId,
            (judgedCountByMember.get(score.judgeMemberId) ?? 0) + 1
        );
    }

    const sorted = input.members
        .map((member) => {
            const totalXp = input.xpTotalByUserId.get(member.userId) ?? 0;
            const seasonXp = input.seasonXpByUserId
                ? (input.seasonXpByUserId.get(member.userId) ?? 0)
                : totalXp;
            const eventBreakdown = input.eventBreakdownByUserId?.get(member.userId) ?? [];
            let battleXp = 0;
            let openSessionXp = 0;
            let openDialogueXp = 0;
            let judgeXp = 0;
            for (const ev of eventBreakdown) {
                if (ev.stage === 'battle') battleXp += ev.points;
                else if (ev.stage === 'open_session') openSessionXp += ev.points;
                else if (ev.stage === 'open_dialogue' || ev.stage === 'episode') openDialogueXp += ev.points;
                else if (ev.stage === 'judge_bonus') judgeXp += ev.points;
            }
            return {
                rank: 1,
                tied: false,
                memberId: member.id,
                userId: member.userId,
                name: member.displayName || member.name,
                username: member.username,
                image: member.image,
                totalXp,
                seasonXp,
                battleXp,
                openSessionXp,
                openDialogueXp,
                judgeXp,
                wins: winsByMember.get(member.id) ?? 0,
                battlesCompleted: battlesCompletedByMember.get(member.id) ?? 0,
                judgedCount: input.hideJudgeCounts ? 0 : (judgedCountByMember.get(member.id) ?? 0),
                categoriesCovered: Array.from(categoriesByMember.get(member.id) ?? []),
                eventBreakdown,
            };
        })
        .sort((a, b) => b.totalXp - a.totalXp || b.wins - a.wins || a.memberId - b.memberId);

    // Standard competition ranking (1, 1, 3): members with equal totalXp share the same position & prize.
    const xpCounts = new Map<number, number>();
    for (const row of sorted) {
        xpCounts.set(row.totalXp, (xpCounts.get(row.totalXp) ?? 0) + 1);
    }
    let currentRank = 1;
    for (let i = 0; i < sorted.length; i += 1) {
        if (i > 0 && sorted[i].totalXp < sorted[i - 1].totalXp) {
            currentRank = i + 1;
        }
        sorted[i].rank = currentRank;
        sorted[i].tied = (xpCounts.get(sorted[i].totalXp) ?? 0) > 1;
    }

    return sorted;
}

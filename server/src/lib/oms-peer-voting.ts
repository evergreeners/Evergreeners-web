export const OMS_V2_BATTLE_PEER_VOTE_BUDGET = 10;
export const OMS_V2_BATTLE_PEER_VOTING_HOURS = 48;

export const OMS_BATTLE_FORMATS = ['live_session', 'submission'] as const;
export type OmsBattleFormat = (typeof OMS_BATTLE_FORMATS)[number];

export function isValidOmsBattleFormat(value: unknown): value is OmsBattleFormat {
    return value === 'live_session' || value === 'submission';
}

export function normalizeOmsBattleFormat(value: unknown): OmsBattleFormat {
    return value === 'submission' ? 'submission' : 'live_session';
}

/**
 * Validates Option 1 split-budget peer voting for a battle:
 * each neutral voter may distribute up to 10 XP total between Member A and Member B
 * (non-negative integers with memberAPoints + memberBPoints <= 10).
 */
export function validateBattlePeerVoteSplit(
    memberAPointsRaw: unknown,
    memberBPointsRaw: unknown
):
    | { ok: true; memberAPoints: number; memberBPoints: number }
    | { ok: false; error: string } {
    const memberAPoints = Number(memberAPointsRaw);
    const memberBPoints = Number(memberBPointsRaw);

    if (
        !Number.isInteger(memberAPoints) ||
        !Number.isInteger(memberBPoints) ||
        memberAPoints < 0 ||
        memberBPoints < 0 ||
        memberAPoints > OMS_V2_BATTLE_PEER_VOTE_BUDGET ||
        memberBPoints > OMS_V2_BATTLE_PEER_VOTE_BUDGET
    ) {
        return {
            ok: false,
            error: `Points for each participant must be whole numbers between 0 and ${OMS_V2_BATTLE_PEER_VOTE_BUDGET}.`,
        };
    }

    if (memberAPoints + memberBPoints > OMS_V2_BATTLE_PEER_VOTE_BUDGET) {
        return {
            ok: false,
            error: `Total split cannot exceed ${OMS_V2_BATTLE_PEER_VOTE_BUDGET} XP across both participants.`,
        };
    }

    return { ok: true, memberAPoints, memberBPoints };
}

export function computeBattlePeerVotingWindow(now: Date = new Date()): {
    opensAt: Date;
    closesAt: Date;
} {
    const opensAt = new Date(now.getTime());
    const closesAt = new Date(
        opensAt.getTime() + OMS_V2_BATTLE_PEER_VOTING_HOURS * 60 * 60 * 1000
    );
    return { opensAt, closesAt };
}

/**
 * Computes deterministic 1-indexed sequential battle numbers (#1..#N) scoped per season,
 * ordered by battle ID ascending within each season.
 */
export function buildPerSeasonBattleNumberMap(
    battles: ReadonlyArray<{ id: number; seasonId?: number | null }>
): Map<number, number> {
    const bySeason = new Map<number, number[]>();
    for (const battle of battles) {
        const key = typeof battle.seasonId === 'number' ? battle.seasonId : 0;
        const list = bySeason.get(key) ?? [];
        list.push(battle.id);
        bySeason.set(key, list);
    }

    const result = new Map<number, number>();
    for (const ids of bySeason.values()) {
        ids.sort((a, b) => a - b);
        ids.forEach((id, idx) => {
            result.set(id, idx + 1);
        });
    }
    return result;
}

/**
 * Orphaned deleted-season XP entries occur when a season is deleted and FK ON DELETE SET NULL
 * nulls out `season_id` on non-redemption ledger entries. Reward redemptions legitimately have
 * `seasonId === null`.
 */
export function isOrphanedDeletedSeasonXpEntry(entry: {
    seasonId: number | null;
    reason: string;
    redemptionId?: number | null;
}): boolean {
    return (
        entry.seasonId === null &&
        entry.reason !== 'reward_redemption' &&
        (entry.redemptionId === undefined || entry.redemptionId === null)
    );
}

export function filterActiveXpEntries<
    T extends { seasonId: number | null; reason: string; redemptionId?: number | null },
>(entries: ReadonlyArray<T>): T[] {
    return entries.filter((entry) => !isOrphanedDeletedSeasonXpEntry(entry));
}

/**
 * Strict zero-leak anonymous judges on OMS v2:
 * nobody—including admins—sees judge identities anywhere on v2 seasons.
 */
export function shouldHideV2JudgeIdentity(flowVersion: number): boolean {
    return flowVersion === 2;
}

export function maskV2BattleJudgeFields<
    T extends { judgeMemberId?: number | null; topicApprovedBy?: number | null },
>(battle: T, flowVersion: number): T {
    if (!shouldHideV2JudgeIdentity(flowVersion)) return battle;
    return {
        ...battle,
        judgeMemberId: null,
        topicApprovedBy: null,
    };
}

export interface V2DrawPreviewBattleLike {
    judgeMemberId: number | null;
    judgeName?: string | null;
}

export interface V2DrawPreviewSummaryLike {
    judgeCount: number;
}

export function maskV2DrawPreviewForZeroLeak<
    TBattle extends V2DrawPreviewBattleLike,
    TSummary extends V2DrawPreviewSummaryLike,
>(input: {
    battles: ReadonlyArray<TBattle>;
    memberSummaries: ReadonlyArray<TSummary>;
}): {
    battles: Array<TBattle & { judgeMemberId: null; judgeName: null; judgeAssigned: boolean }>;
    memberSummaries: Array<TSummary & { judgeCount: 0 }>;
} {
    return {
        battles: input.battles.map((b) => ({
            ...b,
            judgeAssigned: Boolean(b.judgeMemberId),
            judgeMemberId: null,
            judgeName: null,
        })),
        memberSummaries: input.memberSummaries.map((s) => ({
            ...s,
            judgeCount: 0 as const,
        })),
    };
}

function toTimestamp(value: Date | string | null | undefined): number | null {
    if (!value) return null;
    const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
    return Number.isNaN(ms) ? null : ms;
}

export function evaluateBattlePeerVotingEligibility(params: {
    flowVersion: number;
    battleStatus: string;
    memberAId: number;
    memberBId: number;
    voterMemberId: number | null;
    hasVoted: boolean;
    opensAt: Date | string | null;
    closesAt: Date | string | null;
    finalizedAt: Date | string | null;
    now?: Date;
}): { canVote: boolean; isWindowOpen: boolean; reason?: string } {
    if (params.flowVersion !== 2) {
        return { canVote: false, isWindowOpen: false, reason: 'Peer voting is only available on v2 seasons.' };
    }
    if (params.battleStatus !== 'completed') {
        return { canVote: false, isWindowOpen: false, reason: 'Peer voting opens once the battle is scored.' };
    }
    if (params.finalizedAt) {
        return { canVote: false, isWindowOpen: false, reason: 'Peer voting has already been finalized.' };
    }

    const nowMs = (params.now ?? new Date()).getTime();
    const opensMs = toTimestamp(params.opensAt);
    const closesMs = toTimestamp(params.closesAt);
    if (opensMs === null || closesMs === null) {
        return { canVote: false, isWindowOpen: false, reason: 'Peer voting window is not active for this battle.' };
    }
    if (nowMs < opensMs) {
        return { canVote: false, isWindowOpen: false, reason: 'Peer voting has not opened yet.' };
    }
    if (nowMs >= closesMs) {
        return { canVote: false, isWindowOpen: false, reason: 'The 48-hour peer voting window has closed.' };
    }

    if (!params.voterMemberId) {
        return { canVote: false, isWindowOpen: true, reason: 'Only seated season members can cast peer votes.' };
    }
    if (params.voterMemberId === params.memberAId || params.voterMemberId === params.memberBId) {
        return { canVote: false, isWindowOpen: true, reason: 'Battle participants cannot vote on their own battle.' };
    }
    if (params.hasVoted) {
        return { canVote: false, isWindowOpen: true, reason: 'You have already voted on this battle. Votes are irreversible.' };
    }

    return { canVote: true, isWindowOpen: true };
}

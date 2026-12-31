export const OMS_XP_BATTLE_FINISH = 40;
export const OMS_XP_BATTLE_WIN = 100;
export const OMS_XP_BATTLE_JUDGE = 30;
export const OMS_XP_EPISODE = 50;

export const OMS_V2_XP_BATTLE_WIN = 100;
export const OMS_V2_XP_BATTLE_PEER_MAX_PER_VOTER = 10;
export const OMS_V2_BATTLE_PEER_VOTING_HOURS = 48;
export const OMS_V2_XP_JUDGE_SEASON_BONUS = 30;
export const OMS_V2_XP_OPEN_SESSION_MAX_PER_VOTER = 20;
export const OMS_V2_OPEN_SESSION_VOTING_HOURS = 48;
export const OMS_V2_XP_OPEN_DIALOGUE = 100;

export type OmsXpAwardReason =
    | 'battle_finish'
    | 'battle_win'
    | 'battle_judge'
    | 'battle_peer'
    | 'episode'
    | 'open_session'
    | 'open_dialogue';

export interface OmsXpLedgerDraft {
    userId: string;
    seasonId: number | null;
    amount: number;
    reason: OmsXpAwardReason;
    battleId: number | null;
    episodeId: number | null;
    openSessionId?: number | null;
    openDialogueId?: number | null;
    idempotencyKey: string;
}

export function battleFinishXpKey(battleId: number, userId: string): string {
    return `battle:${battleId}:finish:${userId}`;
}

export function battleWinXpKey(battleId: number, userId: string): string {
    return `battle:${battleId}:win:${userId}`;
}

export function battleJudgeXpKey(battleId: number, userId: string): string {
    return `battle:${battleId}:judge:${userId}`;
}

export function episodeXpKey(episodeId: number, userId: string): string {
    return `episode:${episodeId}:${userId}`;
}

export function v2BattleWinXpKey(battleId: number, userId: string): string {
    return `v2:battle:${battleId}:win:${userId}`;
}

export function v2BattlePeerXpKey(battleId: number, userId: string): string {
    return `v2:battle:${battleId}:peer:${userId}`;
}

export function v2SeasonJudgeBonusXpKey(seasonId: number, battleId: number, userId: string): string {
    return `v2:season:${seasonId}:battle:${battleId}:judge:${userId}`;
}

export function v2OpenSessionXpKey(openSessionId: number, userId: string): string {
    return `v2:open_session:${openSessionId}:${userId}`;
}

export function v2OpenDialogueXpKey(openDialogueId: number, userId: string): string {
    return `v2:open_dialogue:${openDialogueId}:${userId}`;
}

function uniqueUserIds(userIds: string[]): string[] {
    return Array.from(new Set(userIds.filter((id) => typeof id === 'string' && id.length > 0)));
}

export interface ScoredBattleXpInput {
    battleId: number;
    seasonId: number;
    memberAId: number;
    memberBId: number;
    memberAUserId: string;
    memberBUserId: string;
    winnerMemberId: number | null;
    judgeUserIds: string[];
}

/**
 * Plans append-only XP entries for a scored battle:
 * - both participants earn +40 for finishing;
 * - the winner earns +100, except on a tie (winnerMemberId === null);
 * - each assigned judge earns +30.
 */
export function planScoredBattleXp(input: ScoredBattleXpInput): OmsXpLedgerDraft[] {
    const entries: OmsXpLedgerDraft[] = [
        {
            userId: input.memberAUserId,
            seasonId: input.seasonId,
            amount: OMS_XP_BATTLE_FINISH,
            reason: 'battle_finish',
            battleId: input.battleId,
            episodeId: null,
            idempotencyKey: battleFinishXpKey(input.battleId, input.memberAUserId),
        },
        {
            userId: input.memberBUserId,
            seasonId: input.seasonId,
            amount: OMS_XP_BATTLE_FINISH,
            reason: 'battle_finish',
            battleId: input.battleId,
            episodeId: null,
            idempotencyKey: battleFinishXpKey(input.battleId, input.memberBUserId),
        },
    ];

    const winnerUserId =
        input.winnerMemberId === input.memberAId
            ? input.memberAUserId
            : input.winnerMemberId === input.memberBId
              ? input.memberBUserId
              : null;

    // Ties keep winnerMemberId === null, so no win bonus is awarded.
    if (winnerUserId) {
        entries.push({
            userId: winnerUserId,
            seasonId: input.seasonId,
            amount: OMS_XP_BATTLE_WIN,
            reason: 'battle_win',
            battleId: input.battleId,
            episodeId: null,
            idempotencyKey: battleWinXpKey(input.battleId, winnerUserId),
        });
    }

    for (const judgeUserId of uniqueUserIds(input.judgeUserIds)) {
        entries.push({
            userId: judgeUserId,
            seasonId: input.seasonId,
            amount: OMS_XP_BATTLE_JUDGE,
            reason: 'battle_judge',
            battleId: input.battleId,
            episodeId: null,
            idempotencyKey: battleJudgeXpKey(input.battleId, judgeUserId),
        });
    }

    return entries;
}

export interface ForfeitBattleXpInput {
    battleId: number;
    seasonId: number;
    winnerUserId: string | null | undefined;
}

/**
 * Plans XP for a forfeited battle. Only the winner is paid: +40 for the
 * finish and +100 for the win. The forfeiting member and judges earn nothing.
 */
export function planForfeitBattleXp(input: ForfeitBattleXpInput): OmsXpLedgerDraft[] {
    if (!input.winnerUserId) return [];

    return [
        {
            userId: input.winnerUserId,
            seasonId: input.seasonId,
            amount: OMS_XP_BATTLE_FINISH,
            reason: 'battle_finish',
            battleId: input.battleId,
            episodeId: null,
            idempotencyKey: battleFinishXpKey(input.battleId, input.winnerUserId),
        },
        {
            userId: input.winnerUserId,
            seasonId: input.seasonId,
            amount: OMS_XP_BATTLE_WIN,
            reason: 'battle_win',
            battleId: input.battleId,
            episodeId: null,
            idempotencyKey: battleWinXpKey(input.battleId, input.winnerUserId),
        },
    ];
}

export interface EpisodeXpInput {
    episodeId: number;
    seasonId: number;
    userIds: string[];
}

/**
 * Plans +50 XP for each member who completed a finale episode. Keys are
 * deterministic for the episode/member pair so re-saving never double-pays.
 */
export function planEpisodeXp(input: EpisodeXpInput): OmsXpLedgerDraft[] {
    return uniqueUserIds(input.userIds).map((userId) => ({
        userId,
        seasonId: input.seasonId,
        amount: OMS_XP_EPISODE,
        reason: 'episode',
        battleId: null,
        episodeId: input.episodeId,
        idempotencyKey: episodeXpKey(input.episodeId, userId),
    }));
}

/**
 * OMS v2 winner-takes-all battle XP:
 * - winner receives +100 XP;
 * - loser receives 0 XP;
 * - judges receive 0 instant XP (batched at season end to preserve anonymity).
 */
export function planV2BattleWinnerXp(input: {
    battleId: number;
    seasonId: number;
    winnerUserId: string | null | undefined;
}): OmsXpLedgerDraft[] {
    if (!input.winnerUserId) return [];
    return [
        {
            userId: input.winnerUserId,
            seasonId: input.seasonId,
            amount: OMS_V2_XP_BATTLE_WIN,
            reason: 'battle_win',
            battleId: input.battleId,
            episodeId: null,
            openSessionId: null,
            openDialogueId: null,
            idempotencyKey: v2BattleWinXpKey(input.battleId, input.winnerUserId),
        },
    ];
}

/**
 * OMS v2 end-of-season batched judge payout:
 * Awards +30 XP per completed battle judged, deduplicated by (battleId, judgeUserId),
 * so judge identity can never be inferred from live mid-season leaderboard jumps.
 */
export function planV2SeasonEndJudgeBatchXp(input: {
    seasonId: number;
    judgedBattles: Array<{ battleId: number; judgeUserId: string }>;
}): OmsXpLedgerDraft[] {
    const seen = new Set<string>();
    const entries: OmsXpLedgerDraft[] = [];
    for (const item of input.judgedBattles) {
        if (!item.judgeUserId || !Number.isInteger(item.battleId) || item.battleId <= 0) continue;
        const key = v2SeasonJudgeBonusXpKey(input.seasonId, item.battleId, item.judgeUserId);
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({
            userId: item.judgeUserId,
            seasonId: input.seasonId,
            amount: OMS_V2_XP_JUDGE_SEASON_BONUS,
            reason: 'battle_judge',
            battleId: item.battleId,
            episodeId: null,
            openSessionId: null,
            openDialogueId: null,
            idempotencyKey: key,
        });
    }
    return entries;
}

/**
 * OMS v2 Open Session XP: sums anonymous member votes (0–20 XP each).
 * Returns [] if totalPoints <= 0 so no zero-amount ledger noise is inserted.
 */
export function planV2OpenSessionXp(input: {
    openSessionId: number;
    seasonId: number;
    presenterUserId: string | null | undefined;
    totalPoints: number;
}): OmsXpLedgerDraft[] {
    const amount = Math.floor(Number(input.totalPoints));
    if (!input.presenterUserId || !Number.isFinite(amount) || amount <= 0) return [];
    return [
        {
            userId: input.presenterUserId,
            seasonId: input.seasonId,
            amount,
            reason: 'open_session',
            battleId: null,
            episodeId: null,
            openSessionId: input.openSessionId,
            openDialogueId: null,
            idempotencyKey: v2OpenSessionXpKey(input.openSessionId, input.presenterUserId),
        },
    ];
}

/**
 * OMS v2 Open Dialogue XP: flat +100 XP per unique participant, no judge.
 */
export function planV2OpenDialogueXp(input: {
    openDialogueId: number;
    seasonId: number;
    participantUserIds: string[];
}): OmsXpLedgerDraft[] {
    return uniqueUserIds(input.participantUserIds).map((userId) => ({
        userId,
        seasonId: input.seasonId,
        amount: OMS_V2_XP_OPEN_DIALOGUE,
        reason: 'open_dialogue',
        battleId: null,
        episodeId: null,
        openSessionId: null,
        openDialogueId: input.openDialogueId,
        idempotencyKey: v2OpenDialogueXpKey(input.openDialogueId, userId),
    }));
}

/**
 * OMS v2 Option 1 Peer Battle Voting XP:
 * Neutral members anonymously split up to 10 XP total per battle between Challenger (A) and Host (B).
 * Credits positive sums to each participant idempotently when the 48-hour voting window closes.
 */
export function planV2BattlePeerXp(input: {
    battleId: number;
    seasonId: number;
    memberAUserId: string | null | undefined;
    memberBUserId: string | null | undefined;
    memberATotalPoints: number;
    memberBTotalPoints: number;
}): OmsXpLedgerDraft[] {
    const entries: OmsXpLedgerDraft[] = [];
    const pointsA = Math.floor(Number(input.memberATotalPoints));
    const pointsB = Math.floor(Number(input.memberBTotalPoints));

    if (input.memberAUserId && Number.isFinite(pointsA) && pointsA > 0) {
        entries.push({
            userId: input.memberAUserId,
            seasonId: input.seasonId,
            amount: pointsA,
            reason: 'battle_peer',
            battleId: input.battleId,
            episodeId: null,
            openSessionId: null,
            openDialogueId: null,
            idempotencyKey: v2BattlePeerXpKey(input.battleId, input.memberAUserId),
        });
    }

    if (
        input.memberBUserId &&
        input.memberBUserId !== input.memberAUserId &&
        Number.isFinite(pointsB) &&
        pointsB > 0
    ) {
        entries.push({
            userId: input.memberBUserId,
            seasonId: input.seasonId,
            amount: pointsB,
            reason: 'battle_peer',
            battleId: input.battleId,
            episodeId: null,
            openSessionId: null,
            openDialogueId: null,
            idempotencyKey: v2BattlePeerXpKey(input.battleId, input.memberBUserId),
        });
    }

    return entries;
}

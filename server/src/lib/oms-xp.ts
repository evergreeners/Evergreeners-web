export const OMS_XP_BATTLE_FINISH = 40;
export const OMS_XP_BATTLE_WIN = 100;
export const OMS_XP_BATTLE_JUDGE = 30;
export const OMS_XP_EPISODE = 50;

export type OmsXpAwardReason =
    | 'battle_finish'
    | 'battle_win'
    | 'battle_judge'
    | 'episode';

export interface OmsXpLedgerDraft {
    userId: string;
    seasonId: number | null;
    amount: number;
    reason: OmsXpAwardReason;
    battleId: number | null;
    episodeId: number | null;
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

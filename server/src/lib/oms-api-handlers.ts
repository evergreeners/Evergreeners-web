import type { FastifyReply, FastifyRequest } from 'fastify';
import {
    computeFinalBattleResult,
    getBattleScoringStateError,
    isBattleParticipant,
    isValidJudgePairForBattle,
    parseJudgeScoreSubmission,
} from './oms-battle.js';
import { isSeasonCompleted } from './oms-season-awards.js';
import {
    getRedemptionApprovalError,
    getRedemptionRequestError,
} from './oms-rewards.js';
import { planScoredBattleXp, type OmsXpLedgerDraft } from './oms-xp.js';
import {
    buildRedemptionApproveXpEntry,
    getRequestAuthUser,
    getRosterLockError,
} from './oms-access.js';
import type { OmsNotifier } from './oms-notifications.js';

export interface SeasonRosterRepo {
    findSeason: (
        seasonId: number
    ) => Promise<{
        id: number;
        name?: string;
        isClosedTest?: boolean;
        lockedAt: Date | string | null;
        status: string;
    } | null>;
    findUser: (userId: string) => Promise<{ id: string; name: string } | null>;
    insertMember: (input: {
        seasonId: number;
        userId: string;
        displayName: string;
        addedBy: string;
    }) => Promise<Record<string, unknown> | null>;
    deleteMember: (seasonId: number, userId: string) => Promise<void>;
    notifier?: Pick<OmsNotifier, 'notifyMemberAdded'>;
}

export function createAddSeasonMemberHandler(repo: SeasonRosterRepo) {
    return async function handleAddSeasonMember(
        req: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
    ) {
        const admin = getRequestAuthUser(req);
        const seasonId = Number(req.params.id);
        const body = (req.body || {}) as { userId?: string; displayName?: string };
        const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
        if (!Number.isInteger(seasonId) || seasonId <= 0 || !userId) {
            return reply.code(400).send({ error: 'Valid seasonId and userId are required.' });
        }

        const season = await repo.findSeason(seasonId);
        if (!season) return reply.code(404).send({ error: 'Season not found.' });

        const lockError = getRosterLockError(season, 'add');
        if (lockError) {
            return reply.code(400).send({ error: lockError });
        }

        const user = await repo.findUser(userId);
        if (!user) return reply.code(404).send({ error: 'User not found.' });

        const displayName = (body.displayName ?? user.name).trim();
        if (!displayName || displayName.length > 80) {
            return reply.code(400).send({ error: 'displayName must be 1–80 characters.' });
        }

        const member = await repo.insertMember({
            seasonId,
            userId,
            displayName,
            addedBy: admin.id,
        });

        if (!member) {
            return reply.code(409).send({ error: 'Member is already on this season roster.' });
        }

        if (repo.notifier) {
            await repo.notifier.notifyMemberAdded({
                userId,
                seasonName: season.name ?? `Season ${seasonId}`,
                skipEmail: Boolean(season.isClosedTest),
            });
        }

        return reply.code(201).send({ member });
    };
}

export function createRemoveSeasonMemberHandler(repo: SeasonRosterRepo) {
    return async function handleRemoveSeasonMember(
        req: FastifyRequest<{ Params: { id: string; userId: string } }>,
        reply: FastifyReply
    ) {
        const seasonId = Number(req.params.id);
        const userId = typeof req.params.userId === 'string' ? req.params.userId.trim() : '';
        if (!Number.isInteger(seasonId) || seasonId <= 0 || !userId) {
            return reply.code(400).send({ error: 'Valid seasonId and userId are required.' });
        }

        const season = await repo.findSeason(seasonId);
        if (!season) return reply.code(404).send({ error: 'Season not found.' });

        const lockError = getRosterLockError(season, 'remove');
        if (lockError) {
            return reply.code(400).send({ error: lockError });
        }

        await repo.deleteMember(seasonId, userId);
        return reply.send({ ok: true });
    };
}

export interface BattleScoreRecord {
    judgeMemberId: number;
    memberAScore: number;
    memberBScore: number;
    feedback: string;
}

export interface BattleScoringTx {
    lockBattle: (battleId: number) => Promise<{ id: number; status: string } | null>;
    upsertScore: (input: {
        battleId: number;
        judgeMemberId: number;
        memberAScore: number;
        memberBScore: number;
        feedback: string;
    }) => Promise<void>;
    listBattleScores: (battleId: number) => Promise<BattleScoreRecord[]>;
    finalizeBattle: (input: {
        battleId: number;
        memberAAvgScore: number;
        memberBAvgScore: number;
        winnerMemberId: number | null;
        completedAt: Date;
    }) => Promise<void>;
    insertXpEntriesIdempotently: (entries: OmsXpLedgerDraft[]) => Promise<void>;
}

export interface BattleScoringRepo {
    findBattleContext: (battleId: number) => Promise<{
        id: number;
        seasonId: number;
        seasonStatus: string;
        status: string;
        topic: string | null;
        memberAId: number;
        memberBId: number;
    } | null>;
    listAssignedJudges: (
        battleId: number
    ) => Promise<Array<{ judgeMemberId: number; userId: string; displayName: string }>>;
    listBattleParticipants: (
        memberIds: [number, number]
    ) => Promise<Array<{ id: number; userId: string; displayName: string }>>;
    runTransaction: <T>(fn: (tx: BattleScoringTx) => Promise<T>) => Promise<T>;
    notifier?: Pick<OmsNotifier, 'notifyBattleScored'>;
}

export function createSubmitBattleScoreHandler(repo: BattleScoringRepo) {
    return async function handleSubmitBattleScore(
        req: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
    ) {
        const user = getRequestAuthUser(req);
        const battleId = Number(req.params.id);
        if (!Number.isInteger(battleId)) {
            return reply.code(400).send({ error: 'Invalid battle id.' });
        }

        const parsedScore = parseJudgeScoreSubmission(
            (req.body || {}) as {
                memberAScore?: unknown;
                memberBScore?: unknown;
                scoreA?: unknown;
                scoreB?: unknown;
                feedback?: unknown;
            }
        );
        if (!parsedScore.ok) {
            return reply.code(400).send({ error: parsedScore.error });
        }
        const { memberAScore, memberBScore, feedback } = parsedScore.value;

        const battle = await repo.findBattleContext(battleId);
        if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
        if (isSeasonCompleted(battle.seasonStatus)) {
            return reply.code(400).send({ error: 'Season is completed. Further scoring is locked.' });
        }
        const stateError = getBattleScoringStateError(battle.status);
        if (stateError) return reply.code(400).send({ error: stateError });

        const judges = await repo.listAssignedJudges(battleId);
        if (judges.length !== 2) {
            return reply.code(409).send({
                error: 'Battle must have exactly 2 assigned judges before scoring.',
            });
        }

        const myJudge = judges.find((j) => j.userId === user.id);
        if (!myJudge) {
            return reply
                .code(403)
                .send({ error: 'Only the 2 assigned judges can score this battle.' });
        }
        if (isBattleParticipant(myJudge.judgeMemberId, battle.memberAId, battle.memberBId)) {
            return reply
                .code(403)
                .send({ error: 'A battle participant cannot judge their own battle.' });
        }
        if (
            !isValidJudgePairForBattle(
                judges.map((judge) => judge.judgeMemberId),
                battle.memberAId,
                battle.memberBId
            )
        ) {
            return reply.code(409).send({
                error: 'Battle judge assignments are invalid; scoring cannot proceed.',
            });
        }

        const memberRows = await repo.listBattleParticipants([battle.memberAId, battle.memberBId]);
        const memberById = new Map(memberRows.map((m) => [m.id, m]));
        const memberA = memberById.get(battle.memberAId);
        const memberB = memberById.get(battle.memberBId);
        if (!memberA || !memberB) {
            return reply.code(409).send({
                error: 'Battle participants are missing from the season roster.',
            });
        }

        const result = await repo.runTransaction(async (tx) => {
            const lockedBattle = await tx.lockBattle(battleId);
            if (!lockedBattle) {
                return { kind: 'error' as const, status: 404, error: 'Battle not found.' };
            }
            const lockedStateError = getBattleScoringStateError(lockedBattle.status);
            if (lockedStateError) {
                return { kind: 'error' as const, status: 400, error: lockedStateError };
            }

            await tx.upsertScore({
                battleId,
                judgeMemberId: myJudge.judgeMemberId,
                memberAScore,
                memberBScore,
                feedback,
            });

            const allScores = await tx.listBattleScores(battleId);
            const finalResult = computeFinalBattleResult(
                allScores,
                battle.memberAId,
                battle.memberBId
            );

            if (!finalResult) {
                return {
                    kind: 'saved' as const,
                    finalized: false as const,
                    scoresCount: allScores.length,
                    requiredScores: 2,
                };
            }

            await tx.finalizeBattle({
                battleId,
                memberAAvgScore: finalResult.memberAAvgScore,
                memberBAvgScore: finalResult.memberBAvgScore,
                winnerMemberId: finalResult.winnerMemberId,
                completedAt: new Date(),
            });

            // Unique idempotency keys guarantee re-saving/replaying a final
            // result never pays the same battle twice. Ties leave
            // winnerMemberId === null, so no win bonus is awarded.
            const xpEntries = planScoredBattleXp({
                battleId,
                seasonId: battle.seasonId,
                memberAId: battle.memberAId,
                memberBId: battle.memberBId,
                memberAUserId: memberA.userId,
                memberBUserId: memberB.userId,
                winnerMemberId: finalResult.winnerMemberId,
                judgeUserIds: judges.map((judge) => judge.userId),
            });

            if (xpEntries.length > 0) {
                await tx.insertXpEntriesIdempotently(xpEntries);
            }

            return {
                kind: 'saved' as const,
                finalized: true as const,
                scoresCount: finalResult.scoresCount,
                memberAAvgScore: finalResult.memberAAvgScore,
                memberBAvgScore: finalResult.memberBAvgScore,
                winnerMemberId: finalResult.winnerMemberId,
                isTie: finalResult.isTie,
                allScores,
            };
        });

        if (result.kind === 'error') {
            return reply.code(result.status).send({ error: result.error });
        }

        if (result.finalized && repo.notifier) {
            const judgeNameById = new Map(judges.map((j) => [j.judgeMemberId, j.displayName]));
            const winnerName =
                result.winnerMemberId === battle.memberAId
                    ? memberA.displayName
                    : result.winnerMemberId === battle.memberBId
                    ? memberB.displayName
                    : null;

            await repo.notifier.notifyBattleScored({
                topic: battle.topic,
                memberAName: memberA.displayName,
                memberBName: memberB.displayName,
                memberAAvgScore: result.memberAAvgScore,
                memberBAvgScore: result.memberBAvgScore,
                winnerName,
                isTie: result.isTie,
                feedbackItems: result.allScores.map((s) => ({
                    judgeName: judgeNameById.get(s.judgeMemberId) ?? 'OMS Judge',
                    feedback: s.feedback,
                })),
                participantUserIds: [memberA.userId, memberB.userId],
            });
        }

        if (result.finalized) {
            const { kind: _kind, allScores: _allScores, ...payload } = result;
            return reply.send({ ok: true, ...payload });
        }

        const { kind: _kind, ...payload } = result;
        return reply.send({ ok: true, ...payload });
    };
}

export interface RedemptionRequestRecord {
    id: number;
    userId: string;
    rewardId: string;
    xpCost: number;
    status: string;
    note: string | null;
    reviewedBy?: string | null;
    reviewedAt?: Date | null;
}

export interface RewardRedemptionTx {
    lockUser: (userId: string) => Promise<void>;
    findRewardItem: (
        rewardId: string
    ) => Promise<{ id: string; name: string; availability: string; pointsCost: number } | null>;
    getUserXpBalance: (userId: string) => Promise<number>;
    getUserPendingRedemptionXp: (userId: string) => Promise<number>;
    insertRedemptionRequest: (input: {
        userId: string;
        rewardId: string;
        xpCost: number;
        status: 'pending';
        note: string | null;
    }) => Promise<RedemptionRequestRecord>;
    lockRedemption: (redemptionId: number) => Promise<RedemptionRequestRecord | null>;
    insertRedemptionXpDeductionIdempotently: (
        entry: ReturnType<typeof buildRedemptionApproveXpEntry>
    ) => Promise<void>;
    updateRedemptionDecision: (input: {
        redemptionId: number;
        status: 'approved' | 'rejected';
        reviewedBy: string;
        reviewedAt: Date;
        note?: string;
    }) => Promise<RedemptionRequestRecord>;
}

export interface RewardRedemptionRepo {
    ensureRewardsSeeded: () => Promise<void>;
    findRewardName: (rewardId: string) => Promise<string | null>;
    runTransaction: <T>(fn: (tx: RewardRedemptionTx) => Promise<T>) => Promise<T>;
    notifier?: Pick<OmsNotifier, 'notifyRedemptionReviewed'>;
}

export function createRequestRewardRedemptionHandler(repo: RewardRedemptionRepo) {
    return async function handleRequestRewardRedemption(
        req: FastifyRequest,
        reply: FastifyReply,
        rewardIdOverride?: string
    ) {
        await repo.ensureRewardsSeeded();
        const user = getRequestAuthUser(req);
        const body = (req.body || {}) as { rewardId?: string; note?: string };
        const rewardId = (rewardIdOverride ?? body.rewardId ?? '').trim();
        if (!rewardId) return reply.code(400).send({ error: 'rewardId is required.' });

        const note =
            typeof body.note === 'string' && body.note.trim()
                ? body.note.trim().slice(0, 300)
                : null;

        const result = await repo.runTransaction(async (tx) => {
            await tx.lockUser(user.id);

            const item = await tx.findRewardItem(rewardId);
            if (!item) return { error: 'Reward item not found.', status: 404 as const };

            const balance = await tx.getUserXpBalance(user.id);
            const pending = await tx.getUserPendingRedemptionXp(user.id);

            const requestError = getRedemptionRequestError(
                item.availability,
                item.pointsCost,
                balance,
                pending
            );
            if (requestError) {
                return { error: requestError, status: 400 as const };
            }

            const redemption = await tx.insertRedemptionRequest({
                userId: user.id,
                rewardId: item.id,
                xpCost: item.pointsCost,
                status: 'pending',
                note,
            });

            return { redemption };
        });

        if ('error' in result && result.error) {
            return reply.code(result.status).send({ error: result.error });
        }
        return reply.code(201).send({ redemption: result.redemption });
    };
}

export function createReviewRedemptionHandler(repo: RewardRedemptionRepo) {
    return async function handleReviewRedemption(
        req: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
    ) {
        const admin = getRequestAuthUser(req);
        const redemptionId = Number(req.params.id);
        if (!Number.isInteger(redemptionId) || redemptionId <= 0) {
            return reply.code(400).send({ error: 'Invalid redemption id.' });
        }
        const body = (req.body || {}) as { action?: 'approve' | 'reject'; note?: string };
        if (body.action !== 'approve' && body.action !== 'reject') {
            return reply.code(400).send({ error: 'action must be "approve" or "reject".' });
        }
        const trimmedNote = body.note ? body.note.trim().slice(0, 300) : undefined;

        const result = await repo.runTransaction(async (tx) => {
            const redemption = await tx.lockRedemption(redemptionId);
            if (!redemption) return { error: 'Redemption not found.', status: 404 as const };
            if (redemption.status !== 'pending') {
                return { error: 'Redemption has already been reviewed.', status: 400 as const };
            }

            if (body.action === 'approve') {
                await tx.lockUser(redemption.userId);
                const currentBalance = await tx.getUserXpBalance(redemption.userId);
                const approvalError = getRedemptionApprovalError(
                    redemption.status,
                    currentBalance,
                    redemption.xpCost
                );
                if (approvalError) {
                    return { error: approvalError, status: 400 as const };
                }

                await tx.insertRedemptionXpDeductionIdempotently(
                    buildRedemptionApproveXpEntry(redemption)
                );
            }

            const updated = await tx.updateRedemptionDecision({
                redemptionId,
                status: body.action === 'approve' ? 'approved' : 'rejected',
                reviewedBy: admin.id,
                reviewedAt: new Date(),
                ...(trimmedNote ? { note: trimmedNote } : {}),
            });

            return { redemption: updated };
        });

        if ('error' in result) {
            return reply.code(result.status ?? 400).send({ error: result.error });
        }

        if (repo.notifier) {
            let rewardName = result.redemption.rewardId;
            try {
                const resolved = await repo.findRewardName(result.redemption.rewardId);
                if (resolved) rewardName = resolved;
            } catch (err) {
                console.error('Failed to look up reward name for OMS notification:', err);
            }

            await repo.notifier.notifyRedemptionReviewed({
                userId: result.redemption.userId,
                rewardName,
                xpCost: result.redemption.xpCost,
                decision: body.action === 'approve' ? 'approved' : 'rejected',
                note: trimmedNote ?? result.redemption.note,
            });
        }

        return reply.send({ redemption: result.redemption });
    };
}

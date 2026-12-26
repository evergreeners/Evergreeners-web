import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, asc, desc, eq, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { getAuthenticatedUser, requireAdmin, requireAuth } from '../lib/session.js';
import {
    generateReturnMatchesDraw,
    generateSeasonDraw,
    getReturnMatchSourceSeasonNumber,
    OMS_CATEGORIES,
    OMS_CATEGORY_IDS,
    type DrawnPairing,
} from '../lib/oms-draw.js';
import {
    computeFinalBattleResult,
    getBattleForfeitStateError,
    getBattleScoringStateError,
    isBattleParticipant,
    isValidJudgePairForBattle,
    parseJudgeScoreSubmission,
    resolveForfeitOutcome,
} from '../lib/oms-battle.js';
import {
    computeSeasonAwards,
    getSeasonCompletionError,
    isSeasonCompleted,
} from '../lib/oms-season-awards.js';
import { ensureOmsRewardsSeeded } from '../lib/oms-rewards-seed.js';
import {
    buildRewardSlug,
    computeAvailableXp,
    getRedemptionApprovalError,
    getRedemptionRequestError,
    parseCreateRewardInput,
    parseUpdateRewardInput,
} from '../lib/oms-rewards.js';
import { findDuplicateEpisode, parseEpisodeInput } from '../lib/oms-episodes.js';
import { buildOmsLeaderboardRows } from '../lib/oms-leaderboard.js';
import {
    planEpisodeXp,
    planForfeitBattleXp,
    planScoredBattleXp,
} from '../lib/oms-xp.js';

type AuthUser = NonNullable<Awaited<ReturnType<typeof getAuthenticatedUser>>>;

function getAuthUser(req: FastifyRequest): AuthUser {
    return (req as FastifyRequest & { authUser: AuthUser }).authUser;
}

async function requireOmsAccess(req: FastifyRequest, reply: FastifyReply) {
    const user = await getAuthenticatedUser(req);
    if (!user) {
        return reply.status(401).send({ error: 'Authentication required' });
    }
    if (user.role !== 'admin') {
        const [membership] = await db
            .select({ id: schema.omsMembers.id })
            .from(schema.omsMembers)
            .where(eq(schema.omsMembers.userId, user.id))
            .limit(1);
        if (!membership) {
            return reply.status(403).send({
                error: 'OMS access is restricted to members assigned by an admin.',
                code: 'OMS_NOT_ASSIGNED',
            });
        }
    }
    (req as FastifyRequest & { authUser: AuthUser }).authUser = user;
}

async function getUserXpBalance(userId: string): Promise<number> {
    const [row] = await db
        .select({
            total: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
        })
        .from(schema.omsXpEntries)
        .where(eq(schema.omsXpEntries.userId, userId));
    return Number(row?.total ?? 0);
}

async function loadSeasonLeaderboard(seasonId: number) {
    const [season] = await db
        .select()
        .from(schema.omsSeasons)
        .where(eq(schema.omsSeasons.id, seasonId))
        .limit(1);
    if (!season) return null;

    const memberRows = await db
        .select({
            id: schema.omsMembers.id,
            userId: schema.omsMembers.userId,
            displayName: schema.omsMembers.displayName,
            name: schema.users.name,
            username: schema.users.username,
            image: schema.users.image,
        })
        .from(schema.omsMembers)
        .innerJoin(schema.users, eq(schema.omsMembers.userId, schema.users.id))
        .where(eq(schema.omsMembers.seasonId, seasonId))
        .orderBy(asc(schema.omsMembers.id));

    const battleRows = await db
        .select({
            id: schema.omsBattles.id,
            memberAId: schema.omsPairings.memberAId,
            memberBId: schema.omsPairings.memberBId,
            category: schema.omsBattles.category,
            topicStatus: schema.omsBattles.topicStatus,
            status: schema.omsBattles.status,
            winnerMemberId: schema.omsBattles.winnerMemberId,
        })
        .from(schema.omsBattles)
        .innerJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
        .where(eq(schema.omsBattles.seasonId, seasonId));

    const ids = battleRows.map((row) => row.id);
    const scoreRows =
        ids.length > 0
            ? await db
                  .select({ judgeMemberId: schema.omsScores.judgeMemberId })
                  .from(schema.omsScores)
                  .where(inArray(schema.omsScores.battleId, ids))
            : [];

    const xpRows = await db
        .select({
            userId: schema.omsXpEntries.userId,
            totalXp: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
        })
        .from(schema.omsXpEntries)
        .groupBy(schema.omsXpEntries.userId);
    const seasonXpRows = await db
        .select({
            userId: schema.omsXpEntries.userId,
            totalXp: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
        })
        .from(schema.omsXpEntries)
        .where(eq(schema.omsXpEntries.seasonId, seasonId))
        .groupBy(schema.omsXpEntries.userId);

    return {
        season,
        leaderboard: buildOmsLeaderboardRows({
            members: memberRows,
            battles: battleRows,
            scores: scoreRows,
            xpTotalByUserId: new Map(
                xpRows.map((row) => [row.userId, Number(row.totalXp ?? 0)])
            ),
            seasonXpByUserId: new Map(
                seasonXpRows.map((row) => [row.userId, Number(row.totalXp ?? 0)])
            ),
        }),
    };
}

async function getUserPendingRedemptionXp(userId: string): Promise<number> {
    const [row] = await db
        .select({
            total: sql<number>`COALESCE(SUM(${schema.omsRedemptionRequests.xpCost}), 0)::int`,
        })
        .from(schema.omsRedemptionRequests)
        .where(
            and(
                eq(schema.omsRedemptionRequests.userId, userId),
                eq(schema.omsRedemptionRequests.status, 'pending')
            )
        );
    return Number(row?.total ?? 0);
}

export async function omsSeasonRoutes(instance: FastifyInstance): Promise<void> {
    // ─── Season Overview ──────────────────────────────────────────────────────
    instance.get('/api/oms/season', { preHandler: requireOmsAccess }, async (req, reply) => {
        const query = (req.query || {}) as { seasonId?: string };
        const currentUser = getAuthUser(req);

        const allSeasons = await db
            .select()
            .from(schema.omsSeasons)
            .orderBy(asc(schema.omsSeasons.number));

        const activeSeason =
            query.seasonId && Number.isInteger(Number(query.seasonId))
                ? allSeasons.find((s) => s.id === Number(query.seasonId))
                : allSeasons[allSeasons.length - 1];

        if (!activeSeason) {
            return reply.send({
                seasons: [],
                activeSeason: null,
                members: [],
                battles: [],
                episodes: [],
                leaderboard: [],
                awards: null,
                categories: OMS_CATEGORIES,
                currentUser: currentUser
                    ? {
                          ...currentUser,
                          xpBalance: await getUserXpBalance(currentUser.id),
                          memberId: null,
                      }
                    : null,
            });
        }

        const memberRows = await db
            .select({
                id: schema.omsMembers.id,
                seasonId: schema.omsMembers.seasonId,
                userId: schema.omsMembers.userId,
                displayName: schema.omsMembers.displayName,
                createdAt: schema.omsMembers.createdAt,
                name: schema.users.name,
                username: schema.users.username,
                image: schema.users.image,
                role: schema.users.role,
            })
            .from(schema.omsMembers)
            .innerJoin(schema.users, eq(schema.omsMembers.userId, schema.users.id))
            .where(eq(schema.omsMembers.seasonId, activeSeason.id))
            .orderBy(asc(schema.omsMembers.id));

        const battleRows = await db
            .select({
                id: schema.omsBattles.id,
                seasonId: schema.omsBattles.seasonId,
                pairingId: schema.omsBattles.pairingId,
                topic: schema.omsBattles.topic,
                category: schema.omsBattles.category,
                topicStatus: schema.omsBattles.topicStatus,
                topicApprovedBy: schema.omsBattles.topicApprovedBy,
                scheduledAt: schema.omsBattles.scheduledAt,
                rescheduleCount: schema.omsBattles.rescheduleCount,
                status: schema.omsBattles.status,
                forfeitedByMemberId: schema.omsBattles.forfeitedByMemberId,
                winnerMemberId: schema.omsBattles.winnerMemberId,
                memberAAvgScore: schema.omsBattles.memberAAvgScore,
                memberBAvgScore: schema.omsBattles.memberBAvgScore,
                completedAt: schema.omsBattles.completedAt,
                memberAId: schema.omsPairings.memberAId,
                memberBId: schema.omsPairings.memberBId,
                topicPickerId: schema.omsPairings.topicPickerId,
            })
            .from(schema.omsBattles)
            .innerJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
            .where(eq(schema.omsBattles.seasonId, activeSeason.id))
            .orderBy(asc(schema.omsBattles.id));

        const battleIds = battleRows.map((b) => b.id);
        const judgeRows =
            battleIds.length > 0
                ? await db
                      .select({
                          battleId: schema.omsJudgeAssignments.battleId,
                          judgeMemberId: schema.omsJudgeAssignments.judgeMemberId,
                          userId: schema.omsMembers.userId,
                          name: schema.omsMembers.displayName,
                          username: schema.users.username,
                          image: schema.users.image,
                      })
                      .from(schema.omsJudgeAssignments)
                      .innerJoin(
                          schema.omsMembers,
                          eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                      )
                      .innerJoin(schema.users, eq(schema.omsMembers.userId, schema.users.id))
                      .where(inArray(schema.omsJudgeAssignments.battleId, battleIds))
                : [];

        const scoreRows =
            battleIds.length > 0
                ? await db
                      .select({
                          id: schema.omsScores.id,
                          battleId: schema.omsScores.battleId,
                          judgeMemberId: schema.omsScores.judgeMemberId,
                          memberAScore: schema.omsScores.memberAScore,
                          memberBScore: schema.omsScores.memberBScore,
                          feedback: schema.omsScores.feedback,
                          submittedAt: schema.omsScores.submittedAt,
                          judgeName: schema.omsMembers.displayName,
                      })
                      .from(schema.omsScores)
                      .innerJoin(
                          schema.omsMembers,
                          eq(schema.omsScores.judgeMemberId, schema.omsMembers.id)
                      )
                      .where(inArray(schema.omsScores.battleId, battleIds))
                : [];

        const episodes = await db
            .select()
            .from(schema.omsEpisodes)
            .where(eq(schema.omsEpisodes.seasonId, activeSeason.id))
            .orderBy(desc(schema.omsEpisodes.recordedAt));

        const xpRows = await db
            .select({
                userId: schema.omsXpEntries.userId,
                totalXp: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
            })
            .from(schema.omsXpEntries)
            .groupBy(schema.omsXpEntries.userId);

        const xpMap = new Map<string, number>();
        for (const r of xpRows) {
            xpMap.set(r.userId, Number(r.totalXp));
        }

        const seasonXpRows = await db
            .select({
                userId: schema.omsXpEntries.userId,
                totalXp: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
            })
            .from(schema.omsXpEntries)
            .where(eq(schema.omsXpEntries.seasonId, activeSeason.id))
            .groupBy(schema.omsXpEntries.userId);
        const seasonXpMap = new Map<string, number>();
        for (const r of seasonXpRows) {
            seasonXpMap.set(r.userId, Number(r.totalXp));
        }

        const memberById = new Map(memberRows.map((m) => [m.id, m]));
        const memberByUserId = new Map(memberRows.map((m) => [m.userId, m]));

        const enrichedBattles = battleRows.map((b) => {
            const judges = judgeRows.filter((j) => j.battleId === b.id);
            const scores = scoreRows.filter((s) => s.battleId === b.id);
            return {
                ...b,
                memberA: memberById.get(b.memberAId) ?? null,
                memberB: memberById.get(b.memberBId) ?? null,
                topicPicker: memberById.get(b.topicPickerId) ?? null,
                judges,
                scores,
            };
        });

        const leaderboard = buildOmsLeaderboardRows({
            members: memberRows,
            battles: battleRows,
            scores: scoreRows,
            xpTotalByUserId: xpMap,
            seasonXpByUserId: seasonXpMap,
        });

        const awards = computeSeasonAwards(leaderboard, episodes);
        const currentMember = currentUser ? memberByUserId.get(currentUser.id) : undefined;

        return reply.send({
            seasons: allSeasons,
            activeSeason,
            members: memberRows,
            battles: enrichedBattles,
            episodes,
            leaderboard,
            awards,
            categories: OMS_CATEGORIES,
            currentUser: currentUser
                ? {
                      ...currentUser,
                      xpBalance: await getUserXpBalance(currentUser.id),
                      memberId: currentMember?.id ?? null,
                  }
                : null,
        });
    });

    instance.get<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/leaderboard',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const seasonId = Number(req.params.id);
            if (!Number.isInteger(seasonId) || seasonId <= 0) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }
            const result = await loadSeasonLeaderboard(seasonId);
            if (!result) return reply.code(404).send({ error: 'Season not found.' });

            const currentUser = getAuthUser(req);
            const [membership] = await db
                .select({ id: schema.omsMembers.id })
                .from(schema.omsMembers)
                .where(
                    and(
                        eq(schema.omsMembers.seasonId, seasonId),
                        eq(schema.omsMembers.userId, currentUser.id)
                    )
                )
                .limit(1);

            const currentRow = result.leaderboard.find(
                (row) => row.userId === currentUser.id
            );

            return reply.send({
                seasonId,
                season: result.season,
                leaderboard: result.leaderboard,
                currentUser: {
                    ...currentUser,
                    xpBalance: await getUserXpBalance(currentUser.id),
                    seasonXp: currentRow?.seasonXp ?? 0,
                    memberId: membership?.id ?? null,
                },
            });
        }
    );

    // ─── Admin: Search Users & Manage Seasons / Roster ────────────────────────
    instance.get('/api/oms/users/search', { preHandler: requireAdmin }, async (req, reply) => {
        const q = String(((req.query as { q?: string })?.q) ?? '').trim();
        const rows = await db
            .select({
                id: schema.users.id,
                name: schema.users.name,
                email: schema.users.email,
                username: schema.users.username,
                image: schema.users.image,
                role: schema.users.role,
            })
            .from(schema.users)
            .where(
                q
                    ? or(
                          ilike(schema.users.name, `%${q}%`),
                          ilike(schema.users.email, `%${q}%`),
                          ilike(schema.users.username, `%${q}%`)
                      )
                    : undefined
            )
            .orderBy(asc(schema.users.name))
            .limit(25);

        return reply.send({ users: rows });
    });

    instance.post('/api/oms/seasons', { preHandler: requireAdmin }, async (req, reply) => {
        const body = (req.body || {}) as { number?: number; name?: string };
        const num = Number(body.number ?? 1);
        const name = (body.name ?? `Season ${num}`).trim();

        if (!Number.isInteger(num) || num < 1) {
            return reply.code(400).send({ error: 'Invalid season number.' });
        }

        const [created] = await db
            .insert(schema.omsSeasons)
            .values({ number: num, name, status: 'draft' })
            .returning();

        return reply.code(201).send({ season: created });
    });

    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/members',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const admin = getAuthUser(req);
            const seasonId = Number(req.params.id);
            const body = (req.body || {}) as { userId?: string; displayName?: string };
            if (!Number.isInteger(seasonId) || !body.userId) {
                return reply.code(400).send({ error: 'seasonId and userId are required.' });
            }

            const [season] = await db
                .select()
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);

            if (!season) return reply.code(404).send({ error: 'Season not found.' });
            if (season.lockedAt !== null || season.status !== 'draft') {
                return reply
                    .code(400)
                    .send({ error: 'Roster is locked. Nobody can be added after the lock.' });
            }

            const [user] = await db
                .select({ id: schema.users.id, name: schema.users.name })
                .from(schema.users)
                .where(eq(schema.users.id, body.userId))
                .limit(1);

            if (!user) return reply.code(404).send({ error: 'User not found.' });

            const [member] = await db
                .insert(schema.omsMembers)
                .values({
                    seasonId,
                    userId: body.userId,
                    displayName: (body.displayName ?? user.name).trim(),
                    addedBy: admin.id,
                })
                .onConflictDoNothing()
                .returning();

            return reply.code(201).send({ member: member ?? { seasonId, userId: body.userId } });
        }
    );

    instance.delete<{ Params: { id: string; userId: string } }>(
        '/api/oms/seasons/:id/members/:userId',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = Number(req.params.id);
            const { userId } = req.params;

            const [season] = await db
                .select()
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);

            if (!season) return reply.code(404).send({ error: 'Season not found.' });
            if (season.lockedAt !== null || season.status !== 'draft') {
                return reply.code(400).send({ error: 'Roster is locked and cannot be modified.' });
            }

            await db
                .delete(schema.omsMembers)
                .where(
                    and(
                        eq(schema.omsMembers.seasonId, seasonId),
                        eq(schema.omsMembers.userId, userId)
                    )
                );

            return reply.send({ ok: true });
        }
    );

    // ─── Admin: Lock Season & Run Random Draw ─────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/lock',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const admin = getAuthUser(req);
            const seasonId = Number(req.params.id);
            const [season] = await db
                .select()
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);

            if (!season) return reply.code(404).send({ error: 'Season not found.' });
            if (season.lockedAt !== null || season.status !== 'draft') {
                return reply.code(400).send({ error: 'Season is already locked.' });
            }

            const members = await db
                .select({
                    memberId: schema.omsMembers.id,
                    userId: schema.omsMembers.userId,
                })
                .from(schema.omsMembers)
                .where(eq(schema.omsMembers.seasonId, seasonId));

            if (members.length !== 11 && members.length !== 10) {
                return reply.code(400).send({
                    error: `Season draw requires 11 members (or 10) (currently ${members.length}).`,
                });
            }

            const sourceSeasonNumber = getReturnMatchSourceSeasonNumber(season.number);
            let drawn: DrawnPairing[];

            if (sourceSeasonNumber !== null) {
                const [sourceSeason] = await db
                    .select({ id: schema.omsSeasons.id, number: schema.omsSeasons.number })
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.number, sourceSeasonNumber))
                    .limit(1);

                if (!sourceSeason) {
                    return reply.code(400).send({
                        error: `Season ${season.number} return matches require Season ${sourceSeasonNumber} to exist and be drawn first.`,
                    });
                }

                const sourcePairings = await db
                    .select({
                        memberAId: schema.omsPairings.memberAId,
                        memberBId: schema.omsPairings.memberBId,
                        topicPickerId: schema.omsPairings.topicPickerId,
                    })
                    .from(schema.omsPairings)
                    .where(eq(schema.omsPairings.seasonId, sourceSeason.id));

                if (sourcePairings.length === 0) {
                    return reply.code(400).send({
                        error: `Season ${sourceSeasonNumber} has no drawn pairings yet. Lock Season ${sourceSeasonNumber} before locking Season ${season.number}.`,
                    });
                }

                const sourceMembers = await db
                    .select({ id: schema.omsMembers.id, userId: schema.omsMembers.userId })
                    .from(schema.omsMembers)
                    .where(eq(schema.omsMembers.seasonId, sourceSeason.id));
                const sourceMemberToUser = new Map(sourceMembers.map((m) => [m.id, m.userId]));

                const mappedPriorPairings = sourcePairings.map((p) => {
                    const userAId = sourceMemberToUser.get(p.memberAId);
                    const userBId = sourceMemberToUser.get(p.memberBId);
                    const topicPickerUserId = sourceMemberToUser.get(p.topicPickerId);
                    if (!userAId || !userBId || !topicPickerUserId) {
                        return null;
                    }
                    return { userAId, userBId, topicPickerUserId };
                });

                if (mappedPriorPairings.some((p) => p === null)) {
                    return reply.code(500).send({
                        error: `Season ${sourceSeasonNumber} pairings reference missing members.`,
                    });
                }

                try {
                    drawn = generateReturnMatchesDraw(
                        members,
                        mappedPriorPairings as Array<{
                            userAId: string;
                            userBId: string;
                            topicPickerUserId: string;
                        }>
                    );
                } catch (err: unknown) {
                    const msg =
                        err instanceof Error
                            ? err.message
                            : 'Failed to generate return-match draw.';
                    return reply.code(400).send({ error: msg });
                }
            } else {
                // Collect user pairs already played in Season 1 when drawing Season 2
                const cycleBase = season.number % 2 === 0 ? season.number - 1 : season.number;
                const priorSeasons =
                    season.number % 2 === 0
                        ? await db
                              .select({ id: schema.omsSeasons.id })
                              .from(schema.omsSeasons)
                              .where(
                                  and(
                                      eq(schema.omsSeasons.number, cycleBase),
                                      lt(schema.omsSeasons.number, season.number)
                                  )
                              )
                        : [];

                const usedUserPairKeys = new Set<string>();
                if (priorSeasons.length > 0) {
                    const priorPairings = await db
                        .select({
                            memberAId: schema.omsPairings.memberAId,
                            memberBId: schema.omsPairings.memberBId,
                        })
                        .from(schema.omsPairings)
                        .where(
                            inArray(
                                schema.omsPairings.seasonId,
                                priorSeasons.map((s) => s.id)
                            )
                        );
                    const priorMembers = await db
                        .select({ id: schema.omsMembers.id, userId: schema.omsMembers.userId })
                        .from(schema.omsMembers)
                        .where(
                            inArray(
                                schema.omsMembers.seasonId,
                                priorSeasons.map((s) => s.id)
                            )
                        );
                    const mToU = new Map(priorMembers.map((m) => [m.id, m.userId]));
                    for (const p of priorPairings) {
                        const uA = mToU.get(p.memberAId);
                        const uB = mToU.get(p.memberBId);
                        if (uA && uB) {
                            usedUserPairKeys.add(uA < uB ? `${uA}:${uB}` : `${uB}:${uA}`);
                        }
                    }
                }

                const isFirstHalf = season.number % 2 === 1;
                try {
                    drawn = generateSeasonDraw(members, usedUserPairKeys, isFirstHalf);
                } catch (err: unknown) {
                    const msg =
                        err instanceof Error ? err.message : 'Failed to generate season draw.';
                    return reply.code(400).send({ error: msg });
                }
            }

            if (
                drawn.some(
                    (item) =>
                        !isValidJudgePairForBattle(
                            item.judgeMemberIds,
                            item.memberAId,
                            item.memberBId
                        )
                )
            ) {
                return reply
                    .code(500)
                    .send({ error: 'Draw produced an invalid judge assignment.' });
            }

            await db.transaction(async (tx) => {
                await tx
                    .update(schema.omsSeasons)
                    .set({ status: 'drawn', lockedAt: new Date(), lockedBy: admin.id })
                    .where(eq(schema.omsSeasons.id, seasonId));

                for (const item of drawn) {
                    const [pairing] = await tx
                        .insert(schema.omsPairings)
                        .values({
                            seasonId,
                            memberAId: item.memberAId,
                            memberBId: item.memberBId,
                            topicPickerId: item.topicPickerId,
                        })
                        .returning();

                    const [battle] = await tx
                        .insert(schema.omsBattles)
                        .values({
                            seasonId,
                            pairingId: pairing.id,
                            topicStatus: 'pending',
                            status: 'scheduled',
                        })
                        .returning();

                    await tx.insert(schema.omsJudgeAssignments).values([
                        { battleId: battle.id, judgeMemberId: item.judgeMemberIds[0] },
                        { battleId: battle.id, judgeMemberId: item.judgeMemberIds[1] },
                    ]);
                }
            });

            return reply.send({ ok: true, pairingsCreated: drawn.length });
        }
    );

    // ─── Admin: Complete Season ───────────────────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/complete',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = Number(req.params.id);
            if (!Number.isInteger(seasonId)) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }

            const [season] = await db
                .select()
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);

            if (!season) return reply.code(404).send({ error: 'Season not found.' });
            const completionError = getSeasonCompletionError(season);
            if (completionError) {
                return reply.code(400).send({ error: completionError });
            }

            const [updated] = await db
                .update(schema.omsSeasons)
                .set({ status: 'completed', endsAt: new Date() })
                .where(eq(schema.omsSeasons.id, seasonId))
                .returning();

            return reply.send({ ok: true, season: updated });
        }
    );

    // ─── Fixtures & Topics ────────────────────────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/topic',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = Number(req.params.id);
            const body = (req.body || {}) as {
                topic?: string;
                category?: string;
                scheduledAt?: string;
            };

            const topic = (body.topic ?? '').trim();
            const category = (body.category ?? '').trim();
            if (!topic) return reply.code(400).send({ error: 'Topic is required.' });
            if (!OMS_CATEGORY_IDS.includes(category)) {
                return reply.code(400).send({ error: 'Invalid topic category.' });
            }

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    status: schema.omsBattles.status,
                    seasonStatus: schema.omsSeasons.status,
                    pickerUserId: schema.omsMembers.userId,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .innerJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .innerJoin(schema.omsMembers, eq(schema.omsPairings.topicPickerId, schema.omsMembers.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
            if (isSeasonCompleted(battle.seasonStatus)) {
                return reply.code(400).send({ error: 'Season is completed. Topics are locked.' });
            }
            if (battle.pickerUserId !== user.id && user.role !== 'admin') {
                return reply
                    .code(403)
                    .send({ error: 'Only the assigned topic picker can submit the topic.' });
            }
            if (battle.status === 'completed' || battle.status === 'forfeit') {
                return reply.code(400).send({ error: 'Battle is already finished.' });
            }

            const [updated] = await db
                .update(schema.omsBattles)
                .set({
                    topic,
                    category,
                    topicStatus: 'submitted',
                    ...(body.scheduledAt ? { scheduledAt: new Date(body.scheduledAt) } : {}),
                })
                .where(eq(schema.omsBattles.id, battleId))
                .returning();

            return reply.send({ battle: updated });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/topic/approve',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = Number(req.params.id);

            const judges = await db
                .select({
                    judgeMemberId: schema.omsJudgeAssignments.judgeMemberId,
                    userId: schema.omsMembers.userId,
                })
                .from(schema.omsJudgeAssignments)
                .innerJoin(
                    schema.omsMembers,
                    eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                )
                .where(eq(schema.omsJudgeAssignments.battleId, battleId));

            const matchingJudge = judges.find((j) => j.userId === user.id);
            if (!matchingJudge && user.role !== 'admin') {
                return reply
                    .code(403)
                    .send({ error: 'Only an assigned judge or admin can approve the topic.' });
            }

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    topic: schema.omsBattles.topic,
                    seasonStatus: schema.omsSeasons.status,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle || !battle.topic) {
                return reply.code(400).send({ error: 'Topic must be submitted before approval.' });
            }
            if (isSeasonCompleted(battle.seasonStatus)) {
                return reply.code(400).send({ error: 'Season is completed. Topics are locked.' });
            }

            const [updated] = await db
                .update(schema.omsBattles)
                .set({
                    topicStatus: 'approved',
                    topicApprovedBy: matchingJudge?.judgeMemberId ?? null,
                })
                .where(eq(schema.omsBattles.id, battleId))
                .returning();

            return reply.send({ battle: updated });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/topic/request-changes',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = Number(req.params.id);

            const judges = await db
                .select({ userId: schema.omsMembers.userId })
                .from(schema.omsJudgeAssignments)
                .innerJoin(
                    schema.omsMembers,
                    eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                )
                .where(eq(schema.omsJudgeAssignments.battleId, battleId));

            const isJudge = judges.some((j) => j.userId === user.id);
            if (!isJudge && user.role !== 'admin') {
                return reply
                    .code(403)
                    .send({ error: 'Only an assigned judge or admin can request topic revisions.' });
            }

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    topic: schema.omsBattles.topic,
                    seasonStatus: schema.omsSeasons.status,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle || !battle.topic) {
                return reply.code(400).send({ error: 'Topic must be submitted before requesting changes.' });
            }
            if (isSeasonCompleted(battle.seasonStatus)) {
                return reply.code(400).send({ error: 'Season is completed. Topics are locked.' });
            }

            const [updated] = await db
                .update(schema.omsBattles)
                .set({
                    topicStatus: 'changes_requested',
                    topicApprovedBy: null,
                })
                .where(eq(schema.omsBattles.id, battleId))
                .returning();

            return reply.send({ battle: updated });
        }
    );

    instance.patch<{ Params: { id: string } }>(
        '/api/oms/battles/:id/schedule',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = Number(req.params.id);
            const body = (req.body || {}) as { scheduledAt?: string };
            if (!body.scheduledAt) {
                return reply.code(400).send({ error: 'scheduledAt is required.' });
            }

            const parsedDate = new Date(body.scheduledAt);
            if (Number.isNaN(parsedDate.getTime())) {
                return reply.code(400).send({ error: 'Invalid scheduledAt date.' });
            }

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    status: schema.omsBattles.status,
                    seasonStatus: schema.omsSeasons.status,
                    scheduledAt: schema.omsBattles.scheduledAt,
                    rescheduleCount: schema.omsBattles.rescheduleCount,
                    memberAId: schema.omsPairings.memberAId,
                    memberBId: schema.omsPairings.memberBId,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .innerJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
            if (isSeasonCompleted(battle.seasonStatus)) {
                return reply.code(400).send({ error: 'Season is completed. Scheduling is locked.' });
            }
            if (battle.status === 'completed' || battle.status === 'forfeit') {
                return reply.code(400).send({ error: 'Cannot reschedule a finished battle.' });
            }

            const participants = await db
                .select({ id: schema.omsMembers.id, userId: schema.omsMembers.userId })
                .from(schema.omsMembers)
                .where(inArray(schema.omsMembers.id, [battle.memberAId, battle.memberBId]));

            const judges = await db
                .select({ userId: schema.omsMembers.userId })
                .from(schema.omsJudgeAssignments)
                .innerJoin(
                    schema.omsMembers,
                    eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                )
                .where(eq(schema.omsJudgeAssignments.battleId, battleId));

            const isParticipant = participants.some((p) => p.userId === user.id);
            const isJudge = judges.some((j) => j.userId === user.id);
            if (!isParticipant && !isJudge && user.role !== 'admin') {
                return reply
                    .code(403)
                    .send({ error: 'Only battle participants, assigned judges, or admin can schedule.' });
            }

            const isReschedule = battle.scheduledAt !== null;
            if (isReschedule && battle.rescheduleCount >= 1 && user.role !== 'admin') {
                return reply.code(400).send({
                    error: 'Early reschedule limit reached (only 1 reschedule is allowed per battle).',
                });
            }

            const [updated] = await db
                .update(schema.omsBattles)
                .set({
                    scheduledAt: parsedDate,
                    rescheduleCount: isReschedule
                        ? battle.rescheduleCount + 1
                        : battle.rescheduleCount,
                })
                .where(eq(schema.omsBattles.id, battleId))
                .returning();

            return reply.send({ battle: updated });
        }
    );

    // ─── Judging, Scores, Results & Forfeits ──────────────────────────────────
    async function handleSubmitBattleScore(
        req: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
    ) {
        const user = getAuthUser(req);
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

        const [battle] = await db
            .select({
                id: schema.omsBattles.id,
                seasonId: schema.omsBattles.seasonId,
                seasonStatus: schema.omsSeasons.status,
                status: schema.omsBattles.status,
                memberAId: schema.omsPairings.memberAId,
                memberBId: schema.omsPairings.memberBId,
            })
            .from(schema.omsBattles)
            .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
            .innerJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
            .where(eq(schema.omsBattles.id, battleId))
            .limit(1);

        if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
        if (isSeasonCompleted(battle.seasonStatus)) {
            return reply.code(400).send({ error: 'Season is completed. Further scoring is locked.' });
        }
        const stateError = getBattleScoringStateError(battle.status);
        if (stateError) return reply.code(400).send({ error: stateError });

        const judges = await db
            .select({
                judgeMemberId: schema.omsJudgeAssignments.judgeMemberId,
                userId: schema.omsMembers.userId,
            })
            .from(schema.omsJudgeAssignments)
            .innerJoin(
                schema.omsMembers,
                eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
            )
            .where(eq(schema.omsJudgeAssignments.battleId, battleId));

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

        const memberRows = await db
            .select({ id: schema.omsMembers.id, userId: schema.omsMembers.userId })
            .from(schema.omsMembers)
            .where(inArray(schema.omsMembers.id, [battle.memberAId, battle.memberBId]));
        const memberToUser = new Map(memberRows.map((m) => [m.id, m.userId]));
        const userA = memberToUser.get(battle.memberAId);
        const userB = memberToUser.get(battle.memberBId);
        if (!userA || !userB) {
            return reply.code(409).send({
                error: 'Battle participants are missing from the season roster.',
            });
        }

        const result = await db.transaction(async (tx) => {
            // Lock the battle row so two judges submitting concurrently cannot
            // both finalize from a partial set of scores.
            const [lockedBattle] = await tx
                .select({ id: schema.omsBattles.id, status: schema.omsBattles.status })
                .from(schema.omsBattles)
                .where(eq(schema.omsBattles.id, battleId))
                .for('update');

            if (!lockedBattle) {
                return { kind: 'error' as const, status: 404, error: 'Battle not found.' };
            }
            const lockedStateError = getBattleScoringStateError(lockedBattle.status);
            if (lockedStateError) {
                return { kind: 'error' as const, status: 400, error: lockedStateError };
            }

            await tx
                .insert(schema.omsScores)
                .values({
                    battleId,
                    judgeMemberId: myJudge.judgeMemberId,
                    memberAScore,
                    memberBScore,
                    feedback,
                })
                .onConflictDoUpdate({
                    target: [schema.omsScores.battleId, schema.omsScores.judgeMemberId],
                    set: { memberAScore, memberBScore, feedback },
                });

            const allScores = await tx
                .select()
                .from(schema.omsScores)
                .where(eq(schema.omsScores.battleId, battleId));

            const finalResult = computeFinalBattleResult(
                allScores,
                battle.memberAId,
                battle.memberBId
            );

            if (!finalResult) {
                return {
                    kind: 'saved' as const,
                    finalized: false,
                    scoresCount: allScores.length,
                    requiredScores: 2,
                };
            }

            await tx
                .update(schema.omsBattles)
                .set({
                    status: 'completed',
                    memberAAvgScore: finalResult.memberAAvgScore,
                    memberBAvgScore: finalResult.memberBAvgScore,
                    winnerMemberId: finalResult.winnerMemberId,
                    completedAt: new Date(),
                })
                .where(eq(schema.omsBattles.id, battleId));

            // Unique idempotency keys guarantee re-saving/replaying a final
            // result never pays the same battle twice. Ties leave
            // winnerMemberId === null, so no win bonus is awarded.
            const xpEntries = planScoredBattleXp({
                battleId,
                seasonId: battle.seasonId,
                memberAId: battle.memberAId,
                memberBId: battle.memberBId,
                memberAUserId: userA,
                memberBUserId: userB,
                winnerMemberId: finalResult.winnerMemberId,
                judgeUserIds: judges.map((judge) => judge.userId),
            });

            if (xpEntries.length > 0) {
                await tx.insert(schema.omsXpEntries).values(xpEntries).onConflictDoNothing();
            }

            return {
                kind: 'saved' as const,
                finalized: true,
                scoresCount: finalResult.scoresCount,
                memberAAvgScore: finalResult.memberAAvgScore,
                memberBAvgScore: finalResult.memberBAvgScore,
                winnerMemberId: finalResult.winnerMemberId,
                isTie: finalResult.isTie,
            };
        });

        if (result.kind === 'error') {
            return reply.code(result.status).send({ error: result.error });
        }

        const { kind: _kind, ...payload } = result;
        return reply.send({ ok: true, ...payload });
    }

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/scores',
        { preHandler: requireAuth },
        handleSubmitBattleScore
    );
    // Legacy singular alias kept so older clients keep working.
    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/score',
        { preHandler: requireAuth },
        handleSubmitBattleScore
    );

    async function handleRecordBattleForfeit(
        req: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
    ) {
        const user = getAuthUser(req);
        const battleId = Number(req.params.id);
        if (!Number.isInteger(battleId)) {
            return reply.code(400).send({ error: 'Invalid battle id.' });
        }
        const body = (req.body || {}) as { forfeitMemberId?: unknown };

        const [battle] = await db
            .select({
                id: schema.omsBattles.id,
                seasonId: schema.omsBattles.seasonId,
                seasonStatus: schema.omsSeasons.status,
                status: schema.omsBattles.status,
                memberAId: schema.omsPairings.memberAId,
                memberBId: schema.omsPairings.memberBId,
            })
            .from(schema.omsBattles)
            .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
            .innerJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
            .where(eq(schema.omsBattles.id, battleId))
            .limit(1);

        if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
        if (isSeasonCompleted(battle.seasonStatus)) {
            return reply.code(400).send({ error: 'Season is completed. Further forfeits are locked.' });
        }
        const stateError = getBattleForfeitStateError(battle.status);
        if (stateError) return reply.code(400).send({ error: stateError });

        const judges = await db
            .select({ userId: schema.omsMembers.userId })
            .from(schema.omsJudgeAssignments)
            .innerJoin(
                schema.omsMembers,
                eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
            )
            .where(eq(schema.omsJudgeAssignments.battleId, battleId));

        const isJudge = judges.some((j) => j.userId === user.id);
        if (!isJudge && user.role !== 'admin') {
            return reply
                .code(403)
                .send({ error: 'Only an assigned judge or admin can record a forfeit.' });
        }

        const outcome = resolveForfeitOutcome(
            battle.memberAId,
            battle.memberBId,
            body.forfeitMemberId
        );
        if (!outcome.ok) {
            return reply.code(400).send({ error: outcome.error });
        }

        const [winnerMember] = await db
            .select({ userId: schema.omsMembers.userId })
            .from(schema.omsMembers)
            .where(eq(schema.omsMembers.id, outcome.winnerMemberId))
            .limit(1);

        const result = await db.transaction(async (tx) => {
            const [lockedBattle] = await tx
                .select({ id: schema.omsBattles.id, status: schema.omsBattles.status })
                .from(schema.omsBattles)
                .where(eq(schema.omsBattles.id, battleId))
                .for('update');

            if (!lockedBattle) {
                return { kind: 'error' as const, status: 404, error: 'Battle not found.' };
            }
            const lockedStateError = getBattleForfeitStateError(lockedBattle.status);
            if (lockedStateError) {
                return { kind: 'error' as const, status: 400, error: lockedStateError };
            }

            await tx
                .update(schema.omsBattles)
                .set({
                    status: 'forfeit',
                    forfeitedByMemberId: outcome.forfeitedByMemberId,
                    winnerMemberId: outcome.winnerMemberId,
                    completedAt: new Date(),
                })
                .where(eq(schema.omsBattles.id, battleId));

            const xpEntries = planForfeitBattleXp({
                battleId,
                seasonId: battle.seasonId,
                winnerUserId: winnerMember?.userId,
            });
            if (xpEntries.length > 0) {
                await tx
                    .insert(schema.omsXpEntries)
                    .values(xpEntries)
                    .onConflictDoNothing();
            }

            return { kind: 'recorded' as const };
        });

        if (result.kind === 'error') {
            return reply.code(result.status).send({ error: result.error });
        }

        return reply.send({
            ok: true,
            status: 'forfeit',
            winnerMemberId: outcome.winnerMemberId,
            forfeitedByMemberId: outcome.forfeitedByMemberId,
        });
    }

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/forfeit',
        { preHandler: requireAuth },
        handleRecordBattleForfeit
    );

    // ─── Finale Episodes ──────────────────────────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/episodes',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = Number(req.params.id);
            if (!Number.isInteger(seasonId) || seasonId <= 0) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }
            const [season] = await db
                .select({ id: schema.omsSeasons.id, status: schema.omsSeasons.status })
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);

            if (!season) return reply.code(404).send({ error: 'Season not found.' });
            if (isSeasonCompleted(season.status)) {
                return reply
                    .code(400)
                    .send({ error: 'Season is completed. Further episodes are locked.' });
            }

            const parsed = parseEpisodeInput(req.body);
            if (!parsed.ok) {
                return reply.code(400).send({ error: parsed.error });
            }
            const input = parsed.value;

            const members = await db
                .select({ id: schema.omsMembers.id, userId: schema.omsMembers.userId })
                .from(schema.omsMembers)
                .where(
                    and(
                        eq(schema.omsMembers.seasonId, seasonId),
                        inArray(schema.omsMembers.id, [input.memberAId, input.memberBId])
                    )
                );
            if (
                members.length !== 2 ||
                !members.some((member) => member.id === input.memberAId) ||
                !members.some((member) => member.id === input.memberBId)
            ) {
                return reply
                    .code(400)
                    .send({ error: 'Members not found in this season roster.' });
            }

            const dedupeInput = {
                seasonId,
                memberAId: input.memberAId,
                memberBId: input.memberBId,
                format: input.format,
                title: input.title,
            };

            const result = await db.transaction(async (tx) => {
                // Serialize episode writes per season so concurrent retries
                // cannot both pass the duplicate lookup and double-award XP.
                await tx
                    .select({ id: schema.omsSeasons.id })
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');

                const existingEpisodes = await tx
                    .select()
                    .from(schema.omsEpisodes)
                    .where(eq(schema.omsEpisodes.seasonId, seasonId));
                const existing = findDuplicateEpisode(existingEpisodes, dedupeInput);

                const episode =
                    existing ??
                    (
                        await tx
                            .insert(schema.omsEpisodes)
                            .values({
                                seasonId,
                                memberAId: input.memberAId,
                                memberBId: input.memberBId,
                                title: input.title,
                                format: input.format,
                                recordingUrl: input.recordingUrl,
                            })
                            .returning()
                    )[0];

                const xpEntries = planEpisodeXp({
                    episodeId: episode.id,
                    seasonId,
                    userIds: members.map((member) => member.userId),
                });
                if (xpEntries.length > 0) {
                    await tx
                        .insert(schema.omsXpEntries)
                        .values(xpEntries)
                        .onConflictDoNothing();
                }

                return {
                    episode,
                    deduplicated: Boolean(existing),
                };
            });

            return reply.code(result.deduplicated ? 200 : 201).send(result);
        }
    );

    // ─── XP Ledger & Rewards ──────────────────────────────────────────────────
    async function handleGetMyXp(req: FastifyRequest, reply: FastifyReply) {
        const user = getAuthUser(req);
        const balance = await getUserXpBalance(user.id);
        const entries = await db
            .select()
            .from(schema.omsXpEntries)
            .where(eq(schema.omsXpEntries.userId, user.id))
            .orderBy(desc(schema.omsXpEntries.createdAt))
            .limit(50);

        return reply.send({ balance, entries });
    }

    instance.get('/api/oms/me/xp', { preHandler: requireOmsAccess }, handleGetMyXp);
    // Documented #147 contract path; /api/oms/me/xp is kept for existing clients.
    instance.get('/api/oms/xp/me', { preHandler: requireOmsAccess }, handleGetMyXp);

    instance.get('/api/oms/rewards', { preHandler: requireOmsAccess }, async (req, reply) => {
        await ensureOmsRewardsSeeded();
        const currentUser = getAuthUser(req);

        const items = await db
            .select()
            .from(schema.omsRewardItems)
            .orderBy(asc(schema.omsRewardItems.sortOrder));

        const xpBalance = currentUser ? await getUserXpBalance(currentUser.id) : 0;
        const pendingXp = currentUser ? await getUserPendingRedemptionXp(currentUser.id) : 0;

        const myRedemptions = currentUser
            ? await db
                  .select({
                      id: schema.omsRedemptionRequests.id,
                      rewardId: schema.omsRedemptionRequests.rewardId,
                      xpCost: schema.omsRedemptionRequests.xpCost,
                      status: schema.omsRedemptionRequests.status,
                      note: schema.omsRedemptionRequests.note,
                      createdAt: schema.omsRedemptionRequests.createdAt,
                      rewardName: schema.omsRewardItems.name,
                  })
                  .from(schema.omsRedemptionRequests)
                  .innerJoin(
                      schema.omsRewardItems,
                      eq(schema.omsRedemptionRequests.rewardId, schema.omsRewardItems.id)
                  )
                  .where(eq(schema.omsRedemptionRequests.userId, currentUser.id))
                  .orderBy(desc(schema.omsRedemptionRequests.createdAt))
            : [];

        const adminRedemptions =
            currentUser?.role === 'admin'
                ? await db
                      .select({
                          id: schema.omsRedemptionRequests.id,
                          userId: schema.omsRedemptionRequests.userId,
                          rewardId: schema.omsRedemptionRequests.rewardId,
                          xpCost: schema.omsRedemptionRequests.xpCost,
                          status: schema.omsRedemptionRequests.status,
                          note: schema.omsRedemptionRequests.note,
                          createdAt: schema.omsRedemptionRequests.createdAt,
                          userName: schema.users.name,
                          userUsername: schema.users.username,
                          rewardName: schema.omsRewardItems.name,
                      })
                      .from(schema.omsRedemptionRequests)
                      .innerJoin(
                          schema.users,
                          eq(schema.omsRedemptionRequests.userId, schema.users.id)
                      )
                      .innerJoin(
                          schema.omsRewardItems,
                          eq(schema.omsRedemptionRequests.rewardId, schema.omsRewardItems.id)
                      )
                      .orderBy(desc(schema.omsRedemptionRequests.createdAt))
                : [];

        return reply.send({
            items,
            currentUser: currentUser
                ? {
                      id: currentUser.id,
                      name: currentUser.name,
                      role: currentUser.role,
                      xpBalance,
                      pendingXp,
                      availableXp: computeAvailableXp(xpBalance, pendingXp),
                  }
                : null,
            myRedemptions,
            adminRedemptions,
        });
    });

    instance.post('/api/oms/rewards', { preHandler: requireAdmin }, async (req, reply) => {
        await ensureOmsRewardsSeeded();
        const parsed = parseCreateRewardInput(req.body);
        if (!parsed.ok) {
            return reply.code(400).send({ error: parsed.error });
        }

        const input = parsed.value;
        const id = input.id ?? buildRewardSlug(input.name);

        let sortOrder = input.sortOrder;
        if (sortOrder === undefined) {
            const [minRow] = await db
                .select({
                    minSort: sql<number>`COALESCE(MIN(${schema.omsRewardItems.sortOrder}), 1)::int`,
                })
                .from(schema.omsRewardItems);
            sortOrder = Number(minRow?.minSort ?? 1) - 1;
        }

        const [existing] = await db
            .select({ id: schema.omsRewardItems.id })
            .from(schema.omsRewardItems)
            .where(eq(schema.omsRewardItems.id, id))
            .limit(1);
        if (existing) {
            return reply.code(409).send({ error: 'A reward with this id already exists.' });
        }

        const [item] = await db
            .insert(schema.omsRewardItems)
            .values({
                id,
                name: input.name,
                description: input.description,
                category: input.category,
                categoryLabel: input.categoryLabel,
                pointsCost: input.pointsCost,
                availability: input.availability,
                image: input.image,
                featured: input.featured,
                spec: input.spec,
                sortOrder,
            })
            .returning();

        return reply.code(201).send({ item });
    });

    instance.patch<{ Params: { id: string } }>(
        '/api/oms/rewards/:id',
        { preHandler: requireAdmin },
        async (req, reply) => {
            await ensureOmsRewardsSeeded();
            const rewardId = String(req.params.id || '').trim();
            if (!rewardId) {
                return reply.code(400).send({ error: 'Invalid reward id.' });
            }

            const parsed = parseUpdateRewardInput(req.body);
            if (!parsed.ok) {
                return reply.code(400).send({ error: parsed.error });
            }

            const [updated] = await db
                .update(schema.omsRewardItems)
                .set(parsed.value)
                .where(eq(schema.omsRewardItems.id, rewardId))
                .returning();

            if (!updated) {
                return reply.code(404).send({ error: 'Reward item not found.' });
            }

            return reply.send({ item: updated });
        }
    );

    instance.delete<{ Params: { id: string } }>(
        '/api/oms/rewards/:id',
        { preHandler: requireAdmin },
        async (req, reply) => {
            await ensureOmsRewardsSeeded();
            const rewardId = String(req.params.id || '').trim();
            if (!rewardId) {
                return reply.code(400).send({ error: 'Invalid reward id.' });
            }

            const [existing] = await db
                .select({ id: schema.omsRewardItems.id })
                .from(schema.omsRewardItems)
                .where(eq(schema.omsRewardItems.id, rewardId))
                .limit(1);

            if (!existing) {
                return reply.code(404).send({ error: 'Reward item not found.' });
            }

            const [linkedRedemption] = await db
                .select({ id: schema.omsRedemptionRequests.id })
                .from(schema.omsRedemptionRequests)
                .where(eq(schema.omsRedemptionRequests.rewardId, rewardId))
                .limit(1);

            if (linkedRedemption) {
                return reply.code(409).send({
                    error: 'Cannot delete a reward that has redemption requests. Mark it as coming_soon or limited instead.',
                });
            }

            await db
                .delete(schema.omsRewardItems)
                .where(eq(schema.omsRewardItems.id, rewardId));

            return reply.send({ ok: true, id: rewardId });
        }
    );

    async function handleRequestRewardRedemption(
        req: FastifyRequest,
        reply: FastifyReply,
        rewardIdOverride?: string
    ) {
        await ensureOmsRewardsSeeded();
        const user = getAuthUser(req);
        const body = (req.body || {}) as { rewardId?: string; note?: string };
        const rewardId = (rewardIdOverride ?? body.rewardId ?? '').trim();
        if (!rewardId) return reply.code(400).send({ error: 'rewardId is required.' });

        const note = typeof body.note === 'string' && body.note.trim()
            ? body.note.trim().slice(0, 300)
            : null;

        const result = await db.transaction(async (tx) => {
            // Serialize redemption requests per user to prevent double-submit XP overdrafts.
            await tx
                .select({ id: schema.users.id })
                .from(schema.users)
                .where(eq(schema.users.id, user.id))
                .for('update');

            const [item] = await tx
                .select()
                .from(schema.omsRewardItems)
                .where(eq(schema.omsRewardItems.id, rewardId))
                .limit(1);

            if (!item) return { error: 'Reward item not found.', status: 404 as const };

            const [balRow] = await tx
                .select({
                    total: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
                })
                .from(schema.omsXpEntries)
                .where(eq(schema.omsXpEntries.userId, user.id));
            const [pendingRow] = await tx
                .select({
                    total: sql<number>`COALESCE(SUM(${schema.omsRedemptionRequests.xpCost}), 0)::int`,
                })
                .from(schema.omsRedemptionRequests)
                .where(
                    and(
                        eq(schema.omsRedemptionRequests.userId, user.id),
                        eq(schema.omsRedemptionRequests.status, 'pending')
                    )
                );

            const requestError = getRedemptionRequestError(
                item.availability,
                item.pointsCost,
                Number(balRow?.total ?? 0),
                Number(pendingRow?.total ?? 0)
            );
            if (requestError) {
                return { error: requestError, status: 400 as const };
            }

            const [redemption] = await tx
                .insert(schema.omsRedemptionRequests)
                .values({
                    userId: user.id,
                    rewardId: item.id,
                    xpCost: item.pointsCost,
                    status: 'pending',
                    note,
                })
                .returning();

            return { redemption };
        });

        if ('error' in result && result.error) {
            return reply.code(result.status).send({ error: result.error });
        }
        return reply.code(201).send({ redemption: result.redemption });
    }

    instance.post('/api/oms/rewards/redeem', { preHandler: requireOmsAccess }, (req, reply) =>
        handleRequestRewardRedemption(req, reply)
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/rewards/:id/request',
        { preHandler: requireOmsAccess },
        (req, reply) => handleRequestRewardRedemption(req, reply, req.params.id)
    );

    instance.patch<{ Params: { id: string } }>(
        '/api/oms/redemptions/:id',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const admin = getAuthUser(req);
            const redemptionId = Number(req.params.id);
            if (!Number.isInteger(redemptionId) || redemptionId <= 0) {
                return reply.code(400).send({ error: 'Invalid redemption id.' });
            }
            const body = (req.body || {}) as { action?: 'approve' | 'reject'; note?: string };

            if (body.action !== 'approve' && body.action !== 'reject') {
                return reply.code(400).send({ error: 'action must be "approve" or "reject".' });
            }

            const result = await db.transaction(async (tx) => {
                const [redemption] = await tx
                    .select()
                    .from(schema.omsRedemptionRequests)
                    .where(eq(schema.omsRedemptionRequests.id, redemptionId))
                    .for('update');

                if (!redemption) return { error: 'Redemption not found.', status: 404 as const };
                if (redemption.status !== 'pending') {
                    return { error: 'Redemption has already been reviewed.', status: 400 as const };
                }

                if (body.action === 'approve') {
                    // Lock the user row so concurrent admin approvals for the same member
                    // cannot observe the same balance and overdraft OMS XP.
                    await tx
                        .select({ id: schema.users.id })
                        .from(schema.users)
                        .where(eq(schema.users.id, redemption.userId))
                        .for('update');

                    const [balRow] = await tx
                        .select({
                            total: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
                        })
                        .from(schema.omsXpEntries)
                        .where(eq(schema.omsXpEntries.userId, redemption.userId));
                    const currentBalance = Number(balRow?.total ?? 0);

                    const approvalError = getRedemptionApprovalError(
                        redemption.status,
                        currentBalance,
                        redemption.xpCost
                    );
                    if (approvalError) {
                        return { error: approvalError, status: 400 as const };
                    }

                    await tx
                        .insert(schema.omsXpEntries)
                        .values({
                            userId: redemption.userId,
                            amount: -redemption.xpCost,
                            reason: 'reward_redemption',
                            redemptionId: redemption.id,
                            idempotencyKey: `redemption:${redemption.id}:approve`,
                        })
                        .onConflictDoNothing();
                }

                const [updated] = await tx
                    .update(schema.omsRedemptionRequests)
                    .set({
                        status: body.action === 'approve' ? 'approved' : 'rejected',
                        reviewedBy: admin.id,
                        reviewedAt: new Date(),
                        ...(body.note ? { note: body.note.trim().slice(0, 300) } : {}),
                    })
                    .where(eq(schema.omsRedemptionRequests.id, redemptionId))
                    .returning();

                return { redemption: updated };
            });

            if ('error' in result && result.error) {
                return reply.code(result.status ?? 400).send({ error: result.error });
            }
            return reply.send({ redemption: result.redemption });
        }
    );
}

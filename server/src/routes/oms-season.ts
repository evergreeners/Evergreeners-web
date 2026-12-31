import { randomBytes, createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, like, lt, not, or, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { getAuthenticatedUser } from '../lib/session.js';
import { createNotification } from '../lib/notifications.js';
import {
    sendOmsBattleResultEmail,
    sendOmsInviteEmail,
    sendOmsJudgeBattleLinkEmail,
    sendOmsJudgeBattleScheduledEmail,
    sendOmsJudgeBattleSubmissionEmail,
    sendOmsMemberAddedEmail,
    sendOmsRedemptionReviewedEmail,
    sendOmsSeasonDrawnEmail,
    sendOmsTopicReviewedEmail,
    sendOmsTopicSubmittedEmail,
} from '../lib/email.js';
import { createOmsNotifier } from '../lib/oms-notifications.js';
import { parseDataImageUri, sanitizeOmsImageUrl } from '../lib/oms-avatar.js';
import { createOmsPreHandlers, getRequestAuthUser, isOmsAdminUser } from '../lib/oms-access.js';
import {
    createAddSeasonMemberHandler,
    createRemoveSeasonMemberHandler,
    createRequestRewardRedemptionHandler,
    createReviewRedemptionHandler,
    createSubmitBattleScoreHandler,
    type RewardRedemptionRepo,
} from '../lib/oms-api-handlers.js';
import {
    generateReturnMatchesDraw,
    generateSeasonDraw,
    getReturnMatchSourceSeasonNumber,
    OMS_CATEGORIES,
    OMS_CATEGORY_IDS,
    type DrawnPairing,
} from '../lib/oms-draw.js';
import {
    getBattleForfeitStateError,
    getRecommendedBattleFormat,
    isValidJudgePairForBattle,
    resolveForfeitOutcome,
} from '../lib/oms-battle.js';
import {
    computeSeasonAwards,
    getSeasonCompletionError,
    isSeasonCompleted,
} from '../lib/oms-season-awards.js';
import { ensureOmsRewardsSeeded } from '../lib/oms-rewards-seed.js';
import { validateHttpUrl } from '../lib/url-validation.js';
import {
    buildRewardSlug,
    computeAvailableXp,
    getPrizeTierForRank,
    parseCreateRewardInput,
    parseUpdateRewardInput,
    resolveRewardPosition,
} from '../lib/oms-rewards.js';
import { findDuplicateEpisode, parseEpisodeInput } from '../lib/oms-episodes.js';
import {
    buildOmsLeaderboardRows,
    buildPublicOmsLeaderboardPayload,
    isOmsSeasonStartedStatus,
    type OmsLeaderboardEventItem,
} from '../lib/oms-leaderboard.js';
import {
    OMS_V2_OPEN_SESSION_VOTING_HOURS,
    OMS_V2_XP_OPEN_SESSION_MAX_PER_VOTER,
    planEpisodeXp,
    planForfeitBattleXp,
    planV2BattlePeerXp,
    planV2BattleWinnerXp,
    planV2OpenDialogueXp,
    planV2OpenSessionXp,
    planV2SeasonEndJudgeBatchXp,
} from '../lib/oms-xp.js';
import {
    OMS_V2_BATTLE_PEER_VOTE_BUDGET,
    buildPerSeasonBattleNumberMap,
    computeBattlePeerVotingWindow,
    evaluateBattlePeerVotingEligibility,
    isValidOmsBattleFormat,
    maskV2BattleJudgeFields,
    maskV2DrawPreviewForZeroLeak,
    normalizeOmsBattleFormat,
    shouldHideV2JudgeIdentity,
    validateBattlePeerVoteSplit,
} from '../lib/oms-peer-voting.js';
import {
    OMS_MOCK_EMAIL_SUFFIX,
    OMS_MOCK_USER_ID_PREFIX,
    isOmsMockUser,
    purgeOmsMockData,
    resetAllOmsSeasonData,
} from '../lib/oms-purge.js';
import {
    classifyUserInviteStatus,
    parseBulkInviteUserIds,
} from '../lib/oms-invites.js';
import { ensureOmsV2Schema } from '../lib/oms-v2-schema.js';
import {
    extractLatestSeasonNiches,
    OMS_FOCUS_CATALOGUE,
    parseMemberNicheChoices,
    type OmsFocusId,
    type OmsNicheChoice,
    type OmsNichePriority,
    type OmsSubNicheId,
} from '../lib/oms-niches.js';
import { generateOpenDialogueGroups, generateV2SeasonDraw } from '../lib/oms-draw-v2.js';
import {
    buildDeterministicTestNiches,
    canAdminScoreV2BattleInClosedTest,
    filterVisibleOmsSeasons,
    getClosedTestAutofillError,
    getClosedTestResetError,
} from '../lib/oms-closed-test.js';

function parseOptionalDate(raw: unknown): Date | null | 'invalid' {
    if (raw === undefined || raw === null || raw === '') return null;
    if (typeof raw !== 'string') return 'invalid';
    const d = new Date(raw);
    return Number.isFinite(d.getTime()) ? d : 'invalid';
}

let mockPurgePromise: Promise<void> | null = null;

function ensureOmsMockDataPurged(): Promise<void> {
    if (!mockPurgePromise) {
        mockPurgePromise = ensureOmsV2Schema(db)
            .then(() => purgeOmsMockData(db))
            .then((res) => {
                if (res.purgedUsers > 0 || res.purgedSeasons > 0) {
                    console.log(
                        `[OMS] Purged ${res.purgedUsers} mock seed user(s) and ${res.purgedSeasons} mock season(s).`
                    );
                }
            })
            .catch((err) => {
                console.error('[OMS] Failed to purge mock seed data:', err);
                mockPurgePromise = null;
            });
    }
    return mockPurgePromise;
}

const getAuthUser = getRequestAuthUser;

function parsePositiveIntId(raw: string | undefined): number | null {
    const id = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function escapeLikePattern(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function sanitizeCurrentUser(user: ReturnType<typeof getAuthUser>) {
    return {
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        role: user.role,
        isOmsAdmin: isOmsAdminUser(user),
    };
}

function hashInviteToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
}

function getOmsAppBaseUrl(): string {
    return (process.env.OMS_APP_URL || 'https://oms.evergreeners.dev').replace(/\/+$/, '');
}

const OMS_ACCESS_CACHE_TTL_MS = 20_000;
const OMS_ACCESS_CACHE_MAX_ENTRIES = 500;
interface OmsAccessSnapshot {
    isOmsAdmin: boolean;
    hasMembership: boolean;
    expiresAt: number;
}
const omsAccessCache = new Map<string, OmsAccessSnapshot>();
const inFlightOmsAccess = new Map<string, Promise<{ isOmsAdmin: boolean; hasMembership: boolean }>>();

function invalidateOmsAccessCache(userId?: string): void {
    if (userId) {
        omsAccessCache.delete(userId);
        inFlightOmsAccess.delete(userId);
        return;
    }
    omsAccessCache.clear();
    inFlightOmsAccess.clear();
}

async function loadUserOmsAccess(
    userId: string
): Promise<{ isOmsAdmin: boolean; hasMembership: boolean }> {
    const cached = omsAccessCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
        return { isOmsAdmin: cached.isOmsAdmin, hasMembership: cached.hasMembership };
    }
    const existing = inFlightOmsAccess.get(userId);
    if (existing) return existing;

    const promise = (async () => {
        const rows = await db.execute(sql`
            SELECT
                EXISTS(SELECT 1 FROM evergreeners.oms_admins WHERE user_id = ${userId}) AS is_oms_admin,
                (
                    EXISTS(SELECT 1 FROM evergreeners.oms_members WHERE user_id = ${userId})
                    OR EXISTS(
                        SELECT 1 FROM evergreeners.oms_invites
                        WHERE user_id = ${userId} AND status = 'accepted'
                    )
                ) AS has_membership
        `);
        const row = (
            rows as Array<{ is_oms_admin?: boolean; has_membership?: boolean }>
        )?.[0];
        const value = {
            isOmsAdmin: Boolean(row?.is_oms_admin),
            hasMembership: Boolean(row?.has_membership),
        };
        if (omsAccessCache.size >= OMS_ACCESS_CACHE_MAX_ENTRIES) {
            const oldestKey = omsAccessCache.keys().next().value;
            if (oldestKey) omsAccessCache.delete(oldestKey);
        }
        omsAccessCache.set(userId, { ...value, expiresAt: Date.now() + OMS_ACCESS_CACHE_TTL_MS });
        return value;
    })().finally(() => {
        inFlightOmsAccess.delete(userId);
    });

    inFlightOmsAccess.set(userId, promise);
    return promise;
}

const { requireAuth, requireAdmin, requireOmsAccess } = createOmsPreHandlers({
    getAuthenticatedUser,
    hasOmsMembership: async (userId: string) => {
        const access = await loadUserOmsAccess(userId);
        return access.hasMembership;
    },
    hasOmsAdminAccess: async (userId: string) => {
        const access = await loadUserOmsAccess(userId);
        return access.isOmsAdmin;
    },
});

const omsNotifier = createOmsNotifier({
    createNotification,
    loadUsersByIds: async (userIds: string[]) => {
        if (userIds.length === 0) return [];
        return db
            .select({
                id: schema.users.id,
                name: schema.users.name,
                username: schema.users.username,
                email: schema.users.email,
                emailNotifications: schema.users.emailNotifications,
            })
            .from(schema.users)
            .where(inArray(schema.users.id, userIds));
    },
    emails: {
        sendSeasonDrawn: sendOmsSeasonDrawnEmail,
        sendTopicSubmitted: sendOmsTopicSubmittedEmail,
        sendTopicReviewed: sendOmsTopicReviewedEmail,
        sendBattleResult: sendOmsBattleResultEmail,
        sendRedemptionReviewed: sendOmsRedemptionReviewedEmail,
        sendJudgeBattleScheduled: sendOmsJudgeBattleScheduledEmail,
        sendJudgeBattleLink: sendOmsJudgeBattleLinkEmail,
        sendJudgeBattleSubmission: sendOmsJudgeBattleSubmissionEmail,
        sendMemberAdded: sendOmsMemberAddedEmail,
    },
});

let prizesFinalizedCache: boolean | null = null;

async function getPrizesFinalizedSetting(): Promise<boolean> {
    if (prizesFinalizedCache !== null) {
        return prizesFinalizedCache;
    }
    try {
        const rows = await db.execute(sql`
            SELECT bool_value
            FROM evergreeners.oms_settings
            WHERE key = 'prizes_finalized'
            LIMIT 1
        `);
        const val = Boolean((rows as Array<{ bool_value?: boolean }>)?.[0]?.bool_value ?? false);
        prizesFinalizedCache = val;
        return val;
    } catch {
        return false;
    }
}

async function autoFinalizeExpiredOpenSessions(seasonId: number): Promise<boolean> {
    const now = new Date();
    const expired = await db
        .select({
            id: schema.omsOpenSessions.id,
            seasonId: schema.omsOpenSessions.seasonId,
            memberId: schema.omsOpenSessions.memberId,
        })
        .from(schema.omsOpenSessions)
        .where(
            and(
                eq(schema.omsOpenSessions.seasonId, seasonId),
                eq(schema.omsOpenSessions.status, 'voting'),
                lt(schema.omsOpenSessions.votingClosesAt, now),
                isNull(schema.omsOpenSessions.pointsFinalizedAt)
            )
        );

    let finalizedAny = false;
    for (const session of expired) {
        await finalizeOpenSessionById(session.id, { force: false });
        finalizedAny = true;
    }
    return finalizedAny;
}

async function finalizeOpenSessionById(
    sessionId: number,
    options: { force: boolean }
): Promise<
    | { ok: true; totalPoints: number; votesCount: number; alreadyFinalized?: boolean }
    | { error: string; statusCode: 400 | 404 | 409 }
> {
    return db.transaction(async (tx) => {
        const [session] = await tx
            .select()
            .from(schema.omsOpenSessions)
            .where(eq(schema.omsOpenSessions.id, sessionId))
            .for('update');

        if (!session) return { error: 'Open session not found.', statusCode: 404 as const };
        if (session.pointsFinalizedAt || session.status === 'completed') {
            return { ok: true as const, totalPoints: 0, votesCount: 0, alreadyFinalized: true };
        }
        if (session.status !== 'voting') {
            return { error: 'This open session is not currently in voting.', statusCode: 400 as const };
        }
        if (
            !options.force &&
            session.votingClosesAt &&
            session.votingClosesAt.getTime() > Date.now()
        ) {
            return {
                error: 'The 48-hour voting window is still open.',
                statusCode: 409 as const,
            };
        }

        const [agg] = await tx
            .select({
                totalPoints: sql<number>`COALESCE(SUM(${schema.omsOpenSessionVotes.points}), 0)::int`,
                votesCount: sql<number>`COUNT(*)::int`,
            })
            .from(schema.omsOpenSessionVotes)
            .where(eq(schema.omsOpenSessionVotes.openSessionId, sessionId));

        const [presenter] = await tx
            .select({ userId: schema.omsMembers.userId })
            .from(schema.omsMembers)
            .where(eq(schema.omsMembers.id, session.memberId))
            .limit(1);

        const totalPoints = Number(agg?.totalPoints ?? 0);
        const votesCount = Number(agg?.votesCount ?? 0);
        const xpEntries = planV2OpenSessionXp({
            openSessionId: session.id,
            seasonId: session.seasonId,
            presenterUserId: presenter?.userId,
            totalPoints,
        });

        if (xpEntries.length > 0) {
            await tx.insert(schema.omsXpEntries).values(xpEntries).onConflictDoNothing();
        }

        await tx
            .update(schema.omsOpenSessions)
            .set({
                status: 'completed',
                pointsFinalizedAt: new Date(),
            })
            .where(eq(schema.omsOpenSessions.id, sessionId));

        return { ok: true as const, totalPoints, votesCount };
    });
}

async function autoFinalizeExpiredBattleVotes(seasonId: number): Promise<boolean> {
    const now = new Date();
    const expired = await db
        .select({ id: schema.omsBattles.id })
        .from(schema.omsBattles)
        .where(
            and(
                eq(schema.omsBattles.seasonId, seasonId),
                eq(schema.omsBattles.status, 'completed'),
                lt(schema.omsBattles.peerVotingClosesAt, now),
                isNull(schema.omsBattles.peerVotesFinalizedAt)
            )
        );

    let finalizedAny = false;
    for (const battle of expired) {
        await finalizeBattlePeerVotesById(battle.id, { force: false });
        finalizedAny = true;
    }
    return finalizedAny;
}

async function finalizeBattlePeerVotesById(
    battleId: number,
    options: { force: boolean }
): Promise<
    | {
          ok: true;
          memberATotalPoints: number;
          memberBTotalPoints: number;
          votesCount: number;
          alreadyFinalized?: boolean;
      }
    | { error: string; statusCode: 400 | 404 | 409 }
> {
    return db.transaction(async (tx) => {
        const [battle] = await tx
            .select({
                id: schema.omsBattles.id,
                seasonId: schema.omsBattles.seasonId,
                status: schema.omsBattles.status,
                challengerMemberId: schema.omsBattles.challengerMemberId,
                hostMemberId: schema.omsBattles.hostMemberId,
                peerVotingOpensAt: schema.omsBattles.peerVotingOpensAt,
                peerVotingClosesAt: schema.omsBattles.peerVotingClosesAt,
                peerVotesFinalizedAt: schema.omsBattles.peerVotesFinalizedAt,
            })
            .from(schema.omsBattles)
            .where(eq(schema.omsBattles.id, battleId))
            .for('update');

        if (!battle) return { error: 'Battle not found.', statusCode: 404 as const };
        if (battle.peerVotesFinalizedAt) {
            const [agg] = await tx
                .select({
                    memberATotalPoints: sql<number>`COALESCE(SUM(${schema.omsBattleVotes.memberAPoints}), 0)::int`,
                    memberBTotalPoints: sql<number>`COALESCE(SUM(${schema.omsBattleVotes.memberBPoints}), 0)::int`,
                    votesCount: sql<number>`COUNT(*)::int`,
                })
                .from(schema.omsBattleVotes)
                .where(eq(schema.omsBattleVotes.battleId, battleId));
            return {
                ok: true as const,
                memberATotalPoints: Number(agg?.memberATotalPoints ?? 0),
                memberBTotalPoints: Number(agg?.memberBTotalPoints ?? 0),
                votesCount: Number(agg?.votesCount ?? 0),
                alreadyFinalized: true,
            };
        }
        if (battle.status !== 'completed' || !battle.peerVotingOpensAt) {
            return {
                error: 'Peer voting is not open for this battle.',
                statusCode: 400 as const,
            };
        }
        if (
            !options.force &&
            battle.peerVotingClosesAt &&
            battle.peerVotingClosesAt.getTime() > Date.now()
        ) {
            return {
                error: 'The 48-hour peer voting window is still open.',
                statusCode: 409 as const,
            };
        }

        const [agg] = await tx
            .select({
                memberATotalPoints: sql<number>`COALESCE(SUM(${schema.omsBattleVotes.memberAPoints}), 0)::int`,
                memberBTotalPoints: sql<number>`COALESCE(SUM(${schema.omsBattleVotes.memberBPoints}), 0)::int`,
                votesCount: sql<number>`COUNT(*)::int`,
            })
            .from(schema.omsBattleVotes)
            .where(eq(schema.omsBattleVotes.battleId, battleId));

        const memberATotalPoints = Number(agg?.memberATotalPoints ?? 0);
        const memberBTotalPoints = Number(agg?.memberBTotalPoints ?? 0);
        const votesCount = Number(agg?.votesCount ?? 0);

        const participantIds = [battle.challengerMemberId, battle.hostMemberId].filter(
            (id): id is number => typeof id === 'number'
        );
        const participants =
            participantIds.length > 0
                ? await tx
                      .select({
                          id: schema.omsMembers.id,
                          userId: schema.omsMembers.userId,
                      })
                      .from(schema.omsMembers)
                      .where(inArray(schema.omsMembers.id, participantIds))
                : [];

        const memberAUserId =
            participants.find((p) => p.id === battle.challengerMemberId)?.userId ?? null;
        const memberBUserId =
            participants.find((p) => p.id === battle.hostMemberId)?.userId ?? null;

        const xpEntries = planV2BattlePeerXp({
            battleId,
            seasonId: battle.seasonId,
            memberAUserId,
            memberBUserId,
            memberATotalPoints,
            memberBTotalPoints,
        });
        if (xpEntries.length > 0) {
            await tx.insert(schema.omsXpEntries).values(xpEntries).onConflictDoNothing();
        }

        await tx
            .update(schema.omsBattles)
            .set({ peerVotesFinalizedAt: new Date() })
            .where(eq(schema.omsBattles.id, battleId));

        return { ok: true as const, memberATotalPoints, memberBTotalPoints, votesCount };
    });
}

function nonOrphanedXpCondition() {
    return or(
        isNotNull(schema.omsXpEntries.seasonId),
        eq(schema.omsXpEntries.reason, 'reward_redemption')
    );
}

async function getUserXpBalance(userId: string): Promise<number> {
    const [row] = await db
        .select({
            total: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
        })
        .from(schema.omsXpEntries)
        .where(and(eq(schema.omsXpEntries.userId, userId), nonOrphanedXpCondition()));
    return Number(row?.total ?? 0);
}

async function loadUserLatestSavedNiches(userId: string): Promise<OmsNicheChoice[]> {
    const rows = await db
        .select({
            seasonId: schema.omsMemberNiches.seasonId,
            focusId: schema.omsMemberNiches.focusId,
            subNicheId: schema.omsMemberNiches.subNicheId,
            priority: schema.omsMemberNiches.priority,
        })
        .from(schema.omsMemberNiches)
        .where(eq(schema.omsMemberNiches.userId, userId));
    return extractLatestSeasonNiches(rows);
}

async function carryForwardUserNichesToSeason(
    seasonId: number,
    userId: string
): Promise<OmsNicheChoice[]> {
    const existing = await db
        .select({
            focusId: schema.omsMemberNiches.focusId,
            subNicheId: schema.omsMemberNiches.subNicheId,
            priority: schema.omsMemberNiches.priority,
        })
        .from(schema.omsMemberNiches)
        .where(
            and(
                eq(schema.omsMemberNiches.seasonId, seasonId),
                eq(schema.omsMemberNiches.userId, userId)
            )
        )
        .orderBy(asc(schema.omsMemberNiches.priority));

    if (existing.length > 0) {
        return existing.map((row) => ({
            focusId: row.focusId as OmsFocusId,
            subNicheId: row.subNicheId as OmsSubNicheId,
            priority: row.priority as OmsNichePriority,
        }));
    }

    const latest = await loadUserLatestSavedNiches(userId);
    if (latest.length === 0) return [];

    await db
        .insert(schema.omsMemberNiches)
        .values(
            latest.map((c) => ({
                seasonId,
                userId,
                focusId: c.focusId,
                subNicheId: c.subNicheId,
                priority: c.priority,
            }))
        )
        .onConflictDoNothing();

    return latest;
}

async function loadSeasonLeaderboard(seasonId: number) {
    const [season] = await db
        .select()
        .from(schema.omsSeasons)
        .where(eq(schema.omsSeasons.id, seasonId))
        .limit(1);
    if (!season) return null;

    const [memberRows, rawBattleRows] = await Promise.all([
        db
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
            .orderBy(asc(schema.omsMembers.id)),
        db
            .select({
                id: schema.omsBattles.id,
                pairingMemberAId: schema.omsPairings.memberAId,
                pairingMemberBId: schema.omsPairings.memberBId,
                challengerMemberId: schema.omsBattles.challengerMemberId,
                hostMemberId: schema.omsBattles.hostMemberId,
                category: schema.omsBattles.category,
                topicStatus: schema.omsBattles.topicStatus,
                status: schema.omsBattles.status,
                winnerMemberId: schema.omsBattles.winnerMemberId,
            })
            .from(schema.omsBattles)
            .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
            .where(eq(schema.omsBattles.seasonId, seasonId)),
    ]);

    const battleRows = rawBattleRows.map((row) => ({
        id: row.id,
        memberAId: row.pairingMemberAId ?? row.challengerMemberId ?? 0,
        memberBId: row.pairingMemberBId ?? row.hostMemberId ?? 0,
        category: row.category,
        topicStatus: row.topicStatus,
        status: row.status,
        winnerMemberId: row.winnerMemberId,
    }));

    const ids = battleRows.map((row) => row.id);
    const memberUserIds = memberRows.map((m) => m.userId);
    const [scoreRows, xpRows, seasonXpRows] = await Promise.all([
        ids.length > 0
            ? db
                  .select({ judgeMemberId: schema.omsScores.judgeMemberId })
                  .from(schema.omsScores)
                  .where(inArray(schema.omsScores.battleId, ids))
            : Promise.resolve([]),
        memberUserIds.length > 0
            ? db
                  .select({
                      userId: schema.omsXpEntries.userId,
                      totalXp: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
                  })
                  .from(schema.omsXpEntries)
                  .where(
                      and(
                          inArray(schema.omsXpEntries.userId, memberUserIds),
                          nonOrphanedXpCondition()
                      )
                  )
                  .groupBy(schema.omsXpEntries.userId)
            : Promise.resolve([]),
        db
            .select({
                userId: schema.omsXpEntries.userId,
                totalXp: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
            })
            .from(schema.omsXpEntries)
            .where(eq(schema.omsXpEntries.seasonId, seasonId))
            .groupBy(schema.omsXpEntries.userId),
    ]);

    return {
        season,
        leaderboard: buildOmsLeaderboardRows({
            members: memberRows.map((m) => ({
                ...m,
                image: sanitizeOmsImageUrl(m.userId, m.image),
            })),
            battles: battleRows,
            scores: scoreRows,
            xpTotalByUserId: new Map(
                xpRows.map((row) => [row.userId, Number(row.totalXp ?? 0)])
            ),
            seasonXpByUserId: new Map(
                seasonXpRows.map((row) => [row.userId, Number(row.totalXp ?? 0)])
            ),
            hideJudgeCounts: shouldHideV2JudgeIdentity(season.flowVersion),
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

const omsStreamClients = new Set<FastifyReply>();

export function broadcastOmsUpdate(topic = 'refresh'): void {
    if (omsStreamClients.size === 0) return;
    const payload = `event: oms-update\ndata: ${JSON.stringify({ topic, ts: Date.now() })}\n\n`;
    for (const client of omsStreamClients) {
        try {
            client.raw.write(payload);
        } catch {
            omsStreamClients.delete(client);
        }
    }
}

export async function omsSeasonRoutes(instance: FastifyInstance): Promise<void> {
    // Warm up schema guard & mock purge in the background before the first request arrives
    void ensureOmsMockDataPurged();

    // ─── Real-time SSE Stream ─────────────────────────────────────────────────
    instance.get('/api/oms/stream', { preHandler: requireOmsAccess }, async (req, reply) => {
        reply.raw.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
        });
        reply.raw.write('event: connected\ndata: {"ok":true}\n\n');
        omsStreamClients.add(reply);

        const heartbeat = setInterval(() => {
            try {
                reply.raw.write(': keepalive\n\n');
            } catch {
                clearInterval(heartbeat);
                omsStreamClients.delete(reply);
            }
        }, 25_000);

        req.raw.on('close', () => {
            clearInterval(heartbeat);
            omsStreamClients.delete(reply);
        });

        return reply;
    });

    // ─── Cached Avatar Binary Endpoint (prevents MB-sized base64 JSON bloat) ─
    instance.get('/api/oms/avatar/:userId', async (req, reply) => {
        const { userId } = (req.params || {}) as { userId?: string };
        const cleanId = typeof userId === 'string' ? userId.trim() : '';
        if (!cleanId) {
            return reply.code(404).send({ error: 'Avatar not found' });
        }

        const [row] = await db
            .select({ image: schema.users.image })
            .from(schema.users)
            .where(eq(schema.users.id, cleanId))
            .limit(1);

        if (!row?.image) {
            return reply.code(404).send({ error: 'Avatar not found' });
        }

        const parsed = parseDataImageUri(row.image);
        if (parsed) {
            return reply
                .header('Content-Type', parsed.contentType)
                .header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
                .send(parsed.buffer);
        }

        if (/^https?:\/\//i.test(row.image)) {
            return reply.redirect(row.image, 302);
        }

        return reply.code(404).send({ error: 'Avatar not found' });
    });

    // ─── Season Overview ──────────────────────────────────────────────────────
    // ─── Public Read-Only Season Leaderboard ──────────────────────────────────
    instance.get('/api/oms/leaderboard/public', async (_req, reply) => {
        await ensureOmsMockDataPurged();
        await ensureOmsRewardsSeeded();
        const [[latestSeason], prizesFinalized, rewardItems] = await Promise.all([
            db
                .select()
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.isClosedTest, false))
                .orderBy(desc(schema.omsSeasons.number))
                .limit(1),
            getPrizesFinalizedSetting(),
            db.select().from(schema.omsRewardItems).orderBy(asc(schema.omsRewardItems.sortOrder)),
        ]);

        if (!latestSeason) {
            return reply.send(
                buildPublicOmsLeaderboardPayload({
                    season: null,
                    memberCount: 0,
                    rows: [],
                    prizesFinalized,
                })
            );
        }

        if (!isOmsSeasonStartedStatus(latestSeason.status)) {
            const [cntRow] = await db
                .select({ cnt: sql<number>`COUNT(*)::int` })
                .from(schema.omsMembers)
                .where(eq(schema.omsMembers.seasonId, latestSeason.id));
            return reply.send(
                buildPublicOmsLeaderboardPayload({
                    season: latestSeason,
                    memberCount: Number(cntRow?.cnt ?? 0),
                    rows: [],
                    prizesFinalized,
                })
            );
        }

        if (latestSeason.flowVersion === 2) {
            await autoFinalizeExpiredOpenSessions(latestSeason.id).catch(() => false);
        }

        const result = await loadSeasonLeaderboard(latestSeason.id);
        const rows = result?.leaderboard ?? [];
        reply.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
        return reply.send(
            buildPublicOmsLeaderboardPayload({
                season: latestSeason,
                memberCount: rows.length,
                rows,
                prizesFinalized,
                resolvePrizeLabel: (rank) => getPrizeTierForRank(rank, rewardItems).positionLabel,
            })
        );
    });

    instance.get('/api/oms/niches', { preHandler: requireOmsAccess }, async (req, reply) => {
        const query = (req.query || {}) as { seasonId?: string };
        const currentUser = getAuthUser(req);
        const isRequestAdmin = isOmsAdminUser(currentUser);

        const [rawAllSeasons, membershipRows, xpBalance] = await Promise.all([
            db.select().from(schema.omsSeasons).orderBy(asc(schema.omsSeasons.number)),
            currentUser
                ? db
                      .select({
                          id: schema.omsMembers.id,
                          seasonId: schema.omsMembers.seasonId,
                      })
                      .from(schema.omsMembers)
                      .where(eq(schema.omsMembers.userId, currentUser.id))
                : Promise.resolve([]),
            currentUser ? getUserXpBalance(currentUser.id) : Promise.resolve(0),
        ]);

        const memberSeasonIds = new Set<number>(membershipRows.map((row) => row.seasonId));
        const allSeasons = filterVisibleOmsSeasons(rawAllSeasons, {
            isAdmin: isRequestAdmin,
            memberSeasonIds,
        });

        const activeSeason =
            query.seasonId && Number.isInteger(Number(query.seasonId))
                ? allSeasons.find((s) => s.id === Number(query.seasonId))
                : allSeasons[allSeasons.length - 1];

        const currentMemberId = activeSeason
            ? (membershipRows.find((m) => m.seasonId === activeSeason.id)?.id ?? null)
            : null;

        if (!activeSeason) {
            return reply.send({
                seasons: [],
                activeSeason: null,
                focusCatalogue: OMS_FOCUS_CATALOGUE,
                myNiches: [],
                currentUser: currentUser
                    ? {
                          ...sanitizeCurrentUser(currentUser),
                          xpBalance,
                          memberId: null,
                      }
                    : null,
            });
        }

        let myNiches = currentUser
            ? await db
                  .select({
                      focusId: schema.omsMemberNiches.focusId,
                      subNicheId: schema.omsMemberNiches.subNicheId,
                      priority: schema.omsMemberNiches.priority,
                  })
                  .from(schema.omsMemberNiches)
                  .where(
                      and(
                          eq(schema.omsMemberNiches.seasonId, activeSeason.id),
                          eq(schema.omsMemberNiches.userId, currentUser.id)
                      )
                  )
                  .orderBy(asc(schema.omsMemberNiches.priority))
            : [];

        if (
            currentUser &&
            myNiches.length === 0 &&
            activeSeason.lockedAt === null &&
            activeSeason.status === 'draft'
        ) {
            myNiches = await carryForwardUserNichesToSeason(activeSeason.id, currentUser.id).catch(
                () => []
            );
        }

        return reply.send({
            seasons: allSeasons,
            activeSeason,
            focusCatalogue: OMS_FOCUS_CATALOGUE,
            myNiches,
            currentUser: currentUser
                ? {
                      ...sanitizeCurrentUser(currentUser),
                      xpBalance,
                      memberId: currentMemberId,
                  }
                : null,
        });
    });

    instance.get('/api/oms/season', { preHandler: requireOmsAccess }, async (req, reply) => {
        await ensureOmsMockDataPurged();
        const query = (req.query || {}) as { seasonId?: string };
        const currentUser = getAuthUser(req);

        const isRequestAdmin = isOmsAdminUser(currentUser);
        const [rawAllSeasons, membershipRows] = await Promise.all([
            db
                .select()
                .from(schema.omsSeasons)
                .orderBy(asc(schema.omsSeasons.number)),
            !isRequestAdmin && currentUser
                ? db
                      .select({ seasonId: schema.omsMembers.seasonId })
                      .from(schema.omsMembers)
                      .where(eq(schema.omsMembers.userId, currentUser.id))
                : Promise.resolve([]),
        ]);

        const memberSeasonIds = new Set<number>(membershipRows.map((row) => row.seasonId));
        const allSeasons = filterVisibleOmsSeasons(rawAllSeasons, {
            isAdmin: isRequestAdmin,
            memberSeasonIds,
        });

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
                          ...sanitizeCurrentUser(currentUser),
                          xpBalance: await getUserXpBalance(currentUser.id),
                          memberId: null,
                      }
                    : null,
            });
        }

        let [
            memberRows,
            rawBattleRows,
            episodes,
            nicheRows,
            openSessionRows,
            openDialogueRows,
            prizesFinalized,
            seasonXpEntryRows,
        ] = await Promise.all([
            db
                .select({
                    id: schema.omsMembers.id,
                    seasonId: schema.omsMembers.seasonId,
                    userId: schema.omsMembers.userId,
                    displayName: schema.omsMembers.displayName,
                    createdAt: schema.omsMembers.createdAt,
                    name: schema.users.name,
                    username: schema.users.username,
                    image: schema.users.image,
                })
                .from(schema.omsMembers)
                .innerJoin(schema.users, eq(schema.omsMembers.userId, schema.users.id))
                .where(eq(schema.omsMembers.seasonId, activeSeason.id))
                .orderBy(asc(schema.omsMembers.id)),
            db
                .select({
                    id: schema.omsBattles.id,
                    seasonId: schema.omsBattles.seasonId,
                    pairingId: schema.omsBattles.pairingId,
                    challengerMemberId: schema.omsBattles.challengerMemberId,
                    hostMemberId: schema.omsBattles.hostMemberId,
                    judgeMemberId: schema.omsBattles.judgeMemberId,
                    legNumber: schema.omsBattles.legNumber,
                    matchedFocusId: schema.omsBattles.matchedFocusId,
                    matchedSubNicheId: schema.omsBattles.matchedSubNicheId,
                    matchTier: schema.omsBattles.matchTier,
                    suggestedAt: schema.omsBattles.suggestedAt,
                    battleFormat: schema.omsBattles.battleFormat,
                    sessionUrl: schema.omsBattles.sessionUrl,
                    sessionUrlUpdatedAt: schema.omsBattles.sessionUrlUpdatedAt,
                    challengerSubmissionUrl: schema.omsBattles.challengerSubmissionUrl,
                    challengerSubmissionNote: schema.omsBattles.challengerSubmissionNote,
                    challengerSubmittedAt: schema.omsBattles.challengerSubmittedAt,
                    hostSubmissionUrl: schema.omsBattles.hostSubmissionUrl,
                    hostSubmissionNote: schema.omsBattles.hostSubmissionNote,
                    hostSubmittedAt: schema.omsBattles.hostSubmittedAt,
                    peerVotingOpensAt: schema.omsBattles.peerVotingOpensAt,
                    peerVotingClosesAt: schema.omsBattles.peerVotingClosesAt,
                    peerVotesFinalizedAt: schema.omsBattles.peerVotesFinalizedAt,
                    verificationStatus: schema.omsBattles.verificationStatus,
                    verificationNote: schema.omsBattles.verificationNote,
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
                    pairingMemberAId: schema.omsPairings.memberAId,
                    pairingMemberBId: schema.omsPairings.memberBId,
                    pairingTopicPickerId: schema.omsPairings.topicPickerId,
                })
                .from(schema.omsBattles)
                .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .where(eq(schema.omsBattles.seasonId, activeSeason.id))
                .orderBy(asc(schema.omsBattles.id)),
            db
                .select()
                .from(schema.omsEpisodes)
                .where(eq(schema.omsEpisodes.seasonId, activeSeason.id))
                .orderBy(desc(schema.omsEpisodes.recordedAt)),
            activeSeason.flowVersion === 2
                ? db
                      .select({
                          userId: schema.omsMemberNiches.userId,
                          focusId: schema.omsMemberNiches.focusId,
                          subNicheId: schema.omsMemberNiches.subNicheId,
                          priority: schema.omsMemberNiches.priority,
                      })
                      .from(schema.omsMemberNiches)
                      .where(eq(schema.omsMemberNiches.seasonId, activeSeason.id))
                      .orderBy(asc(schema.omsMemberNiches.priority))
                : Promise.resolve([]),
            activeSeason.flowVersion === 2
                ? db
                      .select()
                      .from(schema.omsOpenSessions)
                      .where(eq(schema.omsOpenSessions.seasonId, activeSeason.id))
                      .orderBy(asc(schema.omsOpenSessions.id))
                : Promise.resolve([]),
            activeSeason.flowVersion === 2
                ? db
                      .select()
                      .from(schema.omsOpenDialogues)
                      .where(eq(schema.omsOpenDialogues.seasonId, activeSeason.id))
                      .orderBy(asc(schema.omsOpenDialogues.id))
                : Promise.resolve([]),
            getPrizesFinalizedSetting(),
            db
                .select()
                .from(schema.omsXpEntries)
                .where(eq(schema.omsXpEntries.seasonId, activeSeason.id))
                .orderBy(asc(schema.omsXpEntries.createdAt)),
        ]);

        if (activeSeason.flowVersion === 2) {
            const nowMs = Date.now();
            const hasExpiredVotingSession = openSessionRows.some(
                (s) =>
                    s.status === 'voting' &&
                    s.votingClosesAt !== null &&
                    s.votingClosesAt.getTime() <= nowMs &&
                    s.pointsFinalizedAt === null
            );
            const hasExpiredBattlePeerVoting = rawBattleRows.some(
                (b) =>
                    b.status === 'completed' &&
                    b.peerVotingClosesAt !== null &&
                    b.peerVotingClosesAt.getTime() <= nowMs &&
                    b.peerVotesFinalizedAt === null
            );
            let finalizedSessions = false;
            let finalizedBattleVotes = false;
            if (hasExpiredVotingSession) {
                finalizedSessions = await autoFinalizeExpiredOpenSessions(activeSeason.id).catch(
                    () => false
                );
            }
            if (hasExpiredBattlePeerVoting) {
                finalizedBattleVotes = await autoFinalizeExpiredBattleVotes(activeSeason.id).catch(
                    () => false
                );
            }
            if (finalizedSessions || finalizedBattleVotes) {
                const [refreshedSessions, refreshedBattles, refreshedXp] = await Promise.all([
                    finalizedSessions
                        ? db
                              .select()
                              .from(schema.omsOpenSessions)
                              .where(eq(schema.omsOpenSessions.seasonId, activeSeason.id))
                              .orderBy(asc(schema.omsOpenSessions.id))
                        : Promise.resolve(openSessionRows),
                    finalizedBattleVotes
                        ? db
                              .select({
                                  id: schema.omsBattles.id,
                                  seasonId: schema.omsBattles.seasonId,
                                  pairingId: schema.omsBattles.pairingId,
                                  challengerMemberId: schema.omsBattles.challengerMemberId,
                                  hostMemberId: schema.omsBattles.hostMemberId,
                                  judgeMemberId: schema.omsBattles.judgeMemberId,
                                  legNumber: schema.omsBattles.legNumber,
                                  matchedFocusId: schema.omsBattles.matchedFocusId,
                                  matchedSubNicheId: schema.omsBattles.matchedSubNicheId,
                                  matchTier: schema.omsBattles.matchTier,
                                  suggestedAt: schema.omsBattles.suggestedAt,
                                  battleFormat: schema.omsBattles.battleFormat,
                                  sessionUrl: schema.omsBattles.sessionUrl,
                                  sessionUrlUpdatedAt: schema.omsBattles.sessionUrlUpdatedAt,
                                  challengerSubmissionUrl: schema.omsBattles.challengerSubmissionUrl,
                                  challengerSubmissionNote: schema.omsBattles.challengerSubmissionNote,
                                  challengerSubmittedAt: schema.omsBattles.challengerSubmittedAt,
                                  hostSubmissionUrl: schema.omsBattles.hostSubmissionUrl,
                                  hostSubmissionNote: schema.omsBattles.hostSubmissionNote,
                                  hostSubmittedAt: schema.omsBattles.hostSubmittedAt,
                                  peerVotingOpensAt: schema.omsBattles.peerVotingOpensAt,
                                  peerVotingClosesAt: schema.omsBattles.peerVotingClosesAt,
                                  peerVotesFinalizedAt: schema.omsBattles.peerVotesFinalizedAt,
                                  verificationStatus: schema.omsBattles.verificationStatus,
                                  verificationNote: schema.omsBattles.verificationNote,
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
                                  pairingMemberAId: schema.omsPairings.memberAId,
                                  pairingMemberBId: schema.omsPairings.memberBId,
                                  pairingTopicPickerId: schema.omsPairings.topicPickerId,
                              })
                              .from(schema.omsBattles)
                              .leftJoin(
                                  schema.omsPairings,
                                  eq(schema.omsBattles.pairingId, schema.omsPairings.id)
                              )
                              .where(eq(schema.omsBattles.seasonId, activeSeason.id))
                              .orderBy(asc(schema.omsBattles.id))
                        : Promise.resolve(rawBattleRows),
                    db
                        .select()
                        .from(schema.omsXpEntries)
                        .where(eq(schema.omsXpEntries.seasonId, activeSeason.id))
                        .orderBy(asc(schema.omsXpEntries.createdAt)),
                ]);
                openSessionRows = refreshedSessions;
                rawBattleRows = refreshedBattles;
                seasonXpEntryRows = refreshedXp;
            }
        }

        const battleNumberById = buildPerSeasonBattleNumberMap(rawBattleRows);
        const battleRows = rawBattleRows.map((b, idx) => ({
            ...b,
            battleNumber: battleNumberById.get(b.id) ?? idx + 1,
            battleFormat: normalizeOmsBattleFormat(b.battleFormat),
            memberAId: b.pairingMemberAId ?? b.challengerMemberId ?? 0,
            memberBId: b.pairingMemberBId ?? b.hostMemberId ?? 0,
            topicPickerId: b.pairingTopicPickerId ?? b.challengerMemberId ?? 0,
        }));

        const memberNichesByUserId: Record<string, OmsNicheChoice[]> = {};
        for (const row of nicheRows) {
            const list = memberNichesByUserId[row.userId] ?? [];
            list.push({
                focusId: row.focusId as OmsFocusId,
                subNicheId: row.subNicheId as OmsSubNicheId,
                priority: row.priority as OmsNichePriority,
            });
            memberNichesByUserId[row.userId] = list;
        }
        let myNiches = currentUser ? memberNichesByUserId[currentUser.id] ?? [] : [];
        if (
            currentUser &&
            myNiches.length === 0 &&
            activeSeason.lockedAt === null &&
            activeSeason.status === 'draft'
        ) {
            const carried = await carryForwardUserNichesToSeason(
                activeSeason.id,
                currentUser.id
            ).catch(() => []);
            if (carried.length > 0) {
                myNiches = carried;
                memberNichesByUserId[currentUser.id] = carried;
            }
        }

        memberRows = memberRows.map((m) => ({
            ...m,
            image: sanitizeOmsImageUrl(m.userId, m.image),
        }));
        const memberById = new Map(memberRows.map((m) => [m.id, m]));
        const memberByUserId = new Map(memberRows.map((m) => [m.userId, m]));
        const isAdmin = isOmsAdminUser(currentUser);
        const isV2Season = activeSeason.flowVersion === 2;
        const currentMember = currentUser ? memberByUserId.get(currentUser.id) : undefined;

        const battleIds = battleRows.map((b) => b.id);
        const memberUserIds = memberRows.map((m) => m.userId);
        const xpLookupUserIds = currentUser
            ? Array.from(new Set([...memberUserIds, currentUser.id]))
            : memberUserIds;
        const openSessionIds = openSessionRows.map((s) => s.id);
        const openDialogueIds = openDialogueRows.map((d) => d.id);

        const [
            judgeRows,
            scoreRows,
            xpRows,
            sessionVoteAggRows,
            myVoteRows,
            dialogueParticipantRows,
            battleVoteAggRows,
            myBattleVoteRows,
        ] = await Promise.all([
            battleIds.length > 0
                ? db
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
                : Promise.resolve([]),
            battleIds.length > 0
                ? db
                      .select({
                          id: schema.omsScores.id,
                          battleId: schema.omsScores.battleId,
                          judgeMemberId: schema.omsScores.judgeMemberId,
                          judgeUserId: schema.omsMembers.userId,
                          memberAScore: schema.omsScores.memberAScore,
                          memberBScore: schema.omsScores.memberBScore,
                          feedback: schema.omsScores.feedback,
                          submittedAt: schema.omsScores.submittedAt,
                          judgeName: schema.omsMembers.displayName,
                      })
                      .from(schema.omsScores)
                      .leftJoin(
                          schema.omsMembers,
                          eq(schema.omsScores.judgeMemberId, schema.omsMembers.id)
                      )
                      .where(inArray(schema.omsScores.battleId, battleIds))
                : Promise.resolve([]),
            xpLookupUserIds.length > 0
                ? db
                      .select({
                          userId: schema.omsXpEntries.userId,
                          totalXp: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
                      })
                      .from(schema.omsXpEntries)
                      .where(
                          and(
                              inArray(schema.omsXpEntries.userId, xpLookupUserIds),
                              nonOrphanedXpCondition()
                          )
                      )
                      .groupBy(schema.omsXpEntries.userId)
                : Promise.resolve([]),
            openSessionIds.length > 0
                ? db
                      .select({
                          openSessionId: schema.omsOpenSessionVotes.openSessionId,
                          totalPoints: sql<number>`COALESCE(SUM(${schema.omsOpenSessionVotes.points}), 0)::int`,
                          votesCount: sql<number>`COUNT(*)::int`,
                      })
                      .from(schema.omsOpenSessionVotes)
                      .where(inArray(schema.omsOpenSessionVotes.openSessionId, openSessionIds))
                      .groupBy(schema.omsOpenSessionVotes.openSessionId)
                : Promise.resolve([]),
            openSessionIds.length > 0 && currentMember
                ? db
                      .select({
                          openSessionId: schema.omsOpenSessionVotes.openSessionId,
                          points: schema.omsOpenSessionVotes.points,
                          note: schema.omsOpenSessionVotes.note,
                      })
                      .from(schema.omsOpenSessionVotes)
                      .where(
                          and(
                              inArray(schema.omsOpenSessionVotes.openSessionId, openSessionIds),
                              eq(schema.omsOpenSessionVotes.voterMemberId, currentMember.id)
                          )
                      )
                : Promise.resolve([]),
            openDialogueIds.length > 0
                ? db
                      .select()
                      .from(schema.omsOpenDialogueParticipants)
                      .where(
                          inArray(schema.omsOpenDialogueParticipants.dialogueId, openDialogueIds)
                      )
                : Promise.resolve([]),
            isV2Season && battleIds.length > 0
                ? db
                      .select({
                          battleId: schema.omsBattleVotes.battleId,
                          memberATotalPoints: sql<number>`COALESCE(SUM(${schema.omsBattleVotes.memberAPoints}), 0)::int`,
                          memberBTotalPoints: sql<number>`COALESCE(SUM(${schema.omsBattleVotes.memberBPoints}), 0)::int`,
                          votesCount: sql<number>`COUNT(*)::int`,
                      })
                      .from(schema.omsBattleVotes)
                      .where(inArray(schema.omsBattleVotes.battleId, battleIds))
                      .groupBy(schema.omsBattleVotes.battleId)
                : Promise.resolve([]),
            isV2Season && battleIds.length > 0 && currentMember
                ? db
                      .select({
                          battleId: schema.omsBattleVotes.battleId,
                          memberAPoints: schema.omsBattleVotes.memberAPoints,
                          memberBPoints: schema.omsBattleVotes.memberBPoints,
                          note: schema.omsBattleVotes.note,
                      })
                      .from(schema.omsBattleVotes)
                      .where(
                          and(
                              inArray(schema.omsBattleVotes.battleId, battleIds),
                              eq(schema.omsBattleVotes.voterMemberId, currentMember.id)
                          )
                      )
                : Promise.resolve([]),
        ]);

        const xpMap = new Map<string, number>();
        for (const r of xpRows) {
            xpMap.set(r.userId, Number(r.totalXp));
        }

        // Compute seasonXpMap directly in memory from already-fetched seasonXpEntryRows
        const seasonXpMap = new Map<string, number>();
        for (const entry of seasonXpEntryRows) {
            seasonXpMap.set(entry.userId, (seasonXpMap.get(entry.userId) ?? 0) + Number(entry.amount ?? 0));
        }

        const judgesByBattleId = new Map<number, typeof judgeRows>();
        for (const j of judgeRows) {
            const sanitized = { ...j, image: sanitizeOmsImageUrl(j.userId, j.image) };
            const list = judgesByBattleId.get(j.battleId) ?? [];
            list.push(sanitized);
            judgesByBattleId.set(j.battleId, list);
        }

        const scoresByBattleId = new Map<number, typeof scoreRows>();
        for (const s of scoreRows) {
            const list = scoresByBattleId.get(s.battleId) ?? [];
            list.push(s);
            scoresByBattleId.set(s.battleId, list);
        }

        const voteAggBySessionId = new Map(
            sessionVoteAggRows.map((r) => [
                r.openSessionId,
                { totalPoints: Number(r.totalPoints ?? 0), votesCount: Number(r.votesCount ?? 0) },
            ])
        );
        const myVoteBySessionId = new Map(
            myVoteRows.map((r) => [r.openSessionId, { points: r.points, note: r.note }])
        );
        const participantsByDialogueId = new Map<number, typeof memberRows>();
        for (const p of dialogueParticipantRows) {
            const member = memberById.get(p.memberId);
            if (!member) continue;
            const list = participantsByDialogueId.get(p.dialogueId) ?? [];
            list.push(member);
            participantsByDialogueId.set(p.dialogueId, list);
        }

        const openSessions = openSessionRows.map((s) => {
            const agg = voteAggBySessionId.get(s.id) ?? { totalPoints: 0, votesCount: 0 };
            const myVote = myVoteBySessionId.get(s.id) ?? null;
            const revealTotals = s.status === 'completed' || isAdmin;
            return {
                ...s,
                presenter: memberById.get(s.memberId) ?? null,
                votesCount: agg.votesCount,
                totalPoints: revealTotals ? agg.totalPoints : null,
                myVote,
            };
        });

        const openDialogues = openDialogueRows.map((d) => ({
            ...d,
            participants: participantsByDialogueId.get(d.id) ?? [],
        }));

        const battleVoteAggByBattleId = new Map(
            battleVoteAggRows.map((r) => [
                r.battleId,
                {
                    memberATotalPoints: Number(r.memberATotalPoints ?? 0),
                    memberBTotalPoints: Number(r.memberBTotalPoints ?? 0),
                    votesCount: Number(r.votesCount ?? 0),
                },
            ])
        );
        const myBattleVoteByBattleId = new Map(
            myBattleVoteRows.map((r) => [
                r.battleId,
                {
                    memberAPoints: r.memberAPoints,
                    memberBPoints: r.memberBPoints,
                    note: r.note,
                },
            ])
        );

        const battleById = new Map(battleRows.map((b) => [b.id, b]));
        const openSessionById = new Map(openSessionRows.map((s) => [s.id, s]));
        const openDialogueById = new Map(openDialogueRows.map((d) => [d.id, d]));
        const episodeById = new Map(episodes.map((e) => [e.id, e]));

        const eventBreakdownByUserId = new Map<string, OmsLeaderboardEventItem[]>();
        for (const entry of seasonXpEntryRows) {
            if (entry.reason === 'reward_redemption') continue;
            // Strict zero-leak: mask mid-season judge entries for everyone (including admins) on v2 seasons
            if (
                isV2Season &&
                entry.reason === 'battle_judge' &&
                activeSeason.status !== 'completed'
            ) {
                continue;
            }
            let stage: OmsLeaderboardEventItem['stage'] = 'battle';
            let label = 'Event points';
            let meta: string | null = null;
            if (entry.reason === 'battle_win' || entry.reason === 'battle_finish') {
                stage = 'battle';
                const battle = entry.battleId ? battleById.get(entry.battleId) : undefined;
                const mA = battle ? memberById.get(battle.memberAId) : undefined;
                const mB = battle ? memberById.get(battle.memberBId) : undefined;
                const userMember = memberByUserId.get(entry.userId);
                const opp =
                    mA && userMember && mA.id === userMember.id
                        ? mB?.displayName
                        : mA?.displayName;
                const battleTag = battle ? `Battle #${battle.battleNumber}` : 'Battle';
                label =
                    entry.reason === 'battle_win'
                        ? opp
                            ? `${battleTag} win vs ${opp}`
                            : `${battleTag} win`
                        : opp
                          ? `${battleTag} vs ${opp}`
                          : `${battleTag} participation`;
                meta = battle?.topic ?? null;
            } else if (entry.reason === 'battle_peer') {
                stage = 'battle';
                const battle = entry.battleId ? battleById.get(entry.battleId) : undefined;
                const agg = entry.battleId ? battleVoteAggByBattleId.get(entry.battleId) : undefined;
                label = battle
                    ? `Peer votes — Battle #${battle.battleNumber}`
                    : 'Battle peer votes';
                meta = agg
                    ? `${agg.votesCount} anonymous voter${agg.votesCount === 1 ? '' : 's'}`
                    : battle?.topic ?? null;
            } else if (entry.reason === 'battle_judge') {
                stage = 'judge_bonus';
                label = isV2Season ? 'End-of-season judge bonus' : 'Battle judged';
            } else if (entry.reason === 'open_session') {
                stage = 'open_session';
                const session = entry.openSessionId
                    ? openSessionById.get(entry.openSessionId)
                    : undefined;
                const agg = entry.openSessionId
                    ? voteAggBySessionId.get(entry.openSessionId)
                    : undefined;
                label = session ? `Open Session: ${session.topic}` : 'Open Session';
                meta = agg ? `${agg.votesCount} anonymous voter${agg.votesCount === 1 ? '' : 's'}` : null;
            } else if (entry.reason === 'open_dialogue') {
                stage = 'open_dialogue';
                const dialogue = entry.openDialogueId
                    ? openDialogueById.get(entry.openDialogueId)
                    : undefined;
                label = dialogue?.title ? `Open Dialogue: ${dialogue.title}` : 'Open Dialogue';
            } else if (entry.reason === 'episode') {
                stage = 'episode';
                const ep = entry.episodeId ? episodeById.get(entry.episodeId) : undefined;
                label = ep ? `Episode: ${ep.title}` : 'Finale episode';
            }

            const list = eventBreakdownByUserId.get(entry.userId) ?? [];
            list.push({
                id: `xp-${entry.id}`,
                stage,
                label,
                points: entry.amount,
                createdAt:
                    entry.createdAt instanceof Date
                        ? entry.createdAt.toISOString()
                        : String(entry.createdAt),
                meta,
            });
            eventBreakdownByUserId.set(entry.userId, list);
        }

        const hideJudgeIdentity = shouldHideV2JudgeIdentity(activeSeason.flowVersion);
        const nowForPeerVoting = new Date();
        const enrichedBattles = battleRows.map((b) => {
            const assignedJudges = judgesByBattleId.get(b.id) ?? [];
            const v2JudgeMember =
                assignedJudges.length === 0 && b.judgeMemberId
                    ? memberById.get(b.judgeMemberId)
                    : undefined;
            const fullJudges = v2JudgeMember
                ? [
                      {
                          battleId: b.id,
                          judgeMemberId: v2JudgeMember.id,
                          userId: v2JudgeMember.userId,
                          name: v2JudgeMember.displayName,
                          username: v2JudgeMember.username,
                          image: v2JudgeMember.image,
                      },
                  ]
                : assignedJudges;

            const isAssignedJudge = Boolean(
                currentMember && fullJudges.some((j) => j.judgeMemberId === currentMember.id)
            );

            const judges = hideJudgeIdentity ? [] : fullJudges;
            const rawScores = scoresByBattleId.get(b.id) ?? [];
            const scores = rawScores
                .filter((s) => b.status !== 'scheduled' || s.judgeUserId === currentUser?.id)
                .map(({ judgeUserId: _judgeUserId, ...rest }) =>
                    hideJudgeIdentity
                        ? {
                              ...rest,
                              judgeMemberId: 0,
                              judgeName: 'Anonymous Judge',
                          }
                        : {
                              ...rest,
                              judgeMemberId: rest.judgeMemberId ?? 0,
                              judgeName: rest.judgeName ?? 'Admin Judge',
                          }
                );

            const peerAgg = battleVoteAggByBattleId.get(b.id) ?? {
                memberATotalPoints: 0,
                memberBTotalPoints: 0,
                votesCount: 0,
            };
            const myPeerVote = myBattleVoteByBattleId.get(b.id) ?? null;
            const peerElig = evaluateBattlePeerVotingEligibility({
                flowVersion: activeSeason.flowVersion,
                battleStatus: b.status,
                memberAId: b.memberAId,
                memberBId: b.memberBId,
                voterMemberId: currentMember?.id ?? null,
                hasVoted: Boolean(myPeerVote),
                opensAt: b.peerVotingOpensAt,
                closesAt: b.peerVotingClosesAt,
                finalizedAt: b.peerVotesFinalizedAt,
                now: nowForPeerVoting,
            });
            const revealPeerTotals = Boolean(b.peerVotesFinalizedAt) || isAdmin;

            return {
                ...b,
                judgeMemberId: hideJudgeIdentity ? null : b.judgeMemberId,
                topicApprovedBy: hideJudgeIdentity ? null : b.topicApprovedBy,
                isAssignedJudge,
                judgeAssigned: fullJudges.length > 0,
                memberA: memberById.get(b.memberAId) ?? null,
                memberB: memberById.get(b.memberBId) ?? null,
                topicPicker: memberById.get(b.topicPickerId) ?? null,
                judges,
                scores,
                peerVoting: isV2Season
                    ? {
                          opensAt: b.peerVotingOpensAt,
                          closesAt: b.peerVotingClosesAt,
                          finalizedAt: b.peerVotesFinalizedAt,
                          maxBudget: OMS_V2_BATTLE_PEER_VOTE_BUDGET,
                          votesCount: peerAgg.votesCount,
                          memberATotalPoints: revealPeerTotals ? peerAgg.memberATotalPoints : null,
                          memberBTotalPoints: revealPeerTotals ? peerAgg.memberBTotalPoints : null,
                          myVote: myPeerVote,
                          canVote: peerElig.canVote,
                          isWindowOpen: peerElig.isWindowOpen,
                      }
                    : null,
            };
        });

        const leaderboard = buildOmsLeaderboardRows({
            members: memberRows,
            battles: battleRows,
            scores: scoreRows,
            xpTotalByUserId: xpMap,
            seasonXpByUserId: seasonXpMap,
            eventBreakdownByUserId,
            hideJudgeCounts: hideJudgeIdentity,
        });

        const rawAwards = computeSeasonAwards(leaderboard, episodes);
        const awards = hideJudgeIdentity
            ? { ...rawAwards, bestJudge: null }
            : rawAwards;

        const isSeasonMember = Boolean(currentMember);
        const canViewFullSeason = isAdmin || isSeasonMember;

        const sanitizedLeaderboard = canViewFullSeason
            ? leaderboard
            : leaderboard.map((row) => ({
                  ...row,
                  judgedCount: 0,
                  categoriesCovered: [],
                  eventBreakdown: [],
              }));

        return reply.send({
            seasons: allSeasons,
            activeSeason,
            isSeasonMember,
            members: canViewFullSeason ? memberRows : [],
            battles: canViewFullSeason ? enrichedBattles : [],
            episodes: canViewFullSeason ? episodes : [],
            openSessions: canViewFullSeason ? openSessions : [],
            openDialogues: canViewFullSeason ? openDialogues : [],
            prizesFinalized,
            leaderboard: sanitizedLeaderboard,
            awards: canViewFullSeason
                ? awards
                : {
                      champion: awards.champion,
                      runnerUp: awards.runnerUp,
                      thirdPlace: awards.thirdPlace,
                      bestJudge: null,
                      bestEpisode: null,
                  },
            categories: OMS_CATEGORIES,
            focusCatalogue: canViewFullSeason ? OMS_FOCUS_CATALOGUE : undefined,
            myNiches: canViewFullSeason ? myNiches : [],
            memberNichesByUserId: isAdmin ? memberNichesByUserId : undefined,
            currentUser: currentUser
                ? {
                      ...sanitizeCurrentUser(currentUser),
                      xpBalance: xpMap.get(currentUser.id) ?? 0,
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
                    ...sanitizeCurrentUser(currentUser),
                    xpBalance:
                        currentRow?.totalXp ?? (await getUserXpBalance(currentUser.id)),
                    seasonXp: currentRow?.seasonXp ?? 0,
                    memberId: membership?.id ?? null,
                },
            });
        }
    );

    // ─── Admin: Manage OMS Admins ─────────────────────────────────────────────
    instance.get('/api/oms/admins', { preHandler: requireAdmin }, async (_req, reply) => {
        const [globalAdmins, omsAdminRows] = await Promise.all([
            db
                .select({
                    userId: schema.users.id,
                    name: schema.users.name,
                    email: schema.users.email,
                    username: schema.users.username,
                    image: schema.users.image,
                    createdAt: schema.users.createdAt,
                })
                .from(schema.users)
                .where(eq(schema.users.role, 'admin')),
            db
                .select({
                    userId: schema.omsAdmins.userId,
                    grantedBy: schema.omsAdmins.grantedBy,
                    createdAt: schema.omsAdmins.createdAt,
                    name: schema.users.name,
                    email: schema.users.email,
                    username: schema.users.username,
                    image: schema.users.image,
                })
                .from(schema.omsAdmins)
                .innerJoin(schema.users, eq(schema.omsAdmins.userId, schema.users.id))
                .orderBy(asc(schema.omsAdmins.createdAt)),
        ]);

        const adminMap = new Map<
            string,
            {
                userId: string;
                name: string;
                email: string;
                username: string | null;
                image: string | null;
                isGlobalAdmin: boolean;
                grantedBy: string | null;
                createdAt: Date;
            }
        >();

        for (const g of globalAdmins) {
            adminMap.set(g.userId, {
                ...g,
                image: sanitizeOmsImageUrl(g.userId, g.image),
                isGlobalAdmin: true,
                grantedBy: null,
            });
        }
        for (const o of omsAdminRows) {
            const existing = adminMap.get(o.userId);
            if (existing) {
                existing.grantedBy = o.grantedBy;
            } else {
                adminMap.set(o.userId, {
                    userId: o.userId,
                    name: o.name,
                    email: o.email,
                    username: o.username,
                    image: sanitizeOmsImageUrl(o.userId, o.image),
                    isGlobalAdmin: false,
                    grantedBy: o.grantedBy,
                    createdAt: o.createdAt,
                });
            }
        }

        return reply.send({ admins: Array.from(adminMap.values()) });
    });

    instance.post('/api/oms/admins', { preHandler: requireAdmin }, async (req, reply) => {
        const currentAdmin = getAuthUser(req);
        const body = (req.body || {}) as { userId?: string };
        const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
        if (!userId) {
            return reply.code(400).send({ error: 'userId is required.' });
        }

        const [targetUser] = await db
            .select({
                id: schema.users.id,
                name: schema.users.name,
                email: schema.users.email,
                username: schema.users.username,
                image: schema.users.image,
                role: schema.users.role,
            })
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1);

        if (!targetUser) {
            return reply.code(404).send({ error: 'User not found.' });
        }
        if (targetUser.role === 'admin') {
            return reply.code(409).send({ error: 'User is already a global Evergreeners admin.' });
        }

        const [inserted] = await db
            .insert(schema.omsAdmins)
            .values({ userId, grantedBy: currentAdmin.id })
            .onConflictDoNothing()
            .returning();

        if (!inserted) {
            return reply.code(409).send({ error: 'User is already an OMS admin.' });
        }
        invalidateOmsAccessCache(userId);

        return reply.code(201).send({
            admin: {
                userId: targetUser.id,
                name: targetUser.name,
                email: targetUser.email,
                username: targetUser.username,
                image: targetUser.image,
                isGlobalAdmin: false,
                grantedBy: inserted.grantedBy,
                createdAt: inserted.createdAt,
            },
        });
    });

    instance.delete<{ Params: { userId: string } }>(
        '/api/oms/admins/:userId',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const currentAdmin = getAuthUser(req);
            const targetUserId = (req.params.userId ?? '').trim();
            if (!targetUserId) {
                return reply.code(400).send({ error: 'Invalid userId.' });
            }

            if (targetUserId === currentAdmin.id && currentAdmin.role !== 'admin') {
                return reply.code(400).send({ error: 'You cannot revoke your own OMS admin access.' });
            }

            const [targetUser] = await db
                .select({ role: schema.users.role })
                .from(schema.users)
                .where(eq(schema.users.id, targetUserId))
                .limit(1);

            if (targetUser?.role === 'admin') {
                return reply.code(400).send({
                    error: 'Global Evergreeners admins cannot be revoked from OMS admins here.',
                });
            }

            await db.delete(schema.omsAdmins).where(eq(schema.omsAdmins.userId, targetUserId));
            invalidateOmsAccessCache(targetUserId);
            return reply.send({ ok: true });
        }
    );

    // ─── Admin & Member: OMS Email Invites & Account Linking ──────────────────
    async function resolveDraftSeasonForInvite(
        rawSeasonId: number | null | undefined
    ): Promise<
        | { ok: true; seasonId: number | null; seasonName: string | null; isClosedTest: boolean }
        | { ok: false; statusCode: 400 | 404 | 409; error: string }
    > {
        const openDraftSeasons = await db
            .select({
                id: schema.omsSeasons.id,
                name: schema.omsSeasons.name,
                isClosedTest: schema.omsSeasons.isClosedTest,
                lockedAt: schema.omsSeasons.lockedAt,
                status: schema.omsSeasons.status,
            })
            .from(schema.omsSeasons)
            .where(
                and(
                    eq(schema.omsSeasons.status, 'draft'),
                    isNull(schema.omsSeasons.lockedAt)
                )
            )
            .orderBy(desc(schema.omsSeasons.number), desc(schema.omsSeasons.id));

        if (rawSeasonId === undefined || rawSeasonId === null) {
            const singleDraft = openDraftSeasons[0];
            if (!singleDraft) {
                return { ok: true, seasonId: null, seasonName: null, isClosedTest: false };
            }
            return {
                ok: true,
                seasonId: singleDraft.id,
                seasonName: singleDraft.name,
                isClosedTest: Boolean(singleDraft.isClosedTest),
            };
        }
        const parsedSeasonId = Number(rawSeasonId);
        if (!Number.isInteger(parsedSeasonId) || parsedSeasonId <= 0) {
            return { ok: false, statusCode: 400, error: 'Invalid seasonId.' };
        }
        const [season] = await db
            .select({
                id: schema.omsSeasons.id,
                name: schema.omsSeasons.name,
                isClosedTest: schema.omsSeasons.isClosedTest,
                lockedAt: schema.omsSeasons.lockedAt,
                status: schema.omsSeasons.status,
            })
            .from(schema.omsSeasons)
            .where(eq(schema.omsSeasons.id, parsedSeasonId))
            .limit(1);
        if (!season) {
            return { ok: false, statusCode: 404, error: 'Season not found.' };
        }
        if (season.lockedAt !== null || season.status !== 'draft') {
            return {
                ok: false,
                statusCode: 400,
                error: 'Cannot invite directly into a locked season.',
            };
        }
        const primaryDraft = openDraftSeasons[0];
        if (primaryDraft && primaryDraft.id !== season.id) {
            return {
                ok: false,
                statusCode: 409,
                error: `Only one season can be active at a time. Please invite to "${primaryDraft.name}" or delete the extra draft season.`,
            };
        }
        return {
            ok: true,
            seasonId: season.id,
            seasonName: season.name,
            isClosedTest: Boolean(season.isClosedTest),
        };
    }

    instance.get('/api/oms/invites', { preHandler: requireAdmin }, async (_req, reply) => {
        await ensureOmsMockDataPurged();
        const rows = await db
            .select({
                id: schema.omsInvites.id,
                userId: schema.omsInvites.userId,
                email: schema.omsInvites.email,
                seasonId: schema.omsInvites.seasonId,
                status: schema.omsInvites.status,
                expiresAt: schema.omsInvites.expiresAt,
                acceptedAt: schema.omsInvites.acceptedAt,
                createdAt: schema.omsInvites.createdAt,
                userName: schema.users.name,
                userUsername: schema.users.username,
                seasonName: schema.omsSeasons.name,
            })
            .from(schema.omsInvites)
            .innerJoin(schema.users, eq(schema.omsInvites.userId, schema.users.id))
            .leftJoin(schema.omsSeasons, eq(schema.omsInvites.seasonId, schema.omsSeasons.id))
            .orderBy(desc(schema.omsInvites.createdAt));

        return reply.send({ invites: rows });
    });

    instance.post('/api/oms/invites', { preHandler: requireAdmin }, async (req, reply) => {
        const admin = getAuthUser(req);
        const body = (req.body || {}) as { userId?: string; seasonId?: number | null };
        const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
        if (!userId) {
            return reply.code(400).send({ error: 'userId is required.' });
        }

        const [targetUser] = await db
            .select({
                id: schema.users.id,
                name: schema.users.name,
                email: schema.users.email,
                username: schema.users.username,
            })
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1);

        if (!targetUser || !targetUser.email || isOmsMockUser(targetUser)) {
            return reply.code(404).send({ error: 'Evergreeners user or email not found.' });
        }

        const seasonResolution = await resolveDraftSeasonForInvite(body.seasonId);
        if (!seasonResolution.ok) {
            return reply.code(seasonResolution.statusCode).send({ error: seasonResolution.error });
        }
        const { seasonId, seasonName, isClosedTest: inviteSeasonIsClosedTest } =
            seasonResolution;

        const existingInvites = await db
            .select({
                userId: schema.omsInvites.userId,
                status: schema.omsInvites.status,
                expiresAt: schema.omsInvites.expiresAt,
            })
            .from(schema.omsInvites)
            .where(
                and(
                    eq(schema.omsInvites.userId, targetUser.id),
                    inArray(schema.omsInvites.status, ['accepted', 'pending'])
                )
            );

        const activeStatus = classifyUserInviteStatus(existingInvites).get(targetUser.id) ?? 'none';
        if (activeStatus === 'accepted') {
            return reply
                .code(409)
                .send({ error: `${targetUser.name} has already accepted an OMS invite.` });
        }
        if (activeStatus === 'pending') {
            return reply
                .code(409)
                .send({ error: `${targetUser.name} has already been invited to OMS.` });
        }

        const rawToken = randomBytes(24).toString('hex');
        const tokenHash = hashInviteToken(rawToken);
        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

        const invite = await db.transaction(async (tx) => {
            await tx
                .update(schema.omsInvites)
                .set({ status: 'revoked' })
                .where(
                    and(
                        eq(schema.omsInvites.userId, targetUser.id),
                        eq(schema.omsInvites.status, 'pending')
                    )
                );

            const [created] = await tx
                .insert(schema.omsInvites)
                .values({
                    userId: targetUser.id,
                    email: targetUser.email,
                    seasonId,
                    tokenHash,
                    invitedBy: admin.id,
                    status: 'pending',
                    expiresAt,
                })
                .returning();

            return created;
        });

        const base = getOmsAppBaseUrl();
        const invitePath = base.includes('oms.') || base.endsWith('/oms') ? '/invite' : '/oms/invite';
        const inviteUrl = `${base}${invitePath}?token=${rawToken}`;
        let emailSent = !inviteSeasonIsClosedTest;
        if (!inviteSeasonIsClosedTest) {
            try {
                await sendOmsInviteEmail({
                    to: targetUser.email,
                    name: targetUser.name,
                    invitedByName: admin.name || admin.username || 'An OMS admin',
                    seasonName,
                    inviteUrl,
                });
            } catch (err) {
                emailSent = false;
                console.error('Failed to send OMS invite email:', err);
            }
        }

        broadcastOmsUpdate('invites');

        return reply.code(201).send({
            invite: {
                id: invite.id,
                userId: invite.userId,
                email: invite.email,
                seasonId: invite.seasonId,
                status: invite.status,
                expiresAt: invite.expiresAt,
                acceptedAt: invite.acceptedAt,
                createdAt: invite.createdAt,
                userName: targetUser.name,
                userUsername: targetUser.username,
                seasonName,
            },
            emailSent,
            emailSuppressed: inviteSeasonIsClosedTest,
            inviteUrl,
        });
    });

    instance.post('/api/oms/invites/bulk', { preHandler: requireAdmin }, async (req, reply) => {
        const admin = getAuthUser(req);
        const body = (req.body || {}) as { userIds?: unknown; seasonId?: number | null };
        const parsedIds = parseBulkInviteUserIds(body.userIds);
        if (!parsedIds.ok) {
            return reply.code(400).send({ error: parsedIds.error });
        }

        const seasonResolution = await resolveDraftSeasonForInvite(body.seasonId);
        if (!seasonResolution.ok) {
            return reply.code(seasonResolution.statusCode).send({ error: seasonResolution.error });
        }
        const { seasonId, seasonName, isClosedTest: inviteSeasonIsClosedTest } =
            seasonResolution;

        const [targetUsers, existingInvites] = await Promise.all([
            db
                .select({
                    id: schema.users.id,
                    name: schema.users.name,
                    email: schema.users.email,
                    username: schema.users.username,
                })
                .from(schema.users)
                .where(inArray(schema.users.id, parsedIds.userIds)),
            db
                .select({
                    userId: schema.omsInvites.userId,
                    status: schema.omsInvites.status,
                    expiresAt: schema.omsInvites.expiresAt,
                })
                .from(schema.omsInvites)
                .where(
                    and(
                        inArray(schema.omsInvites.userId, parsedIds.userIds),
                        inArray(schema.omsInvites.status, ['accepted', 'pending'])
                    )
                ),
        ]);

        const userById = new Map(targetUsers.map((u) => [u.id, u]));
        const statusByUser = classifyUserInviteStatus(existingInvites);

        const skipped: Array<{
            userId: string;
            userName?: string;
            reason: 'not_found' | 'no_email' | 'mock_user' | 'already_invited' | 'already_accepted';
        }> = [];
        const eligibleUsers: Array<{
            id: string;
            name: string;
            email: string;
            username: string | null;
        }> = [];

        for (const uid of parsedIds.userIds) {
            const user = userById.get(uid);
            if (!user) {
                skipped.push({ userId: uid, reason: 'not_found' });
                continue;
            }
            if (isOmsMockUser(user)) {
                skipped.push({ userId: uid, userName: user.name, reason: 'mock_user' });
                continue;
            }
            if (!user.email) {
                skipped.push({ userId: uid, userName: user.name, reason: 'no_email' });
                continue;
            }
            const activeStatus = statusByUser.get(uid) ?? 'none';
            if (activeStatus === 'accepted') {
                skipped.push({ userId: uid, userName: user.name, reason: 'already_accepted' });
                continue;
            }
            if (activeStatus === 'pending') {
                skipped.push({ userId: uid, userName: user.name, reason: 'already_invited' });
                continue;
            }
            eligibleUsers.push({
                id: user.id,
                name: user.name,
                email: user.email,
                username: user.username,
            });
        }

        if (eligibleUsers.length === 0) {
            return reply.code(200).send({ ok: true, sent: [], skipped });
        }

        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
        const prepared = eligibleUsers.map((user) => {
            const rawToken = randomBytes(24).toString('hex');
            return {
                user,
                rawToken,
                tokenHash: hashInviteToken(rawToken),
            };
        });

        const createdInvites = await db.transaction(async (tx) => {
            await tx
                .update(schema.omsInvites)
                .set({ status: 'revoked' })
                .where(
                    and(
                        inArray(
                            schema.omsInvites.userId,
                            prepared.map((p) => p.user.id)
                        ),
                        eq(schema.omsInvites.status, 'pending')
                    )
                );

            return tx
                .insert(schema.omsInvites)
                .values(
                    prepared.map((p) => ({
                        userId: p.user.id,
                        email: p.user.email,
                        seasonId,
                        tokenHash: p.tokenHash,
                        invitedBy: admin.id,
                        status: 'pending' as const,
                        expiresAt,
                    }))
                )
                .returning();
        });

        const inviteByUserId = new Map(createdInvites.map((inv) => [inv.userId, inv]));
        const base = getOmsAppBaseUrl();
        const invitePath = base.includes('oms.') || base.endsWith('/oms') ? '/invite' : '/oms/invite';
        const invitedByName = admin.name || admin.username || 'An OMS admin';

        const sent: Array<{
            userId: string;
            userName: string;
            email: string;
            inviteId: number;
            emailSent: boolean;
            emailSuppressed: boolean;
        }> = [];

        const CONCURRENCY = 5;
        for (let i = 0; i < prepared.length; i += CONCURRENCY) {
            const chunk = prepared.slice(i, i + CONCURRENCY);
            const results = await Promise.all(
                chunk.map(async (item) => {
                    const created = inviteByUserId.get(item.user.id);
                    const inviteUrl = `${base}${invitePath}?token=${item.rawToken}`;
                    let emailSent = !inviteSeasonIsClosedTest;
                    if (!inviteSeasonIsClosedTest) {
                        try {
                            await sendOmsInviteEmail({
                                to: item.user.email,
                                name: item.user.name,
                                invitedByName,
                                seasonName,
                                inviteUrl,
                            });
                        } catch (err) {
                            emailSent = false;
                            console.error(
                                `Failed to send OMS invite email to ${item.user.email}:`,
                                err
                            );
                        }
                    }
                    return {
                        userId: item.user.id,
                        userName: item.user.name,
                        email: item.user.email,
                        inviteId: created?.id ?? 0,
                        emailSent,
                        emailSuppressed: inviteSeasonIsClosedTest,
                    };
                })
            );
            sent.push(...results);
        }

        broadcastOmsUpdate('invites');

        return reply.code(201).send({ ok: true, sent, skipped });
    });

    instance.delete<{ Params: { id: string } }>(
        '/api/oms/invites/:id',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const inviteId = parsePositiveIntId(req.params.id);
            if (!inviteId) {
                return reply.code(400).send({ error: 'Invalid invite id.' });
            }
            const [updated] = await db
                .update(schema.omsInvites)
                .set({ status: 'revoked' })
                .where(
                    and(
                        eq(schema.omsInvites.id, inviteId),
                        eq(schema.omsInvites.status, 'pending')
                    )
                )
                .returning();

            if (!updated) {
                return reply.code(404).send({ error: 'Pending invite not found.' });
            }
            return reply.send({ ok: true });
        }
    );

    instance.get('/api/oms/me', { preHandler: requireAuth }, async (req, reply) => {
        const user = getAuthUser(req);
        const now = new Date();
        const [memberRow, acceptedInviteRow, xpBalance, pendingInvites, myNiches] = await Promise.all([
            db
                .select({ id: schema.omsMembers.id })
                .from(schema.omsMembers)
                .where(eq(schema.omsMembers.userId, user.id))
                .limit(1)
                .then((r) => r[0] ?? null),
            db
                .select({ id: schema.omsInvites.id })
                .from(schema.omsInvites)
                .where(
                    and(
                        eq(schema.omsInvites.userId, user.id),
                        eq(schema.omsInvites.status, 'accepted')
                    )
                )
                .limit(1)
                .then((r) => r[0] ?? null),
            getUserXpBalance(user.id),
            db
                .select({
                    id: schema.omsInvites.id,
                    seasonId: schema.omsInvites.seasonId,
                    expiresAt: schema.omsInvites.expiresAt,
                    createdAt: schema.omsInvites.createdAt,
                    seasonName: schema.omsSeasons.name,
                })
                .from(schema.omsInvites)
                .leftJoin(schema.omsSeasons, eq(schema.omsInvites.seasonId, schema.omsSeasons.id))
                .where(
                    and(
                        eq(schema.omsInvites.userId, user.id),
                        eq(schema.omsInvites.status, 'pending'),
                        gt(schema.omsInvites.expiresAt, now)
                    )
                )
                .orderBy(desc(schema.omsInvites.createdAt))
                .limit(5),
            loadUserLatestSavedNiches(user.id).catch(() => []),
        ]);

        const isAdmin = Boolean(user.isOmsAdmin);
        const isMember = Boolean(memberRow);
        const hasAcceptedInvite = Boolean(acceptedInviteRow);
        const hasAccess = isAdmin || isMember || hasAcceptedInvite;

        return reply.send({
            hasAccess,
            isAdmin,
            isMember,
            hasAcceptedInvite,
            xpBalance,
            pendingInvites,
            myNiches,
        });
    });

    instance.get('/api/oms/invites/mine', { preHandler: requireAuth }, async (req, reply) => {
        const user = getAuthUser(req);
        const now = new Date();
        const rows = await db
            .select({
                id: schema.omsInvites.id,
                seasonId: schema.omsInvites.seasonId,
                expiresAt: schema.omsInvites.expiresAt,
                createdAt: schema.omsInvites.createdAt,
                seasonName: schema.omsSeasons.name,
            })
            .from(schema.omsInvites)
            .leftJoin(schema.omsSeasons, eq(schema.omsInvites.seasonId, schema.omsSeasons.id))
            .where(
                and(
                    eq(schema.omsInvites.userId, user.id),
                    eq(schema.omsInvites.status, 'pending'),
                    gt(schema.omsInvites.expiresAt, now)
                )
            )
            .orderBy(desc(schema.omsInvites.createdAt))
            .limit(5);

        return reply.send({ invites: rows });
    });

    instance.post('/api/oms/invites/accept', { preHandler: requireAuth }, async (req, reply) => {
        const user = getAuthUser(req);
        const body = (req.body || {}) as { token?: string; inviteId?: number };
        const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
        const inviteId = body.inviteId !== undefined ? Number(body.inviteId) : null;

        if (!rawToken && (!inviteId || !Number.isInteger(inviteId) || inviteId <= 0)) {
            return reply.code(400).send({ error: 'Invite token or inviteId is required.' });
        }

        const tokenHash = rawToken ? hashInviteToken(rawToken) : null;

        const result = await db.transaction(async (tx) => {
            const [invite] = await tx
                .select()
                .from(schema.omsInvites)
                .where(
                    tokenHash
                        ? eq(schema.omsInvites.tokenHash, tokenHash)
                        : and(
                              eq(schema.omsInvites.id, inviteId!),
                              eq(schema.omsInvites.userId, user.id)
                          )
                )
                .for('update');

            if (!invite) {
                return { error: 'Invite not found.', statusCode: 404 as const };
            }
            if (invite.userId !== user.id) {
                return {
                    error: 'This invite belongs to a different Evergreeners account.',
                    statusCode: 403 as const,
                };
            }
            if (invite.status === 'accepted') {
                let existingSeasonName: string | null = null;
                if (invite.seasonId) {
                    const [existingSeason] = await tx
                        .select({ name: schema.omsSeasons.name })
                        .from(schema.omsSeasons)
                        .where(eq(schema.omsSeasons.id, invite.seasonId))
                        .limit(1);
                    existingSeasonName = existingSeason?.name ?? null;
                }
                return {
                    ok: true,
                    seasonId: invite.seasonId,
                    seasonName: existingSeasonName,
                    addedToSeason: false,
                    addedSeasonName: existingSeasonName,
                    addedSeasonIsClosedTest: false,
                };
            }
            if (invite.status !== 'pending') {
                return { error: 'This invite is no longer active.', statusCode: 400 as const };
            }
            if (invite.expiresAt <= new Date()) {
                return { error: 'This invite has expired.', statusCode: 400 as const };
            }

            await tx
                .update(schema.omsInvites)
                .set({ status: 'accepted', acceptedAt: new Date() })
                .where(eq(schema.omsInvites.id, invite.id));

            let addedToSeason = false;
            let addedSeasonName: string | null = null;
            let addedSeasonIsClosedTest = false;
            if (invite.seasonId) {
                const [season] = await tx
                    .select({
                        id: schema.omsSeasons.id,
                        name: schema.omsSeasons.name,
                        isClosedTest: schema.omsSeasons.isClosedTest,
                        lockedAt: schema.omsSeasons.lockedAt,
                        status: schema.omsSeasons.status,
                    })
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, invite.seasonId))
                    .for('update');

                if (season) {
                    addedSeasonName = season.name;
                    addedSeasonIsClosedTest = Boolean(season.isClosedTest);
                    if (season.lockedAt === null && season.status === 'draft') {
                        const [insertedMember] = await tx
                            .insert(schema.omsMembers)
                            .values({
                                seasonId: season.id,
                                userId: user.id,
                                displayName: (user.name || user.username || 'Member').trim().slice(0, 80),
                                addedBy: invite.invitedBy,
                            })
                            .onConflictDoNothing()
                            .returning();
                        addedToSeason = Boolean(insertedMember);
                    }
                }
            }

            return {
                ok: true,
                seasonId: invite.seasonId,
                seasonName: addedSeasonName,
                addedToSeason,
                addedSeasonName,
                addedSeasonIsClosedTest,
            };
        });

        if ('error' in result) {
            return reply.code(result.statusCode ?? 400).send({ error: result.error });
        }

        invalidateOmsAccessCache(user.id);

        if (result.addedToSeason && result.seasonId) {
            await carryForwardUserNichesToSeason(result.seasonId, user.id).catch(() => []);
        }

        if (result.addedToSeason && result.addedSeasonName) {
            await omsNotifier.notifyMemberAdded({
                userId: user.id,
                seasonName: result.addedSeasonName,
                skipEmail: result.addedSeasonIsClosedTest,
            });
        }

        return reply.send({
            ok: true,
            seasonId: result.seasonId,
            seasonName: result.seasonName,
            addedToSeason: result.addedToSeason,
        });
    });

    // ─── Admin: Search Users & Manage Seasons / Roster ────────────────────────
    instance.get('/api/oms/users/search', { preHandler: requireAdmin }, async (req, reply) => {
        await ensureOmsMockDataPurged();
        const authUser = getAuthUser(req);
        const query = (req.query || {}) as { q?: string; limit?: string; offset?: string };
        const rawQ = String(query.q ?? '').trim();
        const parsedLimit = query.limit !== undefined ? Number(query.limit) : NaN;
        const limit = Number.isFinite(parsedLimit) ? Math.min(1000, Math.max(1, Math.floor(parsedLimit))) : null;
        const offset = Math.max(0, Number(query.offset) || 0);
        const q = rawQ ? escapeLikePattern(rawQ) : '';
        const excludeMockCondition = and(
            not(like(schema.users.id, `${OMS_MOCK_USER_ID_PREFIX}%`)),
            not(ilike(schema.users.email, `%${OMS_MOCK_EMAIL_SUFFIX}`))
        );
        const searchCondition = q
            ? or(
                  ilike(schema.users.name, `%${q}%`),
                  ilike(schema.users.email, `%${q}%`),
                  ilike(schema.users.username, `%${q}%`),
                  ilike(schema.users.anonymousName, `%${q}%`)
              )
            : undefined;
        const whereCondition = searchCondition
            ? and(excludeMockCondition, searchCondition)
            : excludeMockCondition;

        const isGlobalAdmin = authUser.role === 'admin';
        const baseQuery = db
            .select({
                id: schema.users.id,
                name: schema.users.name,
                ...(isGlobalAdmin ? { email: schema.users.email, role: schema.users.role } : {}),
                username: schema.users.username,
                image: schema.users.image,
            })
            .from(schema.users)
            .where(whereCondition)
            .orderBy(
                sql`LOWER(COALESCE(NULLIF(${schema.users.name}, ''), ${schema.users.username}, ${schema.users.email})) ASC`,
                asc(schema.users.id)
            );

        const rows = limit !== null
            ? await baseQuery.limit(limit).offset(offset)
            : await (offset > 0 ? baseQuery.offset(offset) : baseQuery);

        const [countRow] = await db
            .select({ count: sql<number>`COUNT(*)::int` })
            .from(schema.users)
            .where(whereCondition);

        const sanitizedUsers = rows.map((u) => ({
            ...u,
            image: sanitizeOmsImageUrl(u.id, u.image),
        }));
        return reply.send({ users: sanitizedUsers, total: Number(countRow?.count ?? rows.length), limit: limit ?? rows.length, offset });
    });

    instance.post('/api/oms/admin/purge-mock-data', { preHandler: requireAdmin }, async (req, reply) => {
        const body = (req.body || {}) as { resetAllSeasons?: boolean };
        const result = body.resetAllSeasons
            ? await resetAllOmsSeasonData(db)
            : await purgeOmsMockData(db);
        invalidateOmsAccessCache();
        return reply.send({ ok: true, ...result });
    });

    instance.post('/api/oms/seasons', { preHandler: requireAdmin }, async (req, reply) => {
        const body = (req.body || {}) as {
            number?: number;
            name?: string;
            flowVersion?: number;
            isClosedTest?: boolean;
            startsAt?: string | null;
            stage1EndsAt?: string | null;
            stage2EndsAt?: string | null;
            endsAt?: string | null;
        };
        const num = Number(body.number ?? 1);
        const name = (body.name ?? `Season ${num}`).trim();
        const flowVersion = body.flowVersion === undefined ? 2 : Number(body.flowVersion);
        const isClosedTest = Boolean(body.isClosedTest);

        if (!Number.isInteger(num) || num < 1) {
            return reply.code(400).send({ error: 'Invalid season number.' });
        }
        if (!name || name.length > 80) {
            return reply.code(400).send({ error: 'Season name must be 1–80 characters.' });
        }
        if (flowVersion !== 1 && flowVersion !== 2) {
            return reply.code(400).send({ error: 'flowVersion must be 1 or 2.' });
        }

        const startsAt = parseOptionalDate(body.startsAt);
        const stage1EndsAt = parseOptionalDate(body.stage1EndsAt);
        const stage2EndsAt = parseOptionalDate(body.stage2EndsAt);
        const endsAt = parseOptionalDate(body.endsAt);
        if (
            startsAt === 'invalid' ||
            stage1EndsAt === 'invalid' ||
            stage2EndsAt === 'invalid' ||
            endsAt === 'invalid'
        ) {
            return reply.code(400).send({ error: 'One or more season dates are invalid.' });
        }

        const [existingOpenSeason] = await db
            .select({
                id: schema.omsSeasons.id,
                name: schema.omsSeasons.name,
                status: schema.omsSeasons.status,
            })
            .from(schema.omsSeasons)
            .where(not(eq(schema.omsSeasons.status, 'completed')))
            .orderBy(asc(schema.omsSeasons.id))
            .limit(1);

        if (existingOpenSeason) {
            return reply.code(409).send({
                error: `Only one season can be active at a time. "${existingOpenSeason.name}" (${existingOpenSeason.status}) is still open — complete or delete it before creating a new season.`,
            });
        }

        const [created] = await db
            .insert(schema.omsSeasons)
            .values({
                number: num,
                name,
                status: 'draft',
                flowVersion,
                isClosedTest,
                startsAt,
                stage1EndsAt,
                stage2EndsAt,
                endsAt,
            })
            .returning();

        broadcastOmsUpdate('season');
        return reply.code(201).send({ season: created });
    });

    instance.patch<{ Params: { id: string } }>(
        '/api/oms/seasons/:id',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }
            const [season] = await db
                .select()
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);
            if (!season) return reply.code(404).send({ error: 'Season not found.' });
            if (season.lockedAt !== null || season.status !== 'draft') {
                return reply.code(400).send({ error: 'Cannot edit a locked season.' });
            }

            const body = (req.body || {}) as {
                name?: string;
                flowVersion?: number;
                isClosedTest?: boolean;
                startsAt?: string | null;
                stage1EndsAt?: string | null;
                stage2EndsAt?: string | null;
                endsAt?: string | null;
            };
            const updates: Partial<typeof schema.omsSeasons.$inferInsert> = {};

            if (body.name !== undefined) {
                const name = body.name.trim();
                if (!name || name.length > 80) {
                    return reply.code(400).send({ error: 'Season name must be 1–80 characters.' });
                }
                updates.name = name;
            }
            if (body.flowVersion !== undefined) {
                const fv = Number(body.flowVersion);
                if (fv !== 1 && fv !== 2) {
                    return reply.code(400).send({ error: 'flowVersion must be 1 or 2.' });
                }
                updates.flowVersion = fv;
            }
            if (typeof body.isClosedTest === 'boolean') {
                updates.isClosedTest = body.isClosedTest;
            }
            for (const [key, value] of [
                ['startsAt', body.startsAt],
                ['stage1EndsAt', body.stage1EndsAt],
                ['stage2EndsAt', body.stage2EndsAt],
                ['endsAt', body.endsAt],
            ] as const) {
                if (value !== undefined) {
                    const parsed = parseOptionalDate(value);
                    if (parsed === 'invalid') {
                        return reply.code(400).send({ error: `Invalid date for ${key}.` });
                    }
                    updates[key] = parsed;
                }
            }

            if (Object.keys(updates).length === 0) {
                return reply.code(400).send({ error: 'No fields to update.' });
            }

            const [updated] = await db
                .update(schema.omsSeasons)
                .set(updates)
                .where(eq(schema.omsSeasons.id, seasonId))
                .returning();

            broadcastOmsUpdate('season');
            return reply.send({ season: updated });
        }
    );

    // ─── OMS v2: Member Focus & Sub-Niche Priorities ──────────────────────────
    instance.get<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/my-niches',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const user = getAuthUser(req);
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }
            const [season] = await db
                .select({
                    id: schema.omsSeasons.id,
                    flowVersion: schema.omsSeasons.flowVersion,
                    lockedAt: schema.omsSeasons.lockedAt,
                    status: schema.omsSeasons.status,
                })
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);
            if (!season) return reply.code(404).send({ error: 'Season not found.' });

            let rows = await db
                .select({
                    focusId: schema.omsMemberNiches.focusId,
                    subNicheId: schema.omsMemberNiches.subNicheId,
                    priority: schema.omsMemberNiches.priority,
                })
                .from(schema.omsMemberNiches)
                .where(
                    and(
                        eq(schema.omsMemberNiches.seasonId, seasonId),
                        eq(schema.omsMemberNiches.userId, user.id)
                    )
                )
                .orderBy(asc(schema.omsMemberNiches.priority));

            if (rows.length === 0 && season.lockedAt === null && season.status === 'draft') {
                rows = await carryForwardUserNichesToSeason(seasonId, user.id).catch(() => []);
            }

            return reply.send({
                seasonId,
                flowVersion: season.flowVersion,
                locked: season.lockedAt !== null || season.status !== 'draft',
                choices: rows,
                focusCatalogue: OMS_FOCUS_CATALOGUE,
            });
        }
    );

    instance.put<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/my-niches',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const user = getAuthUser(req);
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }
            const body = (req.body || {}) as { choices?: unknown };
            const parsed = parseMemberNicheChoices(body.choices);
            if (!parsed.ok) {
                return reply.code(400).send({ error: parsed.error });
            }

            const result = await db.transaction(async (tx) => {
                const [season] = await tx
                    .select({
                        id: schema.omsSeasons.id,
                        lockedAt: schema.omsSeasons.lockedAt,
                        status: schema.omsSeasons.status,
                    })
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');
                if (!season) return { error: 'Season not found.', statusCode: 404 as const };
                if (season.lockedAt !== null || season.status !== 'draft') {
                    return {
                        error: 'Season is locked. Focus/Sub-Niche priorities can no longer be changed.',
                        statusCode: 400 as const,
                    };
                }

                await tx
                    .delete(schema.omsMemberNiches)
                    .where(
                        and(
                            eq(schema.omsMemberNiches.seasonId, seasonId),
                            eq(schema.omsMemberNiches.userId, user.id)
                        )
                    );

                await tx.insert(schema.omsMemberNiches).values(
                    parsed.choices.map((c) => ({
                        seasonId,
                        userId: user.id,
                        focusId: c.focusId,
                        subNicheId: c.subNicheId,
                        priority: c.priority,
                    }))
                );

                return { ok: true as const, choices: parsed.choices };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }

            broadcastOmsUpdate('niches');
            return reply.send(result);
        }
    );

    // ─── OMS v2 Admin: Draw Preview ───────────────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/draw-preview',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }
            const body = (req.body || {}) as { allowManualOverrides?: boolean };
            const [season] = await db
                .select()
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);
            if (!season) return reply.code(404).send({ error: 'Season not found.' });
            if (season.flowVersion !== 2) {
                return reply
                    .code(400)
                    .send({ error: 'Draw preview is only available for OMS v2 seasons.' });
            }

            const [memberRows, nicheRows] = await Promise.all([
                db
                    .select({
                        memberId: schema.omsMembers.id,
                        userId: schema.omsMembers.userId,
                        displayName: schema.omsMembers.displayName,
                    })
                    .from(schema.omsMembers)
                    .where(eq(schema.omsMembers.seasonId, seasonId))
                    .orderBy(asc(schema.omsMembers.id)),
                db
                    .select({
                        userId: schema.omsMemberNiches.userId,
                        focusId: schema.omsMemberNiches.focusId,
                        subNicheId: schema.omsMemberNiches.subNicheId,
                        priority: schema.omsMemberNiches.priority,
                    })
                    .from(schema.omsMemberNiches)
                    .where(eq(schema.omsMemberNiches.seasonId, seasonId))
                    .orderBy(asc(schema.omsMemberNiches.priority)),
            ]);

            const nichesByUser = new Map<string, OmsNicheChoice[]>();
            for (const row of nicheRows) {
                const list = nichesByUser.get(row.userId) ?? [];
                list.push({
                    focusId: row.focusId as OmsFocusId,
                    subNicheId: row.subNicheId as OmsSubNicheId,
                    priority: row.priority as OmsNichePriority,
                });
                nichesByUser.set(row.userId, list);
            }

            const drawInput = memberRows.map((m) => ({
                memberId: m.memberId,
                userId: m.userId,
                displayName: m.displayName,
                niches: nichesByUser.get(m.userId) ?? [],
            }));

            const result = generateV2SeasonDraw(drawInput, {
                stage1Start: season.startsAt,
                stage1End: season.stage1EndsAt ?? season.endsAt,
                allowManualOverrides: Boolean(body.allowManualOverrides),
            });

            const memberNameById = new Map(memberRows.map((m) => [m.memberId, m.displayName]));
            const maskedPreview = maskV2DrawPreviewForZeroLeak({
                battles: result.battles.map((b) => ({
                    ...b,
                    challengerName: memberNameById.get(b.challengerMemberId) ?? `#${b.challengerMemberId}`,
                    hostName: memberNameById.get(b.hostMemberId) ?? `#${b.hostMemberId}`,
                    judgeName: null,
                })),
                memberSummaries: result.memberSummaries,
            });
            return reply.send({
                ok: true,
                stats: result.stats,
                warnings: result.warnings,
                memberSummaries: maskedPreview.memberSummaries,
                battles: maskedPreview.battles,
            });
        }
    );

    const rosterRepo = {
        notifier: omsNotifier,
        findSeason: async (seasonId: number) => {
            const [season] = await db
                .select({
                    id: schema.omsSeasons.id,
                    name: schema.omsSeasons.name,
                    isClosedTest: schema.omsSeasons.isClosedTest,
                    lockedAt: schema.omsSeasons.lockedAt,
                    status: schema.omsSeasons.status,
                })
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);
            return season ?? null;
        },
        findUser: async (userId: string) => {
            const [user] = await db
                .select({ id: schema.users.id, name: schema.users.name })
                .from(schema.users)
                .where(eq(schema.users.id, userId))
                .limit(1);
            return user ?? null;
        },
        insertMember: async (input: {
            seasonId: number;
            userId: string;
            displayName: string;
            addedBy: string;
        }) => {
            return db.transaction(async (tx) => {
                const [lockedSeason] = await tx
                    .select({
                        id: schema.omsSeasons.id,
                        lockedAt: schema.omsSeasons.lockedAt,
                        status: schema.omsSeasons.status,
                    })
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, input.seasonId))
                    .for('update');
                if (!lockedSeason || lockedSeason.lockedAt !== null || lockedSeason.status !== 'draft') {
                    return null;
                }
                const [member] = await tx
                    .insert(schema.omsMembers)
                    .values(input)
                    .onConflictDoNothing()
                    .returning();
                return member ?? null;
            }).then(async (member) => {
                if (member) {
                    invalidateOmsAccessCache(input.userId);
                    await carryForwardUserNichesToSeason(input.seasonId, input.userId).catch(
                        () => []
                    );
                }
                return member;
            });
        },
        deleteMember: async (seasonId: number, userId: string) => {
            await db.transaction(async (tx) => {
                const [lockedSeason] = await tx
                    .select({
                        id: schema.omsSeasons.id,
                        lockedAt: schema.omsSeasons.lockedAt,
                        status: schema.omsSeasons.status,
                    })
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');
                if (!lockedSeason || lockedSeason.lockedAt !== null || lockedSeason.status !== 'draft') {
                    return;
                }
                await tx
                    .delete(schema.omsMembers)
                    .where(
                        and(
                            eq(schema.omsMembers.seasonId, seasonId),
                            eq(schema.omsMembers.userId, userId)
                        )
                    );
            });
            invalidateOmsAccessCache(userId);
        },
    };

    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/members',
        { preHandler: requireAdmin },
        createAddSeasonMemberHandler(rosterRepo)
    );

    instance.delete<{ Params: { id: string; userId: string } }>(
        '/api/oms/seasons/:id/members/:userId',
        { preHandler: requireAdmin },
        createRemoveSeasonMemberHandler(rosterRepo)
    );

    // ─── Admin: Lock Season & Run Random Draw ─────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/lock',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const admin = getAuthUser(req);
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }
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
                    displayName: schema.omsMembers.displayName,
                })
                .from(schema.omsMembers)
                .where(eq(schema.omsMembers.seasonId, seasonId));

            // ── OMS v2 dynamic-N niche-matched draw ──────────────────────────
            if (season.flowVersion === 2) {
                const body = (req.body || {}) as { allowManualOverrides?: boolean };
                const allowManualOverrides = Boolean(body.allowManualOverrides);

                if (members.length < 2) {
                    return reply.code(400).send({
                        error: `At least 2 members are required to lock and draw a v2 season (currently ${members.length}).`,
                    });
                }

                const nicheRows = await db
                    .select({
                        userId: schema.omsMemberNiches.userId,
                        focusId: schema.omsMemberNiches.focusId,
                        subNicheId: schema.omsMemberNiches.subNicheId,
                        priority: schema.omsMemberNiches.priority,
                    })
                    .from(schema.omsMemberNiches)
                    .where(eq(schema.omsMemberNiches.seasonId, seasonId))
                    .orderBy(asc(schema.omsMemberNiches.priority));

                const nichesByUser = new Map<string, OmsNicheChoice[]>();
                for (const row of nicheRows) {
                    const list = nichesByUser.get(row.userId) ?? [];
                    list.push({
                        focusId: row.focusId as OmsFocusId,
                        subNicheId: row.subNicheId as OmsSubNicheId,
                        priority: row.priority as OmsNichePriority,
                    });
                    nichesByUser.set(row.userId, list);
                }

                const v2Result = generateV2SeasonDraw(
                    members.map((m) => ({
                        memberId: m.memberId,
                        userId: m.userId,
                        displayName: m.displayName,
                        niches: nichesByUser.get(m.userId) ?? [],
                    })),
                    {
                        stage1Start: season.startsAt,
                        stage1End: season.stage1EndsAt ?? season.endsAt,
                        allowManualOverrides,
                    }
                );

                const blockingWarnings = v2Result.warnings.filter(
                    (w) => w.code === 'lone_wolf' || w.code === 'missing_niches'
                );
                if (!allowManualOverrides && blockingWarnings.length > 0) {
                    return reply.code(400).send({
                        error: blockingWarnings[0].message,
                        warnings: v2Result.warnings,
                    });
                }
                if (v2Result.battles.length === 0) {
                    return reply.code(400).send({
                        error: 'No valid battles could be generated. Check member niche selections.',
                        warnings: v2Result.warnings,
                    });
                }

                const lockedNow = await db.transaction(async (tx) => {
                    const [lockedSeason] = await tx
                        .select({
                            id: schema.omsSeasons.id,
                            lockedAt: schema.omsSeasons.lockedAt,
                            status: schema.omsSeasons.status,
                        })
                        .from(schema.omsSeasons)
                        .where(eq(schema.omsSeasons.id, seasonId))
                        .for('update');

                    if (!lockedSeason || lockedSeason.lockedAt !== null || lockedSeason.status !== 'draft') {
                        return false;
                    }

                    await tx
                        .update(schema.omsSeasons)
                        .set({ status: 'drawn', lockedAt: new Date(), lockedBy: admin.id })
                        .where(
                            and(
                                eq(schema.omsSeasons.id, seasonId),
                                isNull(schema.omsSeasons.lockedAt),
                                eq(schema.omsSeasons.status, 'draft')
                            )
                        );

                    await tx.insert(schema.omsBattles).values(
                        v2Result.battles.map((b) => ({
                            seasonId,
                            pairingId: null,
                            challengerMemberId: b.challengerMemberId,
                            hostMemberId: b.hostMemberId,
                            judgeMemberId: b.judgeMemberId,
                            legNumber: b.legNumber,
                            matchedFocusId: b.matchedFocusId,
                            matchedSubNicheId: b.matchedSubNicheId,
                            matchTier: b.matchTier,
                            suggestedAt: b.suggestedAt,
                            category: b.matchedFocusId,
                            battleFormat: getRecommendedBattleFormat({
                                matchedSubNicheId: b.matchedSubNicheId,
                                matchedFocusId: b.matchedFocusId,
                                category: b.matchedFocusId,
                            }),
                            topicStatus: 'pending' as const,
                            status: 'scheduled' as const,
                            verificationStatus: 'pending' as const,
                        }))
                    );

                    return true;
                });

                if (!lockedNow) {
                    return reply.code(400).send({ error: 'Season is already locked.' });
                }

                await omsNotifier.notifySeasonDrawn({
                    seasonName: season.name,
                    pairingsCount: v2Result.battles.length,
                    memberUserIds: members.map((m) => m.userId),
                    skipEmail: Boolean(season.isClosedTest),
                });
                broadcastOmsUpdate('season');

                return reply.send({
                    ok: true,
                    pairingsCreated: v2Result.battles.length,
                    stats: v2Result.stats,
                    warnings: v2Result.warnings,
                });
            }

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

            const lockedNow = await db.transaction(async (tx) => {
                const [lockedSeason] = await tx
                    .select({
                        id: schema.omsSeasons.id,
                        lockedAt: schema.omsSeasons.lockedAt,
                        status: schema.omsSeasons.status,
                    })
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');

                if (!lockedSeason || lockedSeason.lockedAt !== null || lockedSeason.status !== 'draft') {
                    return false;
                }

                await tx
                    .update(schema.omsSeasons)
                    .set({ status: 'drawn', lockedAt: new Date(), lockedBy: admin.id })
                    .where(
                        and(
                            eq(schema.omsSeasons.id, seasonId),
                            isNull(schema.omsSeasons.lockedAt),
                            eq(schema.omsSeasons.status, 'draft')
                        )
                    );

                if (drawn.length > 0) {
                    const insertedPairings = await tx
                        .insert(schema.omsPairings)
                        .values(
                            drawn.map((item) => ({
                                seasonId,
                                memberAId: item.memberAId,
                                memberBId: item.memberBId,
                                topicPickerId: item.topicPickerId,
                            }))
                        )
                        .returning();

                    const insertedBattles = await tx
                        .insert(schema.omsBattles)
                        .values(
                            insertedPairings.map((pairing) => ({
                                seasonId,
                                pairingId: pairing.id,
                                topicStatus: 'pending' as const,
                                status: 'scheduled' as const,
                            }))
                        )
                        .returning();

                    const judgeAssignments = insertedBattles.flatMap((battle, idx) => [
                        { battleId: battle.id, judgeMemberId: drawn[idx].judgeMemberIds[0] },
                        { battleId: battle.id, judgeMemberId: drawn[idx].judgeMemberIds[1] },
                    ]);

                    if (judgeAssignments.length > 0) {
                        await tx.insert(schema.omsJudgeAssignments).values(judgeAssignments);
                    }
                }

                return true;
            });

            if (!lockedNow) {
                return reply.code(400).send({ error: 'Season is already locked.' });
            }

            await omsNotifier.notifySeasonDrawn({
                seasonName: season.name,
                pairingsCount: drawn.length,
                memberUserIds: members.map((m) => m.userId),
                skipEmail: Boolean(season.isClosedTest),
            });

            return reply.send({ ok: true, pairingsCreated: drawn.length });
        }
    );

    // ─── Admin: Closed Testing Mode (Auto-fill Niches & Safe Reset) ───────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/closed-test/autofill-niches',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }

            const [season] = await db
                .select({
                    id: schema.omsSeasons.id,
                    isClosedTest: schema.omsSeasons.isClosedTest,
                    flowVersion: schema.omsSeasons.flowVersion,
                    lockedAt: schema.omsSeasons.lockedAt,
                    status: schema.omsSeasons.status,
                })
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);

            const guardError = getClosedTestAutofillError(season);
            if (guardError) {
                return reply.code(season ? 400 : 404).send({ error: guardError });
            }

            const members = await db
                .select({ id: schema.omsMembers.id, userId: schema.omsMembers.userId })
                .from(schema.omsMembers)
                .where(eq(schema.omsMembers.seasonId, seasonId))
                .orderBy(asc(schema.omsMembers.id));

            if (members.length === 0) {
                return reply.send({ ok: true, filledCount: 0, totalMembers: 0 });
            }

            const existingRows = await db
                .select({ userId: schema.omsMemberNiches.userId })
                .from(schema.omsMemberNiches)
                .where(eq(schema.omsMemberNiches.seasonId, seasonId));
            const existingUserIds = new Set(existingRows.map((r) => r.userId));

            const toInsert: Array<typeof schema.omsMemberNiches.$inferInsert> = [];
            let filledCount = 0;
            members.forEach((member, idx) => {
                if (existingUserIds.has(member.userId)) return;
                filledCount += 1;
                const choices = buildDeterministicTestNiches(idx);
                for (const choice of choices) {
                    toInsert.push({
                        seasonId,
                        userId: member.userId,
                        focusId: choice.focusId,
                        subNicheId: choice.subNicheId,
                        priority: choice.priority,
                    });
                }
            });

            if (toInsert.length > 0) {
                await db.transaction(async (tx) => {
                    await tx
                        .insert(schema.omsMemberNiches)
                        .values(toInsert)
                        .onConflictDoNothing();
                });
            }

            broadcastOmsUpdate('closed-test-niches-filled');
            return reply.send({ ok: true, filledCount, totalMembers: members.length });
        }
    );

    // ─── Admin: One-Click Seed & Delete Test Users ────────────────────────────
    instance.post<{ Body: { seasonId?: number } }>(
        '/api/oms/admin/test-users/seed',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const admin = getRequestAuthUser(req);
            const rawSeasonId = req.body?.seasonId;
            const seasonId =
                typeof rawSeasonId === 'number' && Number.isInteger(rawSeasonId) && rawSeasonId > 0
                    ? rawSeasonId
                    : null;

            const testSpecs = [1, 2, 3, 4].map((num) => ({
                id: `oms-test-user-${num}`,
                name: `Test Gardener ${num}`,
                email: `oms-test-${num}@evergreeners.dev`,
                tokenHash: `seed-oms-test-user-${num}`,
            }));

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
            let createdCount = 0;
            let enrolledCount = 0;

            await db.transaction(async (tx) => {
                for (const spec of testSpecs) {
                    const [existingUser] = await tx
                        .select({ id: schema.users.id })
                        .from(schema.users)
                        .where(eq(schema.users.email, spec.email))
                        .limit(1);

                    let userId = existingUser?.id;
                    if (!userId) {
                        await tx.insert(schema.users).values({
                            id: spec.id,
                            name: spec.name,
                            email: spec.email,
                            emailVerified: true,
                            role: 'user',
                            isPublic: false,
                            createdAt: now,
                            updatedAt: now,
                        });
                        userId = spec.id;
                        createdCount += 1;
                    }

                    const [existingInvite] = await tx
                        .select({ id: schema.omsInvites.id, status: schema.omsInvites.status })
                        .from(schema.omsInvites)
                        .where(eq(schema.omsInvites.userId, userId))
                        .limit(1);

                    if (!existingInvite) {
                        await tx.insert(schema.omsInvites).values({
                            userId,
                            email: spec.email,
                            seasonId,
                            tokenHash: spec.tokenHash,
                            invitedBy: admin.id,
                            status: 'accepted',
                            expiresAt,
                            acceptedAt: now,
                        });
                    } else if (existingInvite.status !== 'accepted') {
                        await tx
                            .update(schema.omsInvites)
                            .set({ status: 'accepted', acceptedAt: now })
                            .where(eq(schema.omsInvites.id, existingInvite.id));
                    }
                }

                if (seasonId) {
                    const [season] = await tx
                        .select({
                            id: schema.omsSeasons.id,
                            isClosedTest: schema.omsSeasons.isClosedTest,
                            status: schema.omsSeasons.status,
                            lockedAt: schema.omsSeasons.lockedAt,
                            maxMembers: schema.omsSeasons.maxMembers,
                        })
                        .from(schema.omsSeasons)
                        .where(eq(schema.omsSeasons.id, seasonId))
                        .limit(1);

                    if (season && season.isClosedTest && season.status === 'draft' && season.lockedAt === null) {
                        const existingMembers = await tx
                            .select({ userId: schema.omsMembers.userId })
                            .from(schema.omsMembers)
                            .where(eq(schema.omsMembers.seasonId, seasonId));
                        const memberSet = new Set(existingMembers.map((m) => m.userId));
                        let currentCount = existingMembers.length;

                        const existingNicheRows = await tx
                            .select({ userId: schema.omsMemberNiches.userId })
                            .from(schema.omsMemberNiches)
                            .where(eq(schema.omsMemberNiches.seasonId, seasonId));
                        const nicheSet = new Set(existingNicheRows.map((r) => r.userId));

                        for (let idx = 0; idx < testSpecs.length; idx += 1) {
                            const spec = testSpecs[idx];
                            const [u] = await tx
                                .select({ id: schema.users.id })
                                .from(schema.users)
                                .where(eq(schema.users.email, spec.email))
                                .limit(1);
                            if (!u) continue;

                            if (!memberSet.has(u.id) && currentCount < season.maxMembers) {
                                await tx.insert(schema.omsMembers).values({
                                    seasonId,
                                    userId: u.id,
                                    displayName: spec.name,
                                });
                                memberSet.add(u.id);
                                currentCount += 1;
                                enrolledCount += 1;
                            }

                            if (memberSet.has(u.id) && !nicheSet.has(u.id)) {
                                const choices = buildDeterministicTestNiches(idx);
                                await tx
                                    .insert(schema.omsMemberNiches)
                                    .values(
                                        choices.map((c) => ({
                                            seasonId,
                                            userId: u.id,
                                            focusId: c.focusId,
                                            subNicheId: c.subNicheId,
                                            priority: c.priority,
                                        }))
                                    )
                                    .onConflictDoNothing();
                                nicheSet.add(u.id);
                            }
                        }
                    }
                }
            });

            broadcastOmsUpdate('test-users-seeded');
            return reply.send({
                ok: true,
                createdCount,
                enrolledCount,
                totalTestUsers: testSpecs.length,
            });
        }
    );

    instance.delete(
        '/api/oms/admin/test-users',
        { preHandler: requireAdmin },
        async (_req, reply) => {
            const deleted = await db
                .delete(schema.users)
                .where(like(schema.users.email, 'oms-test-%@evergreeners.dev'))
                .returning({ id: schema.users.id });

            broadcastOmsUpdate('test-users-deleted');
            return reply.send({ ok: true, deletedCount: deleted.length });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/reset-test',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }

            const body = (req.body || {}) as {
                keepRoster?: boolean;
                keepNiches?: boolean;
                exitClosedTest?: boolean;
            };
            const keepRoster = body.keepRoster !== undefined ? Boolean(body.keepRoster) : true;
            const keepNiches = Boolean(body.keepNiches);
            const exitClosedTest = Boolean(body.exitClosedTest);

            const result = await db.transaction(async (tx) => {
                const [season] = await tx
                    .select()
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');

                const resetError = getClosedTestResetError(season);
                if (resetError) {
                    return { error: resetError, statusCode: season ? (400 as const) : (404 as const) };
                }

                await tx
                    .delete(schema.omsXpEntries)
                    .where(eq(schema.omsXpEntries.seasonId, seasonId));
                await tx
                    .delete(schema.omsOpenSessions)
                    .where(eq(schema.omsOpenSessions.seasonId, seasonId));
                await tx
                    .delete(schema.omsOpenDialogues)
                    .where(eq(schema.omsOpenDialogues.seasonId, seasonId));
                await tx
                    .delete(schema.omsBattles)
                    .where(eq(schema.omsBattles.seasonId, seasonId));
                await tx
                    .delete(schema.omsPairings)
                    .where(eq(schema.omsPairings.seasonId, seasonId));
                await tx
                    .delete(schema.omsEpisodes)
                    .where(eq(schema.omsEpisodes.seasonId, seasonId));

                if (!keepNiches) {
                    await tx
                        .delete(schema.omsMemberNiches)
                        .where(eq(schema.omsMemberNiches.seasonId, seasonId));
                }
                if (!keepRoster) {
                    await tx
                        .delete(schema.omsMembers)
                        .where(eq(schema.omsMembers.seasonId, seasonId));
                }

                const [updated] = await tx
                    .update(schema.omsSeasons)
                    .set({
                        status: 'draft',
                        lockedAt: null,
                        lockedBy: null,
                        endsAt: null,
                        ...(exitClosedTest ? { isClosedTest: false } : {}),
                    })
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .returning();

                return { ok: true as const, season: updated };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }

            broadcastOmsUpdate('season-test-reset');
            invalidateOmsAccessCache();
            return reply.send(result);
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/clear-test',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }

            const result = await db.transaction(async (tx) => {
                const [season] = await tx
                    .select()
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');

                const guardError = getClosedTestResetError(season);
                if (guardError) {
                    return { error: guardError, statusCode: season ? (400 as const) : (404 as const) };
                }

                await tx
                    .delete(schema.omsXpEntries)
                    .where(eq(schema.omsXpEntries.seasonId, seasonId));
                await tx
                    .delete(schema.omsOpenSessions)
                    .where(eq(schema.omsOpenSessions.seasonId, seasonId));
                await tx
                    .delete(schema.omsOpenDialogues)
                    .where(eq(schema.omsOpenDialogues.seasonId, seasonId));
                await tx
                    .delete(schema.omsBattles)
                    .where(eq(schema.omsBattles.seasonId, seasonId));
                await tx
                    .delete(schema.omsPairings)
                    .where(eq(schema.omsPairings.seasonId, seasonId));
                await tx
                    .delete(schema.omsEpisodes)
                    .where(eq(schema.omsEpisodes.seasonId, seasonId));
                await tx
                    .delete(schema.omsMemberNiches)
                    .where(eq(schema.omsMemberNiches.seasonId, seasonId));
                await tx
                    .delete(schema.omsMembers)
                    .where(eq(schema.omsMembers.seasonId, seasonId));
                const deletedInvites = await tx
                    .delete(schema.omsInvites)
                    .where(eq(schema.omsInvites.seasonId, seasonId))
                    .returning({ id: schema.omsInvites.id });
                await tx
                    .delete(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId));

                return {
                    ok: true as const,
                    clearedSeasonId: seasonId,
                    clearedSeasonName: season.name,
                    deletedInvitesCount: deletedInvites.length,
                };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }

            broadcastOmsUpdate('season-test-cleared');
            invalidateOmsAccessCache();
            return reply.send(result);
        }
    );

    instance.delete<{ Params: { id: string } }>(
        '/api/oms/seasons/:id',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }

            const result = await db.transaction(async (tx) => {
                const [season] = await tx
                    .select()
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');

                if (!season) {
                    return { error: 'Season not found.', statusCode: 404 as const };
                }
                if (season.lockedAt !== null || season.status !== 'draft') {
                    return {
                        error: 'Only unlocked draft seasons can be deleted.',
                        statusCode: 400 as const,
                    };
                }

                const [fallbackSeason] = await tx
                    .select({
                        id: schema.omsSeasons.id,
                        name: schema.omsSeasons.name,
                        status: schema.omsSeasons.status,
                        lockedAt: schema.omsSeasons.lockedAt,
                    })
                    .from(schema.omsSeasons)
                    .where(not(eq(schema.omsSeasons.id, seasonId)))
                    .orderBy(desc(schema.omsSeasons.number), desc(schema.omsSeasons.id))
                    .limit(1);

                let movedMembersCount = 0;
                let reassignedInvitesCount = 0;
                let deletedInvitesCount = 0;

                if (fallbackSeason) {
                    const reassigned = await tx
                        .update(schema.omsInvites)
                        .set({ seasonId: fallbackSeason.id })
                        .where(eq(schema.omsInvites.seasonId, seasonId))
                        .returning({ id: schema.omsInvites.id });
                    reassignedInvitesCount = reassigned.length;

                    if (fallbackSeason.lockedAt === null && fallbackSeason.status === 'draft') {
                        const oldMembers = await tx
                            .select({
                                userId: schema.omsMembers.userId,
                                displayName: schema.omsMembers.displayName,
                                addedBy: schema.omsMembers.addedBy,
                            })
                            .from(schema.omsMembers)
                            .where(eq(schema.omsMembers.seasonId, seasonId));

                        if (oldMembers.length > 0) {
                            const insertedMembers = await tx
                                .insert(schema.omsMembers)
                                .values(
                                    oldMembers.map((m) => ({
                                        seasonId: fallbackSeason.id,
                                        userId: m.userId,
                                        displayName: m.displayName,
                                        addedBy: m.addedBy,
                                    }))
                                )
                                .onConflictDoNothing({
                                    target: [schema.omsMembers.seasonId, schema.omsMembers.userId],
                                })
                                .returning({ userId: schema.omsMembers.userId });
                            movedMembersCount = insertedMembers.length;
                        }

                        const oldNiches = await tx
                            .select({
                                userId: schema.omsMemberNiches.userId,
                                focusId: schema.omsMemberNiches.focusId,
                                subNicheId: schema.omsMemberNiches.subNicheId,
                                priority: schema.omsMemberNiches.priority,
                            })
                            .from(schema.omsMemberNiches)
                            .where(eq(schema.omsMemberNiches.seasonId, seasonId));

                        if (oldNiches.length > 0) {
                            const existingFallbackNiches = await tx
                                .select({ userId: schema.omsMemberNiches.userId })
                                .from(schema.omsMemberNiches)
                                .where(eq(schema.omsMemberNiches.seasonId, fallbackSeason.id));
                            const usersWithFallbackNiches = new Set(
                                existingFallbackNiches.map((n) => n.userId)
                            );
                            const nichesToMove = oldNiches.filter(
                                (n) => !usersWithFallbackNiches.has(n.userId)
                            );
                            if (nichesToMove.length > 0) {
                                await tx
                                    .insert(schema.omsMemberNiches)
                                    .values(
                                        nichesToMove.map((n) => ({
                                            seasonId: fallbackSeason.id,
                                            userId: n.userId,
                                            focusId: n.focusId,
                                            subNicheId: n.subNicheId,
                                            priority: n.priority,
                                        }))
                                    )
                                    .onConflictDoNothing();
                            }
                        }
                    }
                } else {
                    const deletedInvites = await tx
                        .delete(schema.omsInvites)
                        .where(eq(schema.omsInvites.seasonId, seasonId))
                        .returning({ id: schema.omsInvites.id });
                    deletedInvitesCount = deletedInvites.length;
                }

                await tx
                    .delete(schema.omsXpEntries)
                    .where(eq(schema.omsXpEntries.seasonId, seasonId));
                await tx
                    .delete(schema.omsOpenSessions)
                    .where(eq(schema.omsOpenSessions.seasonId, seasonId));
                await tx
                    .delete(schema.omsOpenDialogues)
                    .where(eq(schema.omsOpenDialogues.seasonId, seasonId));
                await tx
                    .delete(schema.omsBattles)
                    .where(eq(schema.omsBattles.seasonId, seasonId));
                await tx
                    .delete(schema.omsPairings)
                    .where(eq(schema.omsPairings.seasonId, seasonId));
                await tx
                    .delete(schema.omsEpisodes)
                    .where(eq(schema.omsEpisodes.seasonId, seasonId));
                await tx
                    .delete(schema.omsMemberNiches)
                    .where(eq(schema.omsMemberNiches.seasonId, seasonId));
                await tx
                    .delete(schema.omsMembers)
                    .where(eq(schema.omsMembers.seasonId, seasonId));
                await tx
                    .delete(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId));

                return {
                    ok: true as const,
                    deletedSeasonId: seasonId,
                    deletedSeasonName: season.name,
                    deletedInvitesCount,
                    reassignedInvitesCount,
                    movedMembersCount,
                    fallbackSeasonId: fallbackSeason?.id ?? null,
                    fallbackSeasonName: fallbackSeason?.name ?? null,
                };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }

            broadcastOmsUpdate('season-deleted');
            invalidateOmsAccessCache();
            return reply.send(result);
        }
    );

    // ─── Admin: Complete Season ───────────────────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/complete',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) {
                return reply.code(400).send({ error: 'Invalid season id.' });
            }

            const result = await db.transaction(async (tx) => {
                const [season] = await tx
                    .select()
                    .from(schema.omsSeasons)
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .for('update');

                if (!season) return { error: 'Season not found.', statusCode: 404 as const };
                const completionError = getSeasonCompletionError(season);
                if (completionError) {
                    return { error: completionError, statusCode: 400 as const };
                }

                const [updated] = await tx
                    .update(schema.omsSeasons)
                    .set({ status: 'completed', endsAt: new Date() })
                    .where(eq(schema.omsSeasons.id, seasonId))
                    .returning();

                // End-of-season batched judge payout for v2 seasons (keeps judges anonymous mid-season).
                if (season.flowVersion === 2) {
                    const completedBattles = await tx
                        .select({
                            id: schema.omsBattles.id,
                            judgeMemberId: schema.omsBattles.judgeMemberId,
                        })
                        .from(schema.omsBattles)
                        .where(
                            and(
                                eq(schema.omsBattles.seasonId, seasonId),
                                eq(schema.omsBattles.status, 'completed')
                            )
                        );
                    const judgeMemberIds = Array.from(
                        new Set(
                            completedBattles
                                .map((b) => b.judgeMemberId)
                                .filter((id): id is number => typeof id === 'number')
                        )
                    );
                    if (judgeMemberIds.length > 0) {
                        const judgeMembers = await tx
                            .select({
                                id: schema.omsMembers.id,
                                userId: schema.omsMembers.userId,
                            })
                            .from(schema.omsMembers)
                            .where(inArray(schema.omsMembers.id, judgeMemberIds));
                        const userByMemberId = new Map(
                            judgeMembers.map((m) => [m.id, m.userId])
                        );
                        const batchEntries = planV2SeasonEndJudgeBatchXp({
                            seasonId,
                            judgedBattles: completedBattles.flatMap((b) => {
                                const judgeUserId = b.judgeMemberId
                                    ? userByMemberId.get(b.judgeMemberId)
                                    : undefined;
                                return judgeUserId ? [{ battleId: b.id, judgeUserId }] : [];
                            }),
                        });
                        if (batchEntries.length > 0) {
                            await tx
                                .insert(schema.omsXpEntries)
                                .values(batchEntries)
                                .onConflictDoNothing();
                        }
                    }
                }

                return { updated, isV2: season.flowVersion === 2 };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }

            // Finalize any still-open v2 battle peer voting windows so no peer XP is left uncredited.
            if (result.isV2) {
                const pendingPeerBattles = await db
                    .select({ id: schema.omsBattles.id })
                    .from(schema.omsBattles)
                    .where(
                        and(
                            eq(schema.omsBattles.seasonId, seasonId),
                            eq(schema.omsBattles.status, 'completed'),
                            isNotNull(schema.omsBattles.peerVotingOpensAt),
                            isNull(schema.omsBattles.peerVotesFinalizedAt)
                        )
                    );
                for (const b of pendingPeerBattles) {
                    await finalizeBattlePeerVotesById(b.id, { force: true }).catch((err) => {
                        console.error(`Failed to finalize peer votes for battle ${b.id} on season complete:`, err);
                    });
                }
            }

            broadcastOmsUpdate('season-completed');
            return reply.send({ ok: true, season: result.updated });
        }
    );

    // ─── Fixtures & Topics ────────────────────────────────────────────────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/topic',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });
            const body = (req.body || {}) as {
                topic?: string;
                category?: string;
                scheduledAt?: string;
                battleFormat?: string;
            };

            const topic = (body.topic ?? '').trim();
            const category = (body.category ?? '').trim();
            if (!topic || topic.length > 200) {
                return reply.code(400).send({ error: 'Topic is required (1–200 characters).' });
            }
            if (!OMS_CATEGORY_IDS.includes(category)) {
                return reply.code(400).send({ error: 'Invalid topic category.' });
            }
            if (body.battleFormat !== undefined && !isValidOmsBattleFormat(body.battleFormat)) {
                return reply
                    .code(400)
                    .send({ error: 'battleFormat must be "live_session" or "submission".' });
            }
            const nextBattleFormat =
                body.battleFormat !== undefined ? body.battleFormat : undefined;

            let parsedScheduledAt: Date | undefined;
            if (body.scheduledAt) {
                parsedScheduledAt = new Date(body.scheduledAt);
                if (Number.isNaN(parsedScheduledAt.getTime())) {
                    return reply.code(400).send({ error: 'Invalid scheduledAt date.' });
                }
            }

            const result = await db.transaction(async (tx) => {
                const [battle] = await tx
                    .select({
                        id: schema.omsBattles.id,
                        status: schema.omsBattles.status,
                        seasonStatus: schema.omsSeasons.status,
                        flowVersion: schema.omsSeasons.flowVersion,
                        isClosedTest: schema.omsSeasons.isClosedTest,
                        challengerMemberId: schema.omsBattles.challengerMemberId,
                        hostMemberId: schema.omsBattles.hostMemberId,
                        judgeMemberId: schema.omsBattles.judgeMemberId,
                        matchedFocusId: schema.omsBattles.matchedFocusId,
                        pairingMemberAId: schema.omsPairings.memberAId,
                        pairingMemberBId: schema.omsPairings.memberBId,
                        pairingTopicPickerId: schema.omsPairings.topicPickerId,
                    })
                    .from(schema.omsBattles)
                    .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                    .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                    .where(eq(schema.omsBattles.id, battleId))
                    .for('update');

                if (!battle) return { error: 'Battle not found.', statusCode: 404 as const };
                if (isSeasonCompleted(battle.seasonStatus)) {
                    return { error: 'Season is completed. Topics are locked.', statusCode: 400 as const };
                }

                const pickerMemberId = battle.pairingTopicPickerId ?? battle.challengerMemberId;
                const [pickerMember] = pickerMemberId
                    ? await tx
                          .select({ userId: schema.omsMembers.userId })
                          .from(schema.omsMembers)
                          .where(eq(schema.omsMembers.id, pickerMemberId))
                          .limit(1)
                    : [];

                if ((!pickerMember || pickerMember.userId !== user.id) && !isOmsAdminUser(user)) {
                    return {
                        error: 'Only the assigned topic picker can submit the topic.',
                        statusCode: 403 as const,
                    };
                }
                if (battle.status === 'completed' || battle.status === 'forfeit') {
                    return { error: 'Battle is already finished.', statusCode: 400 as const };
                }

                const [updated] = await tx
                    .update(schema.omsBattles)
                    .set({
                        topic,
                        category,
                        topicStatus: 'submitted',
                        topicApprovedBy: null,
                        ...(nextBattleFormat ? { battleFormat: nextBattleFormat } : {}),
                        ...(parsedScheduledAt ? { scheduledAt: parsedScheduledAt } : {}),
                    })
                    .where(eq(schema.omsBattles.id, battleId))
                    .returning();

                return { updated, battle };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }
            const { updated, battle: battleMeta } = result;

            try {
                const legacyJudges = await db
                    .select({ userId: schema.omsMembers.userId })
                    .from(schema.omsJudgeAssignments)
                    .innerJoin(
                        schema.omsMembers,
                        eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                    )
                    .where(eq(schema.omsJudgeAssignments.battleId, battleId));

                const v2JudgeRows = battleMeta.judgeMemberId
                    ? await db
                          .select({ userId: schema.omsMembers.userId })
                          .from(schema.omsMembers)
                          .where(eq(schema.omsMembers.id, battleMeta.judgeMemberId))
                    : [];

                const judgeUserIds = Array.from(
                    new Set([...legacyJudges, ...v2JudgeRows].map((j) => j.userId))
                );

                await omsNotifier.notifyTopicSubmitted({
                    topic,
                    category,
                    submittedByName: user.name || user.username || 'A member',
                    judgeUserIds,
                    skipEmail: Boolean(battleMeta.isClosedTest),
                });

                if (
                    battleMeta.flowVersion === 2 &&
                    parsedScheduledAt &&
                    v2JudgeRows[0]?.userId
                ) {
                    const memberAId = battleMeta.pairingMemberAId ?? battleMeta.challengerMemberId;
                    const memberBId = battleMeta.pairingMemberBId ?? battleMeta.hostMemberId;
                    const pIds = [memberAId, memberBId].filter(
                        (id): id is number => typeof id === 'number'
                    );
                    const participants =
                        pIds.length > 0
                            ? await db
                                  .select({
                                      id: schema.omsMembers.id,
                                      displayName: schema.omsMembers.displayName,
                                  })
                                  .from(schema.omsMembers)
                                  .where(inArray(schema.omsMembers.id, pIds))
                            : [];
                    await omsNotifier.notifyJudgeBattleScheduled({
                        judgeUserId: v2JudgeRows[0].userId,
                        challengerName:
                            participants.find((p) => p.id === memberAId)?.displayName ?? 'Challenger',
                        hostName:
                            participants.find((p) => p.id === memberBId)?.displayName ?? 'Host',
                        topic,
                        nicheLabel: battleMeta.matchedFocusId,
                        scheduledAtLabel: parsedScheduledAt.toUTCString(),
                        skipEmail: Boolean(battleMeta.isClosedTest),
                    });
                }
            } catch (err) {
                console.error('Failed to send topic submitted notifications:', err);
            }

            broadcastOmsUpdate('battle-topic-submitted');
            return reply.send({ battle: maskV2BattleJudgeFields(updated, battleMeta.flowVersion) });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/topic/approve',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });

            const [legacyJudges, battleJudgeRow] = await Promise.all([
                db
                    .select({
                        judgeMemberId: schema.omsJudgeAssignments.judgeMemberId,
                        userId: schema.omsMembers.userId,
                    })
                    .from(schema.omsJudgeAssignments)
                    .innerJoin(
                        schema.omsMembers,
                        eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                    )
                    .where(eq(schema.omsJudgeAssignments.battleId, battleId)),
                db
                    .select({
                        judgeMemberId: schema.omsBattles.judgeMemberId,
                        userId: schema.omsMembers.userId,
                    })
                    .from(schema.omsBattles)
                    .innerJoin(
                        schema.omsMembers,
                        eq(schema.omsBattles.judgeMemberId, schema.omsMembers.id)
                    )
                    .where(eq(schema.omsBattles.id, battleId))
                    .limit(1),
            ]);

            const judges = [
                ...legacyJudges,
                ...battleJudgeRow.filter((r): r is { judgeMemberId: number; userId: string } => r.judgeMemberId !== null),
            ];
            const matchingJudge = judges.find((j) => j.userId === user.id);
            if (!matchingJudge && !isOmsAdminUser(user)) {
                return reply
                    .code(403)
                    .send({ error: 'Only an assigned judge or admin can approve the topic.' });
            }

            const result = await db.transaction(async (tx) => {
                const [battle] = await tx
                    .select({
                        id: schema.omsBattles.id,
                        status: schema.omsBattles.status,
                        topic: schema.omsBattles.topic,
                        seasonStatus: schema.omsSeasons.status,
                        flowVersion: schema.omsSeasons.flowVersion,
                        isClosedTest: schema.omsSeasons.isClosedTest,
                        challengerMemberId: schema.omsBattles.challengerMemberId,
                        hostMemberId: schema.omsBattles.hostMemberId,
                        pairingMemberAId: schema.omsPairings.memberAId,
                        pairingMemberBId: schema.omsPairings.memberBId,
                    })
                    .from(schema.omsBattles)
                    .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                    .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                    .where(eq(schema.omsBattles.id, battleId))
                    .for('update');

                if (!battle || !battle.topic) {
                    return { error: 'Topic must be submitted before approval.', statusCode: 400 as const };
                }
                if (isSeasonCompleted(battle.seasonStatus)) {
                    return { error: 'Season is completed. Topics are locked.', statusCode: 400 as const };
                }
                if (battle.status === 'completed' || battle.status === 'forfeit') {
                    return { error: 'Battle is already finished.', statusCode: 400 as const };
                }

                const [updated] = await tx
                    .update(schema.omsBattles)
                    .set({
                        topicStatus: 'approved',
                        topicApprovedBy: matchingJudge?.judgeMemberId ?? null,
                    })
                    .where(eq(schema.omsBattles.id, battleId))
                    .returning();

                return { battleTopic: battle.topic, battle, updated };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }
            const { battle, updated, battleTopic } = result;

            try {
                const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId;
                const memberBId = battle.pairingMemberBId ?? battle.hostMemberId;
                const pIds = [memberAId, memberBId].filter(
                    (id): id is number => typeof id === 'number'
                );
                const participants =
                    pIds.length > 0
                        ? await db
                              .select({ userId: schema.omsMembers.userId })
                              .from(schema.omsMembers)
                              .where(inArray(schema.omsMembers.id, pIds))
                        : [];

                await omsNotifier.notifyTopicReviewed({
                    topic: battleTopic,
                    decision: 'approved',
                    reviewerName:
                        battle.flowVersion === 2
                            ? 'Anonymous Judge'
                            : user.name || user.username || 'A judge',
                    participantUserIds: participants.map((p) => p.userId),
                    skipEmail: Boolean(battle.isClosedTest),
                });
            } catch (err) {
                console.error('Failed to send topic approved notifications:', err);
            }

            broadcastOmsUpdate('battle-topic-approved');
            return reply.send({ battle: maskV2BattleJudgeFields(updated, battle.flowVersion) });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/topic/request-changes',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });

            const [legacyJudges, battleJudgeRow] = await Promise.all([
                db
                    .select({ userId: schema.omsMembers.userId })
                    .from(schema.omsJudgeAssignments)
                    .innerJoin(
                        schema.omsMembers,
                        eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                    )
                    .where(eq(schema.omsJudgeAssignments.battleId, battleId)),
                db
                    .select({ userId: schema.omsMembers.userId })
                    .from(schema.omsBattles)
                    .innerJoin(
                        schema.omsMembers,
                        eq(schema.omsBattles.judgeMemberId, schema.omsMembers.id)
                    )
                    .where(eq(schema.omsBattles.id, battleId))
                    .limit(1),
            ]);

            const isJudge = [...legacyJudges, ...battleJudgeRow].some((j) => j.userId === user.id);
            if (!isJudge && !isOmsAdminUser(user)) {
                return reply
                    .code(403)
                    .send({ error: 'Only an assigned judge or admin can request topic revisions.' });
            }

            const result = await db.transaction(async (tx) => {
                const [battle] = await tx
                    .select({
                        id: schema.omsBattles.id,
                        status: schema.omsBattles.status,
                        topic: schema.omsBattles.topic,
                        seasonStatus: schema.omsSeasons.status,
                        flowVersion: schema.omsSeasons.flowVersion,
                        isClosedTest: schema.omsSeasons.isClosedTest,
                        challengerMemberId: schema.omsBattles.challengerMemberId,
                        hostMemberId: schema.omsBattles.hostMemberId,
                        pairingMemberAId: schema.omsPairings.memberAId,
                        pairingMemberBId: schema.omsPairings.memberBId,
                    })
                    .from(schema.omsBattles)
                    .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                    .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                    .where(eq(schema.omsBattles.id, battleId))
                    .for('update');

                if (!battle || !battle.topic) {
                    return { error: 'Topic must be submitted before requesting changes.', statusCode: 400 as const };
                }
                if (isSeasonCompleted(battle.seasonStatus)) {
                    return { error: 'Season is completed. Topics are locked.', statusCode: 400 as const };
                }
                if (battle.status === 'completed' || battle.status === 'forfeit') {
                    return { error: 'Battle is already finished.', statusCode: 400 as const };
                }

                const [updated] = await tx
                    .update(schema.omsBattles)
                    .set({
                        topicStatus: 'changes_requested',
                        topicApprovedBy: null,
                    })
                    .where(eq(schema.omsBattles.id, battleId))
                    .returning();

                return { battleTopic: battle.topic, battle, updated };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }
            const { battle, updated, battleTopic } = result;

            try {
                const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId;
                const memberBId = battle.pairingMemberBId ?? battle.hostMemberId;
                const pIds = [memberAId, memberBId].filter(
                    (id): id is number => typeof id === 'number'
                );
                const participants =
                    pIds.length > 0
                        ? await db
                              .select({ userId: schema.omsMembers.userId })
                              .from(schema.omsMembers)
                              .where(inArray(schema.omsMembers.id, pIds))
                        : [];

                await omsNotifier.notifyTopicReviewed({
                    topic: battleTopic,
                    decision: 'changes_requested',
                    reviewerName:
                        battle.flowVersion === 2
                            ? 'Anonymous Judge'
                            : user.name || user.username || 'A judge',
                    participantUserIds: participants.map((p) => p.userId),
                    skipEmail: Boolean(battle.isClosedTest),
                });
            } catch (err) {
                console.error('Failed to send topic revision notifications:', err);
            }

            broadcastOmsUpdate('battle-topic-changes-requested');
            return reply.send({ battle: maskV2BattleJudgeFields(updated, battle.flowVersion) });
        }
    );

    instance.patch<{ Params: { id: string } }>(
        '/api/oms/battles/:id/schedule',
        { preHandler: requireAuth },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });
            const body = (req.body || {}) as { scheduledAt?: string };
            if (!body.scheduledAt) {
                return reply.code(400).send({ error: 'scheduledAt is required.' });
            }

            const parsedDate = new Date(body.scheduledAt);
            if (Number.isNaN(parsedDate.getTime())) {
                return reply.code(400).send({ error: 'Invalid scheduledAt date.' });
            }

            const result = await db.transaction(async (tx) => {
                const [battle] = await tx
                    .select({
                        id: schema.omsBattles.id,
                        status: schema.omsBattles.status,
                        topic: schema.omsBattles.topic,
                        matchedFocusId: schema.omsBattles.matchedFocusId,
                        seasonStatus: schema.omsSeasons.status,
                        flowVersion: schema.omsSeasons.flowVersion,
                        isClosedTest: schema.omsSeasons.isClosedTest,
                        scheduledAt: schema.omsBattles.scheduledAt,
                        rescheduleCount: schema.omsBattles.rescheduleCount,
                        challengerMemberId: schema.omsBattles.challengerMemberId,
                        hostMemberId: schema.omsBattles.hostMemberId,
                        judgeMemberId: schema.omsBattles.judgeMemberId,
                        pairingMemberAId: schema.omsPairings.memberAId,
                        pairingMemberBId: schema.omsPairings.memberBId,
                    })
                    .from(schema.omsBattles)
                    .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                    .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                    .where(eq(schema.omsBattles.id, battleId))
                    .for('update');

                if (!battle) return { error: 'Battle not found.', statusCode: 404 as const };
                if (isSeasonCompleted(battle.seasonStatus)) {
                    return { error: 'Season is completed. Scheduling is locked.', statusCode: 400 as const };
                }
                if (battle.status === 'completed' || battle.status === 'forfeit') {
                    return { error: 'Cannot reschedule a finished battle.', statusCode: 400 as const };
                }

                const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId;
                const memberBId = battle.pairingMemberBId ?? battle.hostMemberId;
                const participantIds = [memberAId, memberBId].filter(
                    (id): id is number => typeof id === 'number'
                );
                const participants =
                    participantIds.length > 0
                        ? await tx
                              .select({
                                  id: schema.omsMembers.id,
                                  userId: schema.omsMembers.userId,
                                  displayName: schema.omsMembers.displayName,
                              })
                              .from(schema.omsMembers)
                              .where(inArray(schema.omsMembers.id, participantIds))
                        : [];

                const legacyJudges = await tx
                    .select({ userId: schema.omsMembers.userId })
                    .from(schema.omsJudgeAssignments)
                    .innerJoin(
                        schema.omsMembers,
                        eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                    )
                    .where(eq(schema.omsJudgeAssignments.battleId, battleId));

                const v2JudgeRows = battle.judgeMemberId
                    ? await tx
                          .select({ userId: schema.omsMembers.userId })
                          .from(schema.omsMembers)
                          .where(eq(schema.omsMembers.id, battle.judgeMemberId))
                    : [];

                const isParticipant = participants.some((p) => p.userId === user.id);
                const isJudge =
                    legacyJudges.some((j) => j.userId === user.id) ||
                    v2JudgeRows.some((j) => j.userId === user.id);
                if (!isParticipant && !isJudge && !isOmsAdminUser(user)) {
                    return {
                        error: 'Only battle participants, assigned judges, or admin can schedule.',
                        statusCode: 403 as const,
                    };
                }

                const isReschedule = battle.scheduledAt !== null;
                if (
                    battle.flowVersion !== 2 &&
                    isReschedule &&
                    battle.rescheduleCount >= 1 &&
                    !isOmsAdminUser(user)
                ) {
                    return {
                        error: 'Early reschedule limit reached (only 1 reschedule is allowed per battle).',
                        statusCode: 400 as const,
                    };
                }

                const [updated] = await tx
                    .update(schema.omsBattles)
                    .set({
                        scheduledAt: parsedDate,
                        rescheduleCount: isReschedule
                            ? battle.rescheduleCount + 1
                            : battle.rescheduleCount,
                    })
                    .where(eq(schema.omsBattles.id, battleId))
                    .returning();

                const challengerName =
                    participants.find((p) => p.id === memberAId)?.displayName ?? 'Challenger';
                const hostName =
                    participants.find((p) => p.id === memberBId)?.displayName ?? 'Host';

                return {
                    updated,
                    judgeUserId:
                        battle.flowVersion === 2 ? (v2JudgeRows[0]?.userId ?? null) : null,
                    flowVersion: battle.flowVersion,
                    challengerName,
                    hostName,
                    topic: battle.topic,
                    nicheLabel: battle.matchedFocusId,
                    isClosedTest: Boolean(battle.isClosedTest),
                };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }

            if (result.judgeUserId) {
                try {
                    await omsNotifier.notifyJudgeBattleScheduled({
                        judgeUserId: result.judgeUserId,
                        challengerName: result.challengerName,
                        hostName: result.hostName,
                        topic: result.topic,
                        nicheLabel: result.nicheLabel,
                        scheduledAtLabel: parsedDate.toUTCString(),
                        skipEmail: result.isClosedTest,
                    });
                } catch (err) {
                    console.error('Failed to notify anonymous judge on battle schedule:', err);
                }
            }

            broadcastOmsUpdate('battle-scheduled');
            return reply.send({
                battle: maskV2BattleJudgeFields(result.updated, result.flowVersion),
            });
        }
    );

    // ─── Battle Live Session Link (notifies anonymous judge privately) ────────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/session-link',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });

            const body = (req.body || {}) as { sessionUrl?: string };
            const rawUrl = typeof body.sessionUrl === 'string' ? body.sessionUrl.trim() : '';
            const validatedUrl = validateHttpUrl(rawUrl);
            if (!validatedUrl) {
                return reply.code(400).send({ error: 'A valid http(s) session link is required.' });
            }

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    status: schema.omsBattles.status,
                    topic: schema.omsBattles.topic,
                    isClosedTest: schema.omsSeasons.isClosedTest,
                    challengerMemberId: schema.omsBattles.challengerMemberId,
                    hostMemberId: schema.omsBattles.hostMemberId,
                    judgeMemberId: schema.omsBattles.judgeMemberId,
                    pairingMemberAId: schema.omsPairings.memberAId,
                    pairingMemberBId: schema.omsPairings.memberBId,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle) return reply.code(404).send({ error: 'Battle not found.' });

            const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId;
            const memberBId = battle.pairingMemberBId ?? battle.hostMemberId;
            const pIds = [memberAId, memberBId].filter((id): id is number => typeof id === 'number');
            const participants =
                pIds.length > 0
                    ? await db
                          .select({
                              id: schema.omsMembers.id,
                              userId: schema.omsMembers.userId,
                              displayName: schema.omsMembers.displayName,
                          })
                          .from(schema.omsMembers)
                          .where(inArray(schema.omsMembers.id, pIds))
                    : [];

            const isParticipant = participants.some((p) => p.userId === user.id);
            if (!isParticipant && !isOmsAdminUser(user)) {
                return reply
                    .code(403)
                    .send({ error: 'Only battle participants or an admin can post the session link.' });
            }

            const [updated] = await db
                .update(schema.omsBattles)
                .set({
                    sessionUrl: rawUrl,
                    sessionUrlUpdatedAt: new Date(),
                })
                .where(eq(schema.omsBattles.id, battleId))
                .returning();

            let judgeNotified = false;
            if (battle.judgeMemberId) {
                const [judgeMember] = await db
                    .select({ userId: schema.omsMembers.userId })
                    .from(schema.omsMembers)
                    .where(eq(schema.omsMembers.id, battle.judgeMemberId))
                    .limit(1);
                if (judgeMember?.userId) {
                    const challengerName =
                        participants.find((p) => p.id === memberAId)?.displayName ?? 'Challenger';
                    const hostName =
                        participants.find((p) => p.id === memberBId)?.displayName ?? 'Host';
                    await omsNotifier
                        .notifyJudgeBattleLinkPosted({
                            judgeUserId: judgeMember.userId,
                            challengerName,
                            hostName,
                            topic: battle.topic,
                            sessionUrl: rawUrl,
                            skipEmail: Boolean(battle.isClosedTest),
                        })
                        .catch((err) => {
                            console.error('Failed to notify anonymous judge of session link:', err);
                        });
                    judgeNotified = true;
                }
            }

            broadcastOmsUpdate('battle-session-link');
            return reply.send({ ok: true, sessionUrl: updated.sessionUrl, judgeNotified });
        }
    );

    // ─── Battle Format (Live Session vs. Submission) ──────────────────────────
    instance.patch<{ Params: { id: string } }>(
        '/api/oms/battles/:id/format',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });

            const body = (req.body || {}) as { battleFormat?: string };
            if (!isValidOmsBattleFormat(body.battleFormat)) {
                return reply
                    .code(400)
                    .send({ error: 'battleFormat must be "live_session" or "submission".' });
            }

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    status: schema.omsBattles.status,
                    seasonStatus: schema.omsSeasons.status,
                    challengerMemberId: schema.omsBattles.challengerMemberId,
                    hostMemberId: schema.omsBattles.hostMemberId,
                    judgeMemberId: schema.omsBattles.judgeMemberId,
                    pairingMemberAId: schema.omsPairings.memberAId,
                    pairingMemberBId: schema.omsPairings.memberBId,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
            if (isSeasonCompleted(battle.seasonStatus)) {
                return reply.code(400).send({ error: 'Season is completed. Battle format is locked.' });
            }
            if (battle.status !== 'scheduled') {
                return reply.code(400).send({ error: 'Battle is already finished.' });
            }

            const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId;
            const memberBId = battle.pairingMemberBId ?? battle.hostMemberId;
            const allowedMemberIds = [memberAId, memberBId, battle.judgeMemberId].filter(
                (id): id is number => typeof id === 'number'
            );
            const allowedMembers =
                allowedMemberIds.length > 0
                    ? await db
                          .select({ userId: schema.omsMembers.userId })
                          .from(schema.omsMembers)
                          .where(inArray(schema.omsMembers.id, allowedMemberIds))
                    : [];

            const isAuthorized =
                isOmsAdminUser(user) || allowedMembers.some((m) => m.userId === user.id);
            if (!isAuthorized) {
                return reply.code(403).send({
                    error: 'Only battle participants, the assigned judge, or an admin can change the battle format.',
                });
            }

            await db
                .update(schema.omsBattles)
                .set({ battleFormat: body.battleFormat })
                .where(eq(schema.omsBattles.id, battleId));

            broadcastOmsUpdate('battle-format-updated');
            return reply.send({ ok: true, battleFormat: body.battleFormat });
        }
    );

    // ─── Battle Participant Submissions (notifies anonymous judge privately) ──
    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/submission',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const user = getAuthUser(req);
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });

            const body = (req.body || {}) as {
                submissionUrl?: string;
                note?: string;
                side?: 'challenger' | 'host';
            };
            const rawUrl = typeof body.submissionUrl === 'string' ? body.submissionUrl.trim() : '';
            const validatedUrl = rawUrl ? validateHttpUrl(rawUrl) : null;
            if (!validatedUrl) {
                return reply
                    .code(400)
                    .send({ error: 'A valid http(s) submission URL is required.' });
            }
            const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    status: schema.omsBattles.status,
                    topic: schema.omsBattles.topic,
                    seasonStatus: schema.omsSeasons.status,
                    isClosedTest: schema.omsSeasons.isClosedTest,
                    challengerMemberId: schema.omsBattles.challengerMemberId,
                    hostMemberId: schema.omsBattles.hostMemberId,
                    judgeMemberId: schema.omsBattles.judgeMemberId,
                    challengerSubmissionUrl: schema.omsBattles.challengerSubmissionUrl,
                    hostSubmissionUrl: schema.omsBattles.hostSubmissionUrl,
                    pairingMemberAId: schema.omsPairings.memberAId,
                    pairingMemberBId: schema.omsPairings.memberBId,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
            if (isSeasonCompleted(battle.seasonStatus)) {
                return reply.code(400).send({ error: 'Season is completed. Submissions are locked.' });
            }
            if (battle.status !== 'scheduled') {
                return reply.code(400).send({ error: 'Battle is already finished.' });
            }

            const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId;
            const memberBId = battle.pairingMemberBId ?? battle.hostMemberId;
            const pIds = [memberAId, memberBId].filter((id): id is number => typeof id === 'number');
            const participants =
                pIds.length > 0
                    ? await db
                          .select({
                              id: schema.omsMembers.id,
                              userId: schema.omsMembers.userId,
                              displayName: schema.omsMembers.displayName,
                          })
                          .from(schema.omsMembers)
                          .where(inArray(schema.omsMembers.id, pIds))
                    : [];

            const challenger = participants.find((p) => p.id === memberAId);
            const host = participants.find((p) => p.id === memberBId);
            const isAdmin = isOmsAdminUser(user);

            let side: 'challenger' | 'host' | null = null;
            if (challenger?.userId === user.id) {
                side = 'challenger';
            } else if (host?.userId === user.id) {
                side = 'host';
            } else if (isAdmin && (body.side === 'challenger' || body.side === 'host')) {
                side = body.side;
            }

            if (!side) {
                return reply.code(403).send({
                    error: isAdmin
                        ? 'Specify side ("challenger" or "host") when submitting on behalf of a participant.'
                        : 'Only battle participants can submit an entry.',
                });
            }

            const now = new Date();
            const updatePatch =
                side === 'challenger'
                    ? {
                          battleFormat: 'submission' as const,
                          challengerSubmissionUrl: validatedUrl,
                          challengerSubmissionNote: note || null,
                          challengerSubmittedAt: now,
                      }
                    : {
                          battleFormat: 'submission' as const,
                          hostSubmissionUrl: validatedUrl,
                          hostSubmissionNote: note || null,
                          hostSubmittedAt: now,
                      };

            await db
                .update(schema.omsBattles)
                .set(updatePatch)
                .where(eq(schema.omsBattles.id, battleId));

            const bothSubmitted =
                side === 'challenger'
                    ? Boolean(battle.hostSubmissionUrl)
                    : Boolean(battle.challengerSubmissionUrl);

            let judgeNotified = false;
            if (battle.judgeMemberId) {
                const [judgeMember] = await db
                    .select({ userId: schema.omsMembers.userId })
                    .from(schema.omsMembers)
                    .where(eq(schema.omsMembers.id, battle.judgeMemberId))
                    .limit(1);
                if (judgeMember?.userId) {
                    const submittedByName =
                        side === 'challenger'
                            ? (challenger?.displayName ?? 'Challenger')
                            : (host?.displayName ?? 'Host');
                    await omsNotifier
                        .notifyJudgeBattleSubmission({
                            judgeUserId: judgeMember.userId,
                            challengerName: challenger?.displayName ?? 'Challenger',
                            hostName: host?.displayName ?? 'Host',
                            submittedByName,
                            submittedSide: side,
                            topic: battle.topic,
                            submissionUrl: validatedUrl,
                            note: note || null,
                            bothSubmitted,
                            skipEmail: Boolean(battle.isClosedTest),
                        })
                        .catch((err) => {
                            console.error('Failed to notify anonymous judge of submission:', err);
                        });
                    judgeNotified = true;
                }
            }

            broadcastOmsUpdate('battle-submission-posted');
            return reply.send({
                ok: true,
                side,
                submissionUrl: validatedUrl,
                note: note || null,
                submittedAt: now.toISOString(),
                bothSubmitted,
                judgeNotified,
            });
        }
    );

    // ─── Judging, Scores, Results & Forfeits ──────────────────────────────────
    const handleSubmitBattleScore = createSubmitBattleScoreHandler({
        findBattleContext: async (battleId) => {
            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    seasonId: schema.omsBattles.seasonId,
                    seasonStatus: schema.omsSeasons.status,
                    status: schema.omsBattles.status,
                    topic: schema.omsBattles.topic,
                    memberAId: schema.omsPairings.memberAId,
                    memberBId: schema.omsPairings.memberBId,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .innerJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);
            return battle ?? null;
        },
        listAssignedJudges: async (battleId) =>
            db
                .select({
                    judgeMemberId: schema.omsJudgeAssignments.judgeMemberId,
                    userId: schema.omsMembers.userId,
                    displayName: schema.omsMembers.displayName,
                })
                .from(schema.omsJudgeAssignments)
                .innerJoin(
                    schema.omsMembers,
                    eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                )
                .where(eq(schema.omsJudgeAssignments.battleId, battleId)),
        listBattleParticipants: async ([memberAId, memberBId]) =>
            db
                .select({
                    id: schema.omsMembers.id,
                    userId: schema.omsMembers.userId,
                    displayName: schema.omsMembers.displayName,
                })
                .from(schema.omsMembers)
                .where(inArray(schema.omsMembers.id, [memberAId, memberBId])),
        runTransaction: (fn) =>
            db.transaction((tx) =>
                fn({
                    lockBattle: async (battleId) => {
                        const [lockedBattle] = await tx
                            .select({ id: schema.omsBattles.id, status: schema.omsBattles.status })
                            .from(schema.omsBattles)
                            .where(eq(schema.omsBattles.id, battleId))
                            .for('update');
                        return lockedBattle ?? null;
                    },
                    upsertScore: async ({
                        battleId,
                        judgeMemberId,
                        memberAScore,
                        memberBScore,
                        feedback,
                    }) => {
                        await tx
                            .insert(schema.omsScores)
                            .values({
                                battleId,
                                judgeMemberId,
                                memberAScore,
                                memberBScore,
                                feedback,
                            })
                            .onConflictDoUpdate({
                                target: [schema.omsScores.battleId, schema.omsScores.judgeMemberId],
                                set: { memberAScore, memberBScore, feedback },
                            });
                    },
                    listBattleScores: async (battleId) => {
                        const rows = await tx
                            .select({
                                judgeMemberId: schema.omsScores.judgeMemberId,
                                memberAScore: schema.omsScores.memberAScore,
                                memberBScore: schema.omsScores.memberBScore,
                                feedback: schema.omsScores.feedback,
                            })
                            .from(schema.omsScores)
                            .where(eq(schema.omsScores.battleId, battleId));
                        return rows.map((row) => ({
                            ...row,
                            judgeMemberId: row.judgeMemberId ?? 0,
                        }));
                    },
                    finalizeBattle: async ({
                        battleId,
                        memberAAvgScore,
                        memberBAvgScore,
                        winnerMemberId,
                        completedAt,
                    }) => {
                        await tx
                            .update(schema.omsBattles)
                            .set({
                                status: 'completed',
                                memberAAvgScore,
                                memberBAvgScore,
                                winnerMemberId,
                                completedAt,
                            })
                            .where(eq(schema.omsBattles.id, battleId));
                    },
                    insertXpEntriesIdempotently: async (entries) => {
                        await tx.insert(schema.omsXpEntries).values(entries).onConflictDoNothing();
                    },
                })
            ),
        notifier: omsNotifier,
    });

    async function handleSubmitBattleScoreDispatch(
        req: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply
    ) {
        const battleId = parsePositiveIntId(req.params.id);
        if (!battleId) {
            return reply.code(400).send({ error: 'Invalid battle id.' });
        }

        const [meta] = await db
            .select({
                id: schema.omsBattles.id,
                seasonId: schema.omsBattles.seasonId,
                flowVersion: schema.omsSeasons.flowVersion,
                isClosedTest: schema.omsSeasons.isClosedTest,
                seasonStatus: schema.omsSeasons.status,
                status: schema.omsBattles.status,
                topic: schema.omsBattles.topic,
                challengerMemberId: schema.omsBattles.challengerMemberId,
                hostMemberId: schema.omsBattles.hostMemberId,
                judgeMemberId: schema.omsBattles.judgeMemberId,
            })
            .from(schema.omsBattles)
            .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
            .where(eq(schema.omsBattles.id, battleId))
            .limit(1);

        if (!meta || meta.flowVersion !== 2) {
            return handleSubmitBattleScore(req, reply);
        }

        // v2 winner-takes-all, single anonymous judge, irreversible scoring, zero instant judge XP.
        const user = getAuthUser(req);
        const isAdmin = isOmsAdminUser(user);
        if (isSeasonCompleted(meta.seasonStatus)) {
            return reply.code(400).send({ error: 'Season is completed. Scoring is locked.' });
        }
        if (meta.status !== 'scheduled') {
            return reply.code(409).send({ error: 'Battle is already scored. Points cannot be reversed.' });
        }
        if (!meta.challengerMemberId || !meta.hostMemberId) {
            return reply.code(400).send({ error: 'Battle is missing participant assignment.' });
        }
        if (!meta.judgeMemberId && !(meta.isClosedTest && isAdmin)) {
            return reply.code(400).send({ error: 'Battle is missing judge assignment.' });
        }

        const body = (req.body || {}) as {
            memberAScore?: number;
            memberBScore?: number;
            feedback?: string;
        };
        const memberAScore = Number(body.memberAScore);
        const memberBScore = Number(body.memberBScore);
        const feedback = typeof body.feedback === 'string' ? body.feedback.trim() : '';

        if (
            !Number.isInteger(memberAScore) ||
            memberAScore < 0 ||
            memberAScore > 100 ||
            !Number.isInteger(memberBScore) ||
            memberBScore < 0 ||
            memberBScore > 100
        ) {
            return reply.code(400).send({ error: 'Scores must be integers between 0 and 100.' });
        }
        if (memberAScore === memberBScore) {
            return reply
                .code(400)
                .send({ error: 'Winner-takes-all battle requires a clear winner (scores cannot tie).' });
        }
        if (!feedback) {
            return reply.code(400).send({ error: 'Short feedback is required.' });
        }

        const [judgeMember] = meta.judgeMemberId
            ? await db
                  .select({ id: schema.omsMembers.id, userId: schema.omsMembers.userId })
                  .from(schema.omsMembers)
                  .where(eq(schema.omsMembers.id, meta.judgeMemberId))
                  .limit(1)
            : [];

        const isAssignedJudge = Boolean(judgeMember && judgeMember.userId === user.id);
        if (
            !canAdminScoreV2BattleInClosedTest({
                isClosedTest: meta.isClosedTest,
                isAdmin,
                isAssignedJudge,
            })
        ) {
            return reply.code(403).send({ error: 'Only the assigned anonymous judge can score this battle.' });
        }

        const winnerMemberId =
            memberAScore > memberBScore ? meta.challengerMemberId : meta.hostMemberId;
        const votingWindow = computeBattlePeerVotingWindow();

        const txResult = await db.transaction(async (tx) => {
            const [locked] = await tx
                .select({ id: schema.omsBattles.id, status: schema.omsBattles.status })
                .from(schema.omsBattles)
                .where(eq(schema.omsBattles.id, battleId))
                .for('update');
            if (!locked || locked.status !== 'scheduled') {
                return { error: 'Battle is already scored. Points cannot be reversed.', statusCode: 409 as const };
            }

            await tx.insert(schema.omsScores).values({
                battleId,
                judgeMemberId: judgeMember?.id ?? null,
                memberAScore,
                memberBScore,
                feedback,
            });

            const now = new Date();
            await tx
                .update(schema.omsBattles)
                .set({
                    status: 'completed',
                    memberAAvgScore: memberAScore,
                    memberBAvgScore: memberBScore,
                    winnerMemberId,
                    completedAt: now,
                    verificationStatus: 'verified',
                    verifiedAt: now,
                    peerVotingOpensAt: votingWindow.opensAt,
                    peerVotingClosesAt: votingWindow.closesAt,
                })
                .where(eq(schema.omsBattles.id, battleId));

            const participants = await tx
                .select({
                    id: schema.omsMembers.id,
                    userId: schema.omsMembers.userId,
                    displayName: schema.omsMembers.displayName,
                })
                .from(schema.omsMembers)
                .where(inArray(schema.omsMembers.id, [meta.challengerMemberId!, meta.hostMemberId!]));

            const winnerMember = participants.find((p) => p.id === winnerMemberId);
            const xpEntries = planV2BattleWinnerXp({
                battleId,
                seasonId: meta.seasonId,
                winnerUserId: winnerMember?.userId,
            });
            if (xpEntries.length > 0) {
                await tx.insert(schema.omsXpEntries).values(xpEntries).onConflictDoNothing();
            }

            return { ok: true as const, participants, winnerMember };
        });

        if ('error' in txResult) {
            return reply.code(txResult.statusCode ?? 400).send({ error: txResult.error });
        }

        const challenger = txResult.participants.find((p) => p.id === meta.challengerMemberId);
        const host = txResult.participants.find((p) => p.id === meta.hostMemberId);
        await omsNotifier
            .notifyBattleScored({
                topic: meta.topic,
                memberAName: challenger?.displayName ?? 'Challenger',
                memberBName: host?.displayName ?? 'Host',
                memberAAvgScore: memberAScore,
                memberBAvgScore: memberBScore,
                winnerName: txResult.winnerMember?.displayName ?? null,
                isTie: false,
                feedbackItems: [{ judgeName: 'Anonymous Judge', feedback }],
                participantUserIds: txResult.participants.map((p) => p.userId),
                skipEmail: Boolean(meta.isClosedTest),
            })
            .catch(() => {});

        broadcastOmsUpdate('battle-scored');
        return reply.send({
            ok: true,
            finalized: true,
            memberAAvgScore: memberAScore,
            memberBAvgScore: memberBScore,
            winnerMemberId,
            isTie: false,
            peerVotingOpensAt: votingWindow.opensAt.toISOString(),
            peerVotingClosesAt: votingWindow.closesAt.toISOString(),
        });
    }

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/scores',
        { preHandler: requireAuth },
        handleSubmitBattleScoreDispatch
    );
    // Legacy singular alias kept so older clients keep working.
    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/score',
        { preHandler: requireAuth },
        handleSubmitBattleScoreDispatch
    );

    // ─── Option 1: 10 XP Split-Budget Peer Battle Voting (48h, irreversible) ─
    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/vote',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });
            const user = getAuthUser(req);

            const body = (req.body || {}) as {
                memberAPoints?: number;
                memberBPoints?: number;
                note?: string;
                voterMemberId?: number;
            };
            const splitCheck = validateBattlePeerVoteSplit(
                body.memberAPoints,
                body.memberBPoints
            );
            if (!splitCheck.ok) {
                return reply.code(400).send({ error: splitCheck.error });
            }
            const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';

            const [battle] = await db
                .select({
                    id: schema.omsBattles.id,
                    seasonId: schema.omsBattles.seasonId,
                    flowVersion: schema.omsSeasons.flowVersion,
                    isClosedTest: schema.omsSeasons.isClosedTest,
                    status: schema.omsBattles.status,
                    challengerMemberId: schema.omsBattles.challengerMemberId,
                    hostMemberId: schema.omsBattles.hostMemberId,
                    peerVotingOpensAt: schema.omsBattles.peerVotingOpensAt,
                    peerVotingClosesAt: schema.omsBattles.peerVotingClosesAt,
                    peerVotesFinalizedAt: schema.omsBattles.peerVotesFinalizedAt,
                    pairingMemberAId: schema.omsPairings.memberAId,
                    pairingMemberBId: schema.omsPairings.memberBId,
                })
                .from(schema.omsBattles)
                .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
                .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
                .where(eq(schema.omsBattles.id, battleId))
                .limit(1);

            if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
            if (battle.flowVersion !== 2) {
                return reply
                    .code(400)
                    .send({ error: 'Peer battle voting is only available on v2 seasons.' });
            }
            if (battle.status !== 'completed' || !battle.peerVotingOpensAt) {
                return reply
                    .code(400)
                    .send({ error: 'Peer voting opens once the battle is scored.' });
            }
            if (battle.peerVotesFinalizedAt) {
                return reply
                    .code(409)
                    .send({ error: 'Peer voting has already been finalized for this battle.' });
            }
            if (battle.peerVotingClosesAt && battle.peerVotingClosesAt.getTime() <= Date.now()) {
                await finalizeBattlePeerVotesById(battleId, { force: false }).catch(() => {});
                return reply
                    .code(409)
                    .send({ error: 'The 48-hour peer voting window has closed.' });
            }

            const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId ?? 0;
            const memberBId = battle.pairingMemberBId ?? battle.hostMemberId ?? 0;
            const isAdmin = isOmsAdminUser(user);

            let voterMemberId: number | null = null;
            if (
                battle.isClosedTest &&
                isAdmin &&
                typeof body.voterMemberId === 'number' &&
                Number.isInteger(body.voterMemberId) &&
                body.voterMemberId > 0
            ) {
                const [proxyVoter] = await db
                    .select({ id: schema.omsMembers.id })
                    .from(schema.omsMembers)
                    .where(
                        and(
                            eq(schema.omsMembers.seasonId, battle.seasonId),
                            eq(schema.omsMembers.id, body.voterMemberId)
                        )
                    )
                    .limit(1);
                if (!proxyVoter) {
                    return reply.code(404).send({ error: 'Selected tester member not found in season.' });
                }
                voterMemberId = proxyVoter.id;
            } else {
                const [voterMember] = await db
                    .select({ id: schema.omsMembers.id })
                    .from(schema.omsMembers)
                    .where(
                        and(
                            eq(schema.omsMembers.seasonId, battle.seasonId),
                            eq(schema.omsMembers.userId, user.id)
                        )
                    )
                    .limit(1);
                voterMemberId = voterMember?.id ?? null;
            }

            if (!voterMemberId) {
                return reply
                    .code(403)
                    .send({ error: 'Only seated season members can cast peer votes.' });
            }
            if (voterMemberId === memberAId || voterMemberId === memberBId) {
                return reply
                    .code(403)
                    .send({ error: 'Battle participants cannot vote on their own battle.' });
            }

            const inserted = await db
                .insert(schema.omsBattleVotes)
                .values({
                    battleId,
                    voterMemberId,
                    memberAPoints: splitCheck.memberAPoints,
                    memberBPoints: splitCheck.memberBPoints,
                    note: note || null,
                })
                .onConflictDoNothing()
                .returning({ id: schema.omsBattleVotes.id });

            if (inserted.length === 0) {
                return reply.code(409).send({
                    error: 'You have already voted on this battle. Votes are irreversible.',
                });
            }

            broadcastOmsUpdate('battle-peer-vote');
            return reply.send({
                ok: true,
                memberAPoints: splitCheck.memberAPoints,
                memberBPoints: splitCheck.memberBPoints,
            });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/votes/finalize',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const battleId = parsePositiveIntId(req.params.id);
            if (!battleId) return reply.code(400).send({ error: 'Invalid battle id.' });
            const user = getAuthUser(req);
            const result = await finalizeBattlePeerVotesById(battleId, {
                force: isOmsAdminUser(user),
            });
            if ('error' in result) {
                return reply.code(result.statusCode).send({ error: result.error });
            }
            broadcastOmsUpdate('battle-peer-votes-finalized');
            return reply.send(result);
        }
    );

    // ─── Stage 2: Open Sessions (48h anonymous 0–20 XP voting, irreversible) ─
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/open-sessions',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) return reply.code(400).send({ error: 'Invalid season id.' });
            const user = getAuthUser(req);

            const body = (req.body || {}) as {
                memberId?: number;
                topic?: string;
                focusId?: string | null;
                subNicheId?: string | null;
                scheduledAt?: string | null;
                resourceUrl?: string | null;
            };

            const [season] = await db
                .select({ isClosedTest: schema.omsSeasons.isClosedTest })
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, seasonId))
                .limit(1);

            let member: { id: number } | undefined;
            if (
                season?.isClosedTest &&
                isOmsAdminUser(user) &&
                body.memberId !== undefined &&
                Number.isInteger(Number(body.memberId)) &&
                Number(body.memberId) > 0
            ) {
                [member] = await db
                    .select({ id: schema.omsMembers.id })
                    .from(schema.omsMembers)
                    .where(
                        and(
                            eq(schema.omsMembers.seasonId, seasonId),
                            eq(schema.omsMembers.id, Number(body.memberId))
                        )
                    )
                    .limit(1);
            } else {
                [member] = await db
                    .select({ id: schema.omsMembers.id })
                    .from(schema.omsMembers)
                    .where(
                        and(
                            eq(schema.omsMembers.seasonId, seasonId),
                            eq(schema.omsMembers.userId, user.id)
                        )
                    )
                    .limit(1);
            }
            if (!member) {
                return reply.code(403).send({ error: 'Only Season members can create an Open Session.' });
            }
            const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 160) : '';
            if (!topic) {
                return reply.code(400).send({ error: 'Open Session topic is required.' });
            }
            const parsedDate = parseOptionalDate(body.scheduledAt);
            if (parsedDate === 'invalid') {
                return reply.code(400).send({ error: 'Invalid scheduledAt date.' });
            }
            let resourceUrl: string | null = null;
            if (typeof body.resourceUrl === 'string' && body.resourceUrl.trim()) {
                const valid = validateHttpUrl(body.resourceUrl.trim());
                if (!valid) {
                    return reply.code(400).send({ error: 'Invalid resource URL.' });
                }
                resourceUrl = valid;
            }

            const [existing] = await db
                .select()
                .from(schema.omsOpenSessions)
                .where(
                    and(
                        eq(schema.omsOpenSessions.seasonId, seasonId),
                        eq(schema.omsOpenSessions.memberId, member.id)
                    )
                )
                .limit(1);

            if (existing && existing.status !== 'planned') {
                return reply
                    .code(409)
                    .send({ error: 'Cannot edit an Open Session once voting has started or finished.' });
            }

            const [session] = existing
                ? await db
                      .update(schema.omsOpenSessions)
                      .set({
                          topic,
                          focusId: body.focusId ?? null,
                          subNicheId: body.subNicheId ?? null,
                          scheduledAt: parsedDate,
                          resourceUrl,
                      })
                      .where(eq(schema.omsOpenSessions.id, existing.id))
                      .returning()
                : await db
                      .insert(schema.omsOpenSessions)
                      .values({
                          seasonId,
                          memberId: member.id,
                          topic,
                          focusId: body.focusId ?? null,
                          subNicheId: body.subNicheId ?? null,
                          scheduledAt: parsedDate,
                          resourceUrl,
                          status: 'planned',
                          maxPointsPerVoter: OMS_V2_XP_OPEN_SESSION_MAX_PER_VOTER,
                      })
                      .returning();

            broadcastOmsUpdate('open-session-saved');
            return reply.send({ ok: true, session });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/open-sessions/:id/end',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const sessionId = parsePositiveIntId(req.params.id);
            if (!sessionId) return reply.code(400).send({ error: 'Invalid open session id.' });
            const user = getAuthUser(req);

            const [session] = await db
                .select({
                    id: schema.omsOpenSessions.id,
                    status: schema.omsOpenSessions.status,
                    presenterUserId: schema.omsMembers.userId,
                })
                .from(schema.omsOpenSessions)
                .innerJoin(schema.omsMembers, eq(schema.omsOpenSessions.memberId, schema.omsMembers.id))
                .where(eq(schema.omsOpenSessions.id, sessionId))
                .limit(1);

            if (!session) return reply.code(404).send({ error: 'Open session not found.' });
            if (session.presenterUserId !== user.id && !isOmsAdminUser(user)) {
                return reply.code(403).send({ error: 'Only the presenter or an admin can end this session.' });
            }
            if (session.status !== 'planned') {
                return reply.code(409).send({ error: 'Voting has already started or completed for this session.' });
            }

            const votingOpensAt = new Date();
            const votingClosesAt = new Date(
                votingOpensAt.getTime() + OMS_V2_OPEN_SESSION_VOTING_HOURS * 60 * 60 * 1000
            );
            const [updated] = await db
                .update(schema.omsOpenSessions)
                .set({
                    status: 'voting',
                    votingOpensAt,
                    votingClosesAt,
                })
                .where(eq(schema.omsOpenSessions.id, sessionId))
                .returning();

            broadcastOmsUpdate('open-session-voting-opened');
            return reply.send({ ok: true, session: updated });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/open-sessions/:id/vote',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const sessionId = parsePositiveIntId(req.params.id);
            if (!sessionId) return reply.code(400).send({ error: 'Invalid open session id.' });
            const user = getAuthUser(req);

            const [session] = await db
                .select()
                .from(schema.omsOpenSessions)
                .where(eq(schema.omsOpenSessions.id, sessionId))
                .limit(1);

            if (!session) return reply.code(404).send({ error: 'Open session not found.' });
            if (session.status !== 'voting') {
                return reply.code(409).send({ error: 'This Open Session is not open for voting.' });
            }
            if (session.votingClosesAt && session.votingClosesAt.getTime() <= Date.now()) {
                await finalizeOpenSessionById(sessionId, { force: false });
                return reply.code(409).send({ error: 'The 48-hour voting window has closed.' });
            }

            const [season] = await db
                .select({ isClosedTest: schema.omsSeasons.isClosedTest })
                .from(schema.omsSeasons)
                .where(eq(schema.omsSeasons.id, session.seasonId))
                .limit(1);

            let [voter] = await db
                .select({ id: schema.omsMembers.id })
                .from(schema.omsMembers)
                .where(
                    and(
                        eq(schema.omsMembers.seasonId, session.seasonId),
                        eq(schema.omsMembers.userId, user.id)
                    )
                )
                .limit(1);

            if (
                (!voter || voter.id === session.memberId) &&
                season?.isClosedTest &&
                isOmsAdminUser(user)
            ) {
                const existingVotes = await db
                    .select({ voterMemberId: schema.omsOpenSessionVotes.voterMemberId })
                    .from(schema.omsOpenSessionVotes)
                    .where(eq(schema.omsOpenSessionVotes.openSessionId, sessionId));
                const votedIds = new Set(existingVotes.map((v) => v.voterMemberId));
                const seatedMembers = await db
                    .select({ id: schema.omsMembers.id })
                    .from(schema.omsMembers)
                    .where(eq(schema.omsMembers.seasonId, session.seasonId))
                    .orderBy(asc(schema.omsMembers.id));
                const proxyVoter = seatedMembers.find(
                    (m) => m.id !== session.memberId && !votedIds.has(m.id)
                );
                if (!proxyVoter) {
                    return reply.code(409).send({
                        error: 'All seated test members have already voted on this Open Session.',
                    });
                }
                voter = proxyVoter;
            }

            if (!voter) {
                return reply.code(403).send({ error: 'Only Season members can award Open Session points.' });
            }
            if (voter.id === session.memberId) {
                return reply.code(403).send({ error: 'You cannot award points to your own Open Session.' });
            }

            const body = (req.body || {}) as { points?: number; note?: string };
            const points = Number(body.points);
            const maxPts = session.maxPointsPerVoter || OMS_V2_XP_OPEN_SESSION_MAX_PER_VOTER;
            if (!Number.isInteger(points) || points < 0 || points > maxPts) {
                return reply
                    .code(400)
                    .send({ error: `Points must be an integer between 0 and ${maxPts}.` });
            }
            const note =
                typeof body.note === 'string' && body.note.trim()
                    ? body.note.trim().slice(0, 300)
                    : null;

            const [existingVote] = await db
                .select({ id: schema.omsOpenSessionVotes.id })
                .from(schema.omsOpenSessionVotes)
                .where(
                    and(
                        eq(schema.omsOpenSessionVotes.openSessionId, sessionId),
                        eq(schema.omsOpenSessionVotes.voterMemberId, voter.id)
                    )
                )
                .limit(1);
            if (existingVote) {
                return reply
                    .code(409)
                    .send({ error: 'You have already submitted points for this session and they cannot be reversed.' });
            }

            await db.insert(schema.omsOpenSessionVotes).values({
                openSessionId: sessionId,
                voterMemberId: voter.id,
                points,
                note,
            });

            broadcastOmsUpdate('open-session-voted');
            return reply.send({ ok: true, points });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/open-sessions/:id/finalize',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const sessionId = parsePositiveIntId(req.params.id);
            if (!sessionId) return reply.code(400).send({ error: 'Invalid open session id.' });
            const user = getAuthUser(req);
            const result = await finalizeOpenSessionById(sessionId, {
                force: isOmsAdminUser(user),
            });
            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }
            broadcastOmsUpdate('open-session-finalized');
            return reply.send(result);
        }
    );

    // ─── Stage 3: Open Dialogues (no judge, flat +100 XP, irreversible) ───────
    instance.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/open-dialogues/pair',
        { preHandler: requireAdmin },
        async (req, reply) => {
            const seasonId = parsePositiveIntId(req.params.id);
            if (!seasonId) return reply.code(400).send({ error: 'Invalid season id.' });

            const existing = await db
                .select({ id: schema.omsOpenDialogues.id })
                .from(schema.omsOpenDialogues)
                .where(eq(schema.omsOpenDialogues.seasonId, seasonId))
                .limit(1);
            if (existing.length > 0) {
                return reply.code(409).send({ error: 'Open Dialogues have already been paired for this season.' });
            }

            const members = await db
                .select({ id: schema.omsMembers.id })
                .from(schema.omsMembers)
                .where(eq(schema.omsMembers.seasonId, seasonId))
                .orderBy(asc(schema.omsMembers.id));
            if (members.length < 2) {
                return reply.code(400).send({ error: 'At least 2 members are required to pair Open Dialogues.' });
            }

            const battles = await db
                .select({
                    cId: schema.omsBattles.challengerMemberId,
                    hId: schema.omsBattles.hostMemberId,
                })
                .from(schema.omsBattles)
                .where(eq(schema.omsBattles.seasonId, seasonId));

            const pairCounts = new Map<string, number>();
            for (const b of battles) {
                if (!b.cId || !b.hId) continue;
                const key = b.cId < b.hId ? `${b.cId}:${b.hId}` : `${b.hId}:${b.cId}`;
                pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
            }

            const groups = generateOpenDialogueGroups(
                members.map((m) => m.id),
                pairCounts
            );

            await db.transaction(async (tx) => {
                for (const memberIds of groups) {
                    const [dialogue] = await tx
                        .insert(schema.omsOpenDialogues)
                        .values({ seasonId, status: 'paired' })
                        .returning();
                    await tx.insert(schema.omsOpenDialogueParticipants).values(
                        memberIds.map((memberId) => ({
                            dialogueId: dialogue.id,
                            memberId,
                        }))
                    );
                }
            });

            broadcastOmsUpdate('open-dialogues-paired');
            return reply.send({ ok: true, groupsCreated: groups.length });
        }
    );

    instance.post<{ Params: { id: string } }>(
        '/api/oms/open-dialogues/:id/complete',
        { preHandler: requireOmsAccess },
        async (req, reply) => {
            const dialogueId = parsePositiveIntId(req.params.id);
            if (!dialogueId) return reply.code(400).send({ error: 'Invalid open dialogue id.' });
            const user = getAuthUser(req);

            const body = (req.body || {}) as { title?: string; discussionUrl?: string };
            const title = typeof body.title === 'string' ? body.title.trim().slice(0, 160) : '';
            const discussionUrl =
                typeof body.discussionUrl === 'string' ? body.discussionUrl.trim() : '';
            if (!title) {
                return reply.code(400).send({ error: 'Discussion title is required.' });
            }
            const validUrl = validateHttpUrl(discussionUrl);
            if (!validUrl) {
                return reply
                    .code(400)
                    .send({ error: 'A valid http(s) discussion link is required.' });
            }

            const result = await db.transaction(async (tx) => {
                const [dialogue] = await tx
                    .select()
                    .from(schema.omsOpenDialogues)
                    .where(eq(schema.omsOpenDialogues.id, dialogueId))
                    .for('update');

                if (!dialogue) return { error: 'Open dialogue not found.', statusCode: 404 as const };
                if (dialogue.status === 'completed' || dialogue.status === 'verified') {
                    return {
                        error: 'This Open Dialogue is already completed. Points cannot be reversed.',
                        statusCode: 409 as const,
                    };
                }

                const participants = await tx
                    .select({
                        memberId: schema.omsMembers.id,
                        userId: schema.omsMembers.userId,
                    })
                    .from(schema.omsOpenDialogueParticipants)
                    .innerJoin(
                        schema.omsMembers,
                        eq(schema.omsOpenDialogueParticipants.memberId, schema.omsMembers.id)
                    )
                    .where(eq(schema.omsOpenDialogueParticipants.dialogueId, dialogueId));

                const isParticipant = participants.some((p) => p.userId === user.id);
                if (!isParticipant && !isOmsAdminUser(user)) {
                    return {
                        error: 'Only participants or an admin can submit this Open Dialogue.',
                        statusCode: 403 as const,
                    };
                }

                const [updated] = await tx
                    .update(schema.omsOpenDialogues)
                    .set({
                        title,
                        discussionUrl,
                        status: 'completed',
                        verifiedAt: new Date(),
                    })
                    .where(eq(schema.omsOpenDialogues.id, dialogueId))
                    .returning();

                const xpEntries = planV2OpenDialogueXp({
                    openDialogueId: dialogueId,
                    seasonId: dialogue.seasonId,
                    participantUserIds: participants.map((p) => p.userId),
                });
                if (xpEntries.length > 0) {
                    await tx.insert(schema.omsXpEntries).values(xpEntries).onConflictDoNothing();
                }

                return { ok: true as const, dialogue: updated, awardedCount: xpEntries.length };
            });

            if ('error' in result) {
                return reply.code(result.statusCode ?? 400).send({ error: result.error });
            }

            broadcastOmsUpdate('open-dialogue-completed');
            return reply.send(result);
        }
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
                flowVersion: schema.omsSeasons.flowVersion,
                isClosedTest: schema.omsSeasons.isClosedTest,
                status: schema.omsBattles.status,
                topic: schema.omsBattles.topic,
                challengerMemberId: schema.omsBattles.challengerMemberId,
                hostMemberId: schema.omsBattles.hostMemberId,
                judgeMemberId: schema.omsBattles.judgeMemberId,
                pairingMemberAId: schema.omsPairings.memberAId,
                pairingMemberBId: schema.omsPairings.memberBId,
            })
            .from(schema.omsBattles)
            .innerJoin(schema.omsSeasons, eq(schema.omsBattles.seasonId, schema.omsSeasons.id))
            .leftJoin(schema.omsPairings, eq(schema.omsBattles.pairingId, schema.omsPairings.id))
            .where(eq(schema.omsBattles.id, battleId))
            .limit(1);

        if (!battle) return reply.code(404).send({ error: 'Battle not found.' });
        if (isSeasonCompleted(battle.seasonStatus)) {
            return reply.code(400).send({ error: 'Season is completed. Further forfeits are locked.' });
        }
        const stateError = getBattleForfeitStateError(battle.status);
        if (stateError) return reply.code(400).send({ error: stateError });

        const memberAId = battle.pairingMemberAId ?? battle.challengerMemberId;
        const memberBId = battle.pairingMemberBId ?? battle.hostMemberId;
        if (!memberAId || !memberBId) {
            return reply.code(400).send({ error: 'Battle is missing participant assignments.' });
        }

        const [legacyJudges, v2JudgeRows] = await Promise.all([
            db
                .select({ userId: schema.omsMembers.userId })
                .from(schema.omsJudgeAssignments)
                .innerJoin(
                    schema.omsMembers,
                    eq(schema.omsJudgeAssignments.judgeMemberId, schema.omsMembers.id)
                )
                .where(eq(schema.omsJudgeAssignments.battleId, battleId)),
            battle.judgeMemberId
                ? db
                      .select({ userId: schema.omsMembers.userId })
                      .from(schema.omsMembers)
                      .where(eq(schema.omsMembers.id, battle.judgeMemberId))
                : Promise.resolve([]),
        ]);

        const isJudge = [...legacyJudges, ...v2JudgeRows].some((j) => j.userId === user.id);
        if (!isJudge && !isOmsAdminUser(user)) {
            return reply
                .code(403)
                .send({ error: 'Only an assigned judge or admin can record a forfeit.' });
        }

        const outcome = resolveForfeitOutcome(memberAId, memberBId, body.forfeitMemberId);
        if (!outcome.ok) {
            return reply.code(400).send({ error: outcome.error });
        }

        const participants = await db
            .select({
                id: schema.omsMembers.id,
                userId: schema.omsMembers.userId,
                displayName: schema.omsMembers.displayName,
            })
            .from(schema.omsMembers)
            .where(inArray(schema.omsMembers.id, [memberAId, memberBId]));
        const participantById = new Map(participants.map((p) => [p.id, p]));
        const winnerMember = participantById.get(outcome.winnerMemberId);
        const forfeitedMember = participantById.get(outcome.forfeitedByMemberId);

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
                    ...(battle.flowVersion === 2
                        ? { verificationStatus: 'verified', verifiedAt: new Date() }
                        : {}),
                })
                .where(eq(schema.omsBattles.id, battleId));

            const xpEntries =
                battle.flowVersion === 2
                    ? planV2BattleWinnerXp({
                          battleId,
                          seasonId: battle.seasonId,
                          winnerUserId: winnerMember?.userId,
                      })
                    : planForfeitBattleXp({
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

        try {
            const memberA = participantById.get(memberAId);
            const memberB = participantById.get(memberBId);
            await omsNotifier.notifyBattleForfeit({
                topic: battle.topic,
                memberAName: memberA?.displayName ?? 'Challenger A',
                memberBName: memberB?.displayName ?? 'Challenger B',
                winnerName: winnerMember?.displayName ?? null,
                forfeitedByName: forfeitedMember?.displayName ?? null,
                participantUserIds: participants.map((p) => p.userId),
                skipEmail: Boolean(battle.isClosedTest),
            });
        } catch (err) {
            console.error('Failed to send battle forfeit notifications:', err);
        }

        broadcastOmsUpdate('battle-forfeit');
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

            if (input.recordingUrl) {
                const safeRecordingUrl = validateHttpUrl(input.recordingUrl);
                if (!safeRecordingUrl) {
                    return reply.code(400).send({ error: 'Invalid recording URL. Must use http:// or https://.' });
                }
                input.recordingUrl = safeRecordingUrl;
            }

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
        const [balance, rawEntries] = await Promise.all([
            getUserXpBalance(user.id),
            db
                .select()
                .from(schema.omsXpEntries)
                .where(
                    and(
                        eq(schema.omsXpEntries.userId, user.id),
                        nonOrphanedXpCondition()
                    )
                )
                .orderBy(desc(schema.omsXpEntries.createdAt))
                .limit(50),
        ]);

        const referencedSeasonIds = Array.from(
            new Set(
                rawEntries
                    .map((e) => e.seasonId)
                    .filter((id): id is number => typeof id === 'number')
            )
        );

        const [seasonMetaRows, seasonBattleRows] =
            referencedSeasonIds.length > 0
                ? await Promise.all([
                      db
                          .select({
                              id: schema.omsSeasons.id,
                              flowVersion: schema.omsSeasons.flowVersion,
                              status: schema.omsSeasons.status,
                          })
                          .from(schema.omsSeasons)
                          .where(inArray(schema.omsSeasons.id, referencedSeasonIds)),
                      db
                          .select({
                              id: schema.omsBattles.id,
                              seasonId: schema.omsBattles.seasonId,
                          })
                          .from(schema.omsBattles)
                          .where(inArray(schema.omsBattles.seasonId, referencedSeasonIds))
                          .orderBy(asc(schema.omsBattles.id)),
                  ])
                : [[], []];

        const seasonMetaById = new Map(seasonMetaRows.map((s) => [s.id, s]));
        const battleNumberById = buildPerSeasonBattleNumberMap(seasonBattleRows);

        const entries = rawEntries
            .filter((entry) => {
                if (entry.reason !== 'battle_judge' || !entry.seasonId) return true;
                const meta = seasonMetaById.get(entry.seasonId);
                if (meta && meta.flowVersion === 2 && meta.status !== 'completed') {
                    return false;
                }
                return true;
            })
            .map((entry) => ({
                ...entry,
                battleNumber:
                    entry.battleId != null ? (battleNumberById.get(entry.battleId) ?? null) : null,
            }));

        return reply.send({ balance, entries });
    }

    instance.get('/api/oms/me/xp', { preHandler: requireOmsAccess }, handleGetMyXp);
    // Documented #147 contract path; /api/oms/me/xp is kept for existing clients.
    instance.get('/api/oms/xp/me', { preHandler: requireOmsAccess }, handleGetMyXp);

    instance.get('/api/oms/rewards', { preHandler: requireOmsAccess }, async (req, reply) => {
        await ensureOmsRewardsSeeded();
        const currentUser = getAuthUser(req);

        const [rawItems, prizesFinalized, xpBalance, pendingXp, myRedemptions, adminRedemptions] = await Promise.all([
            db
                .select()
                .from(schema.omsRewardItems)
                .orderBy(asc(schema.omsRewardItems.sortOrder)),
            getPrizesFinalizedSetting(),
            currentUser ? getUserXpBalance(currentUser.id) : Promise.resolve(0),
            currentUser ? getUserPendingRedemptionXp(currentUser.id) : Promise.resolve(0),
            currentUser
                ? db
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
                : Promise.resolve([]),
            isOmsAdminUser(currentUser)
                ? db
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
                      .limit(100)
                : Promise.resolve([]),
        ]);

        const items = rawItems.map((item) => {
            const pos = resolveRewardPosition(item);
            return {
                ...item,
                positionMin: item.positionMin ?? pos.positionMin,
                positionMax: item.positionMin ? item.positionMax : pos.positionMax,
                positionLabel: item.positionLabel ?? pos.positionLabel,
            };
        });

        return reply.send({
            items,
            prizesFinalized,
            currentUser: currentUser
                ? {
                      id: currentUser.id,
                      name: currentUser.name,
                      role: currentUser.role,
                      isOmsAdmin: isOmsAdminUser(currentUser),
                      xpBalance,
                      pendingXp,
                      availableXp: computeAvailableXp(xpBalance, pendingXp),
                  }
                : null,
            myRedemptions,
            adminRedemptions,
        });
    });

    instance.patch('/api/oms/prizes/status', { preHandler: requireAdmin }, async (req, reply) => {
        const body = (req.body || {}) as { prizesFinalized?: unknown };
        const prizesFinalized = Boolean(body.prizesFinalized);
        await db.execute(sql`
            INSERT INTO evergreeners.oms_settings (key, bool_value, updated_at)
            VALUES ('prizes_finalized', ${prizesFinalized}, NOW())
            ON CONFLICT (key) DO UPDATE
            SET bool_value = ${prizesFinalized}, updated_at = NOW()
        `);
        prizesFinalizedCache = prizesFinalized;
        broadcastOmsUpdate('prizes-status');
        return reply.send({ ok: true, prizesFinalized });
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
                positionMin: input.positionMin ?? null,
                positionMax: input.positionMax ?? null,
                positionLabel: input.positionLabel ?? null,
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

    const rewardRedemptionRepo: RewardRedemptionRepo = {
        ensureRewardsSeeded: ensureOmsRewardsSeeded,
        findRewardName: async (rewardId) => {
            const [item] = await db
                .select({ name: schema.omsRewardItems.name })
                .from(schema.omsRewardItems)
                .where(eq(schema.omsRewardItems.id, rewardId))
                .limit(1);
            return item?.name ?? null;
        },
        runTransaction: (fn) =>
            db.transaction((tx) =>
                fn({
                    lockUser: async (userId) => {
                        await tx
                            .select({ id: schema.users.id })
                            .from(schema.users)
                            .where(eq(schema.users.id, userId))
                            .for('update');
                    },
                    findRewardItem: async (rewardId) => {
                        const [item] = await tx
                            .select({
                                id: schema.omsRewardItems.id,
                                name: schema.omsRewardItems.name,
                                availability: schema.omsRewardItems.availability,
                                pointsCost: schema.omsRewardItems.pointsCost,
                            })
                            .from(schema.omsRewardItems)
                            .where(eq(schema.omsRewardItems.id, rewardId))
                            .limit(1);
                        return item ?? null;
                    },
                    getUserXpBalance: async (userId) => {
                        const [balRow] = await tx
                            .select({
                                total: sql<number>`COALESCE(SUM(${schema.omsXpEntries.amount}), 0)::int`,
                            })
                            .from(schema.omsXpEntries)
                            .where(
                                and(
                                    eq(schema.omsXpEntries.userId, userId),
                                    nonOrphanedXpCondition()
                                )
                            );
                        return Number(balRow?.total ?? 0);
                    },
                    getUserPendingRedemptionXp: async (userId) => {
                        const [pendingRow] = await tx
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
                        return Number(pendingRow?.total ?? 0);
                    },
                    insertRedemptionRequest: async (input) => {
                        const [redemption] = await tx
                            .insert(schema.omsRedemptionRequests)
                            .values(input)
                            .returning();
                        return redemption;
                    },
                    lockRedemption: async (redemptionId) => {
                        const [redemption] = await tx
                            .select()
                            .from(schema.omsRedemptionRequests)
                            .where(eq(schema.omsRedemptionRequests.id, redemptionId))
                            .for('update');
                        return redemption ?? null;
                    },
                    insertRedemptionXpDeductionIdempotently: async (entry) => {
                        await tx
                            .insert(schema.omsXpEntries)
                            .values(entry)
                            .onConflictDoNothing();
                    },
                    updateRedemptionDecision: async ({
                        redemptionId,
                        status,
                        reviewedBy,
                        reviewedAt,
                        note,
                    }) => {
                        const [updated] = await tx
                            .update(schema.omsRedemptionRequests)
                            .set({
                                status,
                                reviewedBy,
                                reviewedAt,
                                ...(note ? { note } : {}),
                            })
                            .where(eq(schema.omsRedemptionRequests.id, redemptionId))
                            .returning();
                        return updated;
                    },
                })
            ),
        notifier: omsNotifier,
    };

    const handleRequestRewardRedemption = createRequestRewardRedemptionHandler(rewardRedemptionRepo);
    const handleReviewRedemption = createReviewRedemptionHandler(rewardRedemptionRepo);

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
        handleReviewRedemption
    );
}

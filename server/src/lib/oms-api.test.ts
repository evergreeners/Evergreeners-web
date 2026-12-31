import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {
    createOmsPreHandlers,
    getRequestAuthUser,
    type OmsAuthUser,
} from './oms-access.js';
import {
    createAddSeasonMemberHandler,
    createRemoveSeasonMemberHandler,
    createRequestRewardRedemptionHandler,
    createReviewRedemptionHandler,
    createSubmitBattleScoreHandler,
    type BattleScoreRecord,
    type RedemptionRequestRecord,
    type RewardRedemptionRepo,
} from './oms-api-handlers.js';
import { computeAvailableXp } from './oms-rewards.js';
import type { OmsXpLedgerDraft } from './oms-xp.js';

interface TestXpRow {
    userId: string;
    amount: number;
    reason: string;
    battleId?: number | null;
    episodeId?: number | null;
    redemptionId?: number | null;
    idempotencyKey: string;
}

function createInMemoryOmsApp() {
    const users = new Map<string, OmsAuthUser>([
        [
            'admin-1',
            {
                id: 'admin-1',
                name: 'Admin User',
                email: 'admin@evergreeners.dev',
                username: 'admin',
                image: null,
                role: 'admin',
            },
        ],
        [
            'member-a',
            {
                id: 'member-a',
                name: 'Alice Dev',
                email: 'alice@evergreeners.dev',
                username: 'alice',
                image: null,
                role: 'user',
            },
        ],
        [
            'member-b',
            {
                id: 'member-b',
                name: 'Bob Dev',
                email: 'bob@evergreeners.dev',
                username: 'bob',
                image: null,
                role: 'user',
            },
        ],
        [
            'judge-1',
            {
                id: 'judge-1',
                name: 'Judge One',
                email: 'judge1@evergreeners.dev',
                username: 'judge1',
                image: null,
                role: 'user',
            },
        ],
        [
            'judge-2',
            {
                id: 'judge-2',
                name: 'Judge Two',
                email: 'judge2@evergreeners.dev',
                username: 'judge2',
                image: null,
                role: 'user',
            },
        ],
        [
            'bystander-member',
            {
                id: 'bystander-member',
                name: 'Bystander Member',
                email: 'bystander@evergreeners.dev',
                username: 'bystander',
                image: null,
                role: 'user',
            },
        ],
        [
            'outsider-user',
            {
                id: 'outsider-user',
                name: 'Outsider User',
                email: 'outsider@evergreeners.dev',
                username: 'outsider',
                image: null,
                role: 'user',
            },
        ],
    ]);

    const seasons = new Map<
        number,
        { id: number; name: string; isClosedTest?: boolean; status: string; lockedAt: Date | null }
    >([
        [1, { id: 1, name: 'Season 1', status: 'draft', lockedAt: null }],
        [2, { id: 2, name: 'Season 2', status: 'drawn', lockedAt: new Date('2026-12-20T00:00:00Z') }],
        [3, { id: 3, name: 'Season 3', isClosedTest: true, status: 'draft', lockedAt: null }],
    ]);

    let nextMemberId = 10;
    const members = new Map<number, { id: number; seasonId: number; userId: string; displayName: string }>([
        [1, { id: 1, seasonId: 2, userId: 'member-a', displayName: 'Alice Dev' }],
        [2, { id: 2, seasonId: 2, userId: 'member-b', displayName: 'Bob Dev' }],
        [3, { id: 3, seasonId: 2, userId: 'judge-1', displayName: 'Judge One' }],
        [4, { id: 4, seasonId: 2, userId: 'judge-2', displayName: 'Judge Two' }],
        [5, { id: 5, seasonId: 2, userId: 'bystander-member', displayName: 'Bystander Member' }],
    ]);

    const battles = new Map<
        number,
        {
            id: number;
            seasonId: number;
            status: string;
            topic: string | null;
            memberAId: number;
            memberBId: number;
            memberAAvgScore: number | null;
            memberBAvgScore: number | null;
            winnerMemberId: number | null;
            completedAt: Date | null;
        }
    >([
        [
            100,
            {
                id: 100,
                seasonId: 2,
                status: 'scheduled',
                topic: 'Monoliths vs Microservices',
                memberAId: 1,
                memberBId: 2,
                memberAAvgScore: null,
                memberBAvgScore: null,
                winnerMemberId: null,
                completedAt: null,
            },
        ],
        [
            101,
            {
                id: 101,
                seasonId: 2,
                status: 'scheduled',
                topic: 'TypeScript vs Go',
                memberAId: 1,
                memberBId: 2,
                memberAAvgScore: null,
                memberBAvgScore: null,
                winnerMemberId: null,
                completedAt: null,
            },
        ],
    ]);

    const judgeAssignments = new Map<number, number[]>([
        [100, [3, 4]],
        [101, [3, 4]],
    ]);

    const scores = new Map<string, BattleScoreRecord>();
    const xpEntries = new Map<string, TestXpRow>();

    const rewards = new Map<
        string,
        { id: string; name: string; availability: string; pointsCost: number }
    >([
        [
            'oms-hoodie',
            { id: 'oms-hoodie', name: 'OMS Classic Hoodie', availability: 'available', pointsCost: 300 },
        ],
        [
            'oms-sticker',
            { id: 'oms-sticker', name: 'OMS Sticker Pack', availability: 'available', pointsCost: 150 },
        ],
    ]);

    let nextRedemptionId = 1;
    const redemptions = new Map<number, RedemptionRequestRecord>();

    const notificationsSent: Array<{ kind: string; payload: unknown }> = [];

    function insertXpIdempotently(entry: TestXpRow) {
        if (!xpEntries.has(entry.idempotencyKey)) {
            xpEntries.set(entry.idempotencyKey, entry);
        }
    }

    function getUserXpBalance(userId: string): number {
        let total = 0;
        for (const row of xpEntries.values()) {
            if (row.userId === userId) total += row.amount;
        }
        return total;
    }

    function getUserPendingXp(userId: string): number {
        let total = 0;
        for (const row of redemptions.values()) {
            if (row.userId === userId && row.status === 'pending') {
                total += row.xpCost;
            }
        }
        return total;
    }

    const { requireAuth, requireAdmin, requireOmsAccess } = createOmsPreHandlers({
        getAuthenticatedUser: async (req) => {
            const rawId = req.headers['x-test-user-id'];
            const userId = typeof rawId === 'string' ? rawId : '';
            return users.get(userId) ?? null;
        },
        hasOmsMembership: async (userId) => {
            for (const member of members.values()) {
                if (member.userId === userId) return true;
            }
            return false;
        },
        hasOmsAdminAccess: async (userId) => userId === 'oms-admin-1',
    });

    const app = Fastify();

    app.get('/api/oms/season', { preHandler: requireOmsAccess }, async (req, reply) => {
        const user = getRequestAuthUser(req);
        return reply.send({ ok: true, userId: user.id });
    });

    app.get('/api/oms/rewards', { preHandler: requireOmsAccess }, async (req, reply) => {
        const user = getRequestAuthUser(req);
        const xpBalance = getUserXpBalance(user.id);
        const pendingXp = getUserPendingXp(user.id);
        return reply.send({
            items: Array.from(rewards.values()),
            currentUser: {
                id: user.id,
                xpBalance,
                pendingXp,
                availableXp: computeAvailableXp(xpBalance, pendingXp),
            },
        });
    });

    app.post('/api/oms/rewards', { preHandler: requireAdmin }, async (_req, reply) => {
        return reply.code(201).send({ ok: true });
    });

    const rosterRepo = {
        notifier: {
            notifyMemberAdded: async (payload: {
                userId: string;
                seasonName: string;
                skipEmail?: boolean;
            }) => {
                notificationsSent.push({ kind: 'member_added', payload });
            },
        },
        findSeason: async (seasonId: number) => seasons.get(seasonId) ?? null,
        findUser: async (userId: string) => {
            const u = users.get(userId);
            return u ? { id: u.id, name: u.name } : null;
        },
        insertMember: async (input: {
            seasonId: number;
            userId: string;
            displayName: string;
            addedBy: string;
        }) => {
            for (const existing of members.values()) {
                if (existing.seasonId === input.seasonId && existing.userId === input.userId) {
                    return null;
                }
            }
            const id = nextMemberId++;
            const created = {
                id,
                seasonId: input.seasonId,
                userId: input.userId,
                displayName: input.displayName,
            };
            members.set(id, created);
            return created;
        },
        deleteMember: async (seasonId: number, userId: string) => {
            for (const [id, m] of members.entries()) {
                if (m.seasonId === seasonId && m.userId === userId) {
                    members.delete(id);
                }
            }
        },
    };

    app.post<{ Params: { id: string } }>(
        '/api/oms/seasons/:id/members',
        { preHandler: requireAdmin },
        createAddSeasonMemberHandler(rosterRepo)
    );

    app.delete<{ Params: { id: string; userId: string } }>(
        '/api/oms/seasons/:id/members/:userId',
        { preHandler: requireAdmin },
        createRemoveSeasonMemberHandler(rosterRepo)
    );

    const scoreHandler = createSubmitBattleScoreHandler({
        findBattleContext: async (battleId) => {
            const battle = battles.get(battleId);
            if (!battle) return null;
            const season = seasons.get(battle.seasonId);
            if (!season) return null;
            return {
                id: battle.id,
                seasonId: battle.seasonId,
                seasonStatus: season.status,
                status: battle.status,
                topic: battle.topic,
                memberAId: battle.memberAId,
                memberBId: battle.memberBId,
            };
        },
        listAssignedJudges: async (battleId) => {
            const ids = judgeAssignments.get(battleId) ?? [];
            return ids
                .map((id) => members.get(id))
                .filter((m): m is NonNullable<typeof m> => Boolean(m))
                .map((m) => ({
                    judgeMemberId: m.id,
                    userId: m.userId,
                    displayName: m.displayName,
                }));
        },
        listBattleParticipants: async ([memberAId, memberBId]) => {
            return [memberAId, memberBId]
                .map((id) => members.get(id))
                .filter((m): m is NonNullable<typeof m> => Boolean(m))
                .map((m) => ({ id: m.id, userId: m.userId, displayName: m.displayName }));
        },
        runTransaction: async (fn) =>
            fn({
                lockBattle: async (battleId) => {
                    const b = battles.get(battleId);
                    return b ? { id: b.id, status: b.status } : null;
                },
                upsertScore: async ({
                    battleId,
                    judgeMemberId,
                    memberAScore,
                    memberBScore,
                    feedback,
                }) => {
                    scores.set(`${battleId}:${judgeMemberId}`, {
                        judgeMemberId,
                        memberAScore,
                        memberBScore,
                        feedback,
                    });
                },
                listBattleScores: async (battleId) => {
                    const out: BattleScoreRecord[] = [];
                    for (const [key, value] of scores.entries()) {
                        if (key.startsWith(`${battleId}:`)) out.push(value);
                    }
                    return out;
                },
                finalizeBattle: async ({
                    battleId,
                    memberAAvgScore,
                    memberBAvgScore,
                    winnerMemberId,
                    completedAt,
                }) => {
                    const b = battles.get(battleId);
                    if (b) {
                        b.status = 'completed';
                        b.memberAAvgScore = memberAAvgScore;
                        b.memberBAvgScore = memberBAvgScore;
                        b.winnerMemberId = winnerMemberId;
                        b.completedAt = completedAt;
                    }
                },
                insertXpEntriesIdempotently: async (entries: OmsXpLedgerDraft[]) => {
                    for (const entry of entries) {
                        insertXpIdempotently(entry);
                    }
                },
            }),
        notifier: {
            notifyBattleScored: async (payload) => {
                notificationsSent.push({ kind: 'battle_scored', payload });
            },
        },
    });

    app.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/score',
        { preHandler: requireAuth },
        scoreHandler
    );
    app.post<{ Params: { id: string } }>(
        '/api/oms/battles/:id/scores',
        { preHandler: requireAuth },
        scoreHandler
    );

    const redemptionRepo: RewardRedemptionRepo = {
        ensureRewardsSeeded: async () => {},
        findRewardName: async (rewardId) => rewards.get(rewardId)?.name ?? null,
        runTransaction: async (fn) =>
            fn({
                lockUser: async () => {},
                findRewardItem: async (rewardId) => rewards.get(rewardId) ?? null,
                getUserXpBalance: async (userId) => getUserXpBalance(userId),
                getUserPendingRedemptionXp: async (userId) => getUserPendingXp(userId),
                insertRedemptionRequest: async (input) => {
                    const record: RedemptionRequestRecord = {
                        id: nextRedemptionId++,
                        userId: input.userId,
                        rewardId: input.rewardId,
                        xpCost: input.xpCost,
                        status: 'pending',
                        note: input.note,
                    };
                    redemptions.set(record.id, record);
                    return record;
                },
                lockRedemption: async (redemptionId) => redemptions.get(redemptionId) ?? null,
                insertRedemptionXpDeductionIdempotently: async (entry) => {
                    insertXpIdempotently(entry);
                },
                updateRedemptionDecision: async ({
                    redemptionId,
                    status,
                    reviewedBy,
                    reviewedAt,
                    note,
                }) => {
                    const existing = redemptions.get(redemptionId)!;
                    const updated: RedemptionRequestRecord = {
                        ...existing,
                        status,
                        reviewedBy,
                        reviewedAt,
                        ...(note ? { note } : {}),
                    };
                    redemptions.set(redemptionId, updated);
                    return updated;
                },
            }),
        notifier: {
            notifyRedemptionReviewed: async (payload) => {
                notificationsSent.push({ kind: 'redemption_reviewed', payload });
            },
        },
    };

    const requestRedemptionHandler = createRequestRewardRedemptionHandler(redemptionRepo);
    const reviewRedemptionHandler = createReviewRedemptionHandler(redemptionRepo);

    app.post('/api/oms/rewards/redeem', { preHandler: requireOmsAccess }, (req, reply) =>
        requestRedemptionHandler(req, reply)
    );
    app.post<{ Params: { id: string } }>(
        '/api/oms/rewards/:id/request',
        { preHandler: requireOmsAccess },
        (req, reply) => requestRedemptionHandler(req, reply, req.params.id)
    );
    app.patch<{ Params: { id: string } }>(
        '/api/oms/redemptions/:id',
        { preHandler: requireAdmin },
        reviewRedemptionHandler
    );

    return {
        app,
        users,
        members,
        battles,
        xpEntries,
        redemptions,
        notificationsSent,
        insertXpIdempotently,
        getUserXpBalance,
    };
}

describe('OMS API access control (requireOmsAccess & requireAdmin)', () => {
    it('returns 401 for unauthenticated requests to /api/oms/season and /api/oms/rewards', async () => {
        const { app } = createInMemoryOmsApp();
        try {
            const seasonRes = await app.inject({ method: 'GET', url: '/api/oms/season' });
            assert.equal(seasonRes.statusCode, 401);

            const rewardsRes = await app.inject({ method: 'GET', url: '/api/oms/rewards' });
            assert.equal(rewardsRes.statusCode, 401);

            const adminRes = await app.inject({ method: 'POST', url: '/api/oms/rewards' });
            assert.equal(adminRes.statusCode, 401);
        } finally {
            await app.close();
        }
    });

    it('returns 403 OMS_NOT_ASSIGNED for signed-in Evergreeners users not in oms_members', async () => {
        const { app } = createInMemoryOmsApp();
        try {
            const seasonRes = await app.inject({
                method: 'GET',
                url: '/api/oms/season',
                headers: { 'x-test-user-id': 'outsider-user' },
            });
            assert.equal(seasonRes.statusCode, 403);
            assert.equal(seasonRes.json().code, 'OMS_NOT_ASSIGNED');

            const rewardsRes = await app.inject({
                method: 'GET',
                url: '/api/oms/rewards',
                headers: { 'x-test-user-id': 'outsider-user' },
            });
            assert.equal(rewardsRes.statusCode, 403);
            assert.equal(rewardsRes.json().code, 'OMS_NOT_ASSIGNED');
        } finally {
            await app.close();
        }
    });

    it('returns 200 for assigned OMS members and admins, while restricting requireAdmin to admins', async () => {
        const { app } = createInMemoryOmsApp();
        try {
            const memberSeason = await app.inject({
                method: 'GET',
                url: '/api/oms/season',
                headers: { 'x-test-user-id': 'member-a' },
            });
            assert.equal(memberSeason.statusCode, 200);

            const memberRewards = await app.inject({
                method: 'GET',
                url: '/api/oms/rewards',
                headers: { 'x-test-user-id': 'member-a' },
            });
            assert.equal(memberRewards.statusCode, 200);

            const adminSeason = await app.inject({
                method: 'GET',
                url: '/api/oms/season',
                headers: { 'x-test-user-id': 'admin-1' },
            });
            assert.equal(adminSeason.statusCode, 200);

            const adminRewards = await app.inject({
                method: 'GET',
                url: '/api/oms/rewards',
                headers: { 'x-test-user-id': 'admin-1' },
            });
            assert.equal(adminRewards.statusCode, 200);

            // Non-admin OMS member cannot call requireAdmin routes.
            const memberAdminAttempt = await app.inject({
                method: 'POST',
                url: '/api/oms/rewards',
                headers: { 'x-test-user-id': 'member-a' },
            });
            assert.equal(memberAdminAttempt.statusCode, 403);

            const adminCreate = await app.inject({
                method: 'POST',
                url: '/api/oms/rewards',
                headers: { 'x-test-user-id': 'admin-1' },
            });
            assert.equal(adminCreate.statusCode, 201);
        } finally {
            await app.close();
        }
    });
    it('grants requireAdmin and requireOmsAccess to delegated OMS admins via hasOmsAdminAccess', async () => {
        const { app, users } = createInMemoryOmsApp();
        users.set('oms-admin-1', {
            id: 'oms-admin-1',
            name: 'Delegated OMS Admin',
            email: 'omsadmin@example.com',
            username: 'omsadmin',
            image: null,
            role: 'user',
        });
        try {
            const seasonRes = await app.inject({
                method: 'GET',
                url: '/api/oms/season',
                headers: { 'x-test-user-id': 'oms-admin-1' },
            });
            assert.equal(seasonRes.statusCode, 200);

            const adminCreateRes = await app.inject({
                method: 'POST',
                url: '/api/oms/rewards',
                headers: { 'x-test-user-id': 'oms-admin-1' },
            });
            assert.equal(adminCreateRes.statusCode, 201);
        } finally {
            await app.close();
        }
    });
});

describe('OMS roster lock enforcement', () => {
    it('allows adding and removing members on a draft unlocked season, and returns 400 after locked_at', async () => {
        const { app, members } = createInMemoryOmsApp();
        try {
            const addDraft = await app.inject({
                method: 'POST',
                url: '/api/oms/seasons/1/members',
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { userId: 'outsider-user' },
            });
            assert.equal(addDraft.statusCode, 201);

            const removeDraft = await app.inject({
                method: 'DELETE',
                url: '/api/oms/seasons/1/members/outsider-user',
                headers: { 'x-test-user-id': 'admin-1' },
            });
            assert.equal(removeDraft.statusCode, 200);

            const invalidRemove = await app.inject({
                method: 'DELETE',
                url: '/api/oms/seasons/not-a-number/members/outsider-user',
                headers: { 'x-test-user-id': 'admin-1' },
            });
            assert.equal(invalidRemove.statusCode, 400);

            const firstAdd = await app.inject({
                method: 'POST',
                url: '/api/oms/seasons/1/members',
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { userId: 'outsider-user' },
            });
            assert.equal(firstAdd.statusCode, 201);

            const duplicateAdd = await app.inject({
                method: 'POST',
                url: '/api/oms/seasons/1/members',
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { userId: 'outsider-user' },
            });
            assert.equal(duplicateAdd.statusCode, 409);

            const cleanupRemove = await app.inject({
                method: 'DELETE',
                url: '/api/oms/seasons/1/members/outsider-user',
                headers: { 'x-test-user-id': 'admin-1' },
            });
            assert.equal(cleanupRemove.statusCode, 200);
            assert.equal(removeDraft.statusCode, 200);

            const countBeforeLockedMutation = members.size;

            // Season 2 has lockedAt set and status 'drawn'
            const addLocked = await app.inject({
                method: 'POST',
                url: '/api/oms/seasons/2/members',
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { userId: 'outsider-user' },
            });
            assert.equal(addLocked.statusCode, 400);
            assert.match(addLocked.json().error, /locked/i);

            const removeLocked = await app.inject({
                method: 'DELETE',
                url: '/api/oms/seasons/2/members/member-a',
                headers: { 'x-test-user-id': 'admin-1' },
            });
            assert.equal(removeLocked.statusCode, 400);
            assert.match(removeLocked.json().error, /locked/i);
            assert.equal(members.size, countBeforeLockedMutation);
        } finally {
            await app.close();
        }
    });

    it('notifies the added member with the season name and suppresses email in closed-test seasons', async () => {
        const { app, notificationsSent } = createInMemoryOmsApp();
        try {
            const addLive = await app.inject({
                method: 'POST',
                url: '/api/oms/seasons/1/members',
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { userId: 'outsider-user' },
            });
            assert.equal(addLive.statusCode, 201);

            const addClosed = await app.inject({
                method: 'POST',
                url: '/api/oms/seasons/3/members',
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { userId: 'outsider-user' },
            });
            assert.equal(addClosed.statusCode, 201);

            assert.equal(notificationsSent.length, 2);
            assert.deepEqual(notificationsSent[0], {
                kind: 'member_added',
                payload: { userId: 'outsider-user', seasonName: 'Season 1', skipEmail: false },
            });
            assert.deepEqual(notificationsSent[1], {
                kind: 'member_added',
                payload: { userId: 'outsider-user', seasonName: 'Season 3', skipEmail: true },
            });
        } finally {
            await app.close();
        }
    });
});

describe('OMS judging, tie XP rules, and idempotency', () => {
    it('returns 403 on /score for non-assigned judges (bystanders, participants, and unassigned admins)', async () => {
        const { app } = createInMemoryOmsApp();
        try {
            for (const userId of ['bystander-member', 'member-a', 'outsider-user', 'admin-1']) {
                const res = await app.inject({
                    method: 'POST',
                    url: '/api/oms/battles/100/score',
                    headers: { 'x-test-user-id': userId },
                    payload: { memberAScore: 80, memberBScore: 75, feedback: 'Solid points.' },
                });
                assert.equal(res.statusCode, 403, `Expected 403 for ${userId}`);
            }
        } finally {
            await app.close();
        }
    });

    it('awards +40 finish XP to both players and 0 win bonus on a tie, and never duplicates oms_xp_entries on replay', async () => {
        const { app, battles, xpEntries, getUserXpBalance, notificationsSent } = createInMemoryOmsApp();
        try {
            const first = await app.inject({
                method: 'POST',
                url: '/api/oms/battles/100/score',
                headers: { 'x-test-user-id': 'judge-1' },
                payload: { memberAScore: 85, memberBScore: 80, feedback: 'Strong opening by Alice.' },
            });
            assert.equal(first.statusCode, 200);
            assert.equal(first.json().finalized, false);
            assert.equal(xpEntries.size, 0);

            // Judge 1 re-saving before Judge 2 submits updates cleanly without finalizing.
            const firstUpdate = await app.inject({
                method: 'POST',
                url: '/api/oms/battles/100/score',
                headers: { 'x-test-user-id': 'judge-1' },
                payload: { memberAScore: 84, memberBScore: 80, feedback: 'Adjusted score slightly.' },
            });
            assert.equal(firstUpdate.statusCode, 200);
            assert.equal(firstUpdate.json().finalized, false);

            // Judge 2 submits mirrored scores so averages tie at 82.0 vs 82.0.
            const second = await app.inject({
                method: 'POST',
                url: '/api/oms/battles/100/score',
                headers: { 'x-test-user-id': 'judge-2' },
                payload: { memberAScore: 80, memberBScore: 84, feedback: 'Strong rebuttal by Bob.' },
            });
            assert.equal(second.statusCode, 200);
            const body = second.json();
            assert.equal(body.finalized, true);
            assert.equal(body.isTie, true);
            assert.equal(body.winnerMemberId, null);
            assert.equal(body.memberAAvgScore, 82);
            assert.equal(body.memberBAvgScore, 82);

            // Verify tie XP rules: +40 finish for both players, +30 for each judge, 0 win bonus.
            assert.equal(getUserXpBalance('member-a'), 40);
            assert.equal(getUserXpBalance('member-b'), 40);
            assert.equal(getUserXpBalance('judge-1'), 30);
            assert.equal(getUserXpBalance('judge-2'), 30);
            assert.equal(
                Array.from(xpEntries.values()).some((entry) => entry.reason === 'battle_win'),
                false
            );
            assert.equal(xpEntries.size, 4);

            // Battle scored notification was emitted with feedback from both judges.
            assert.equal(notificationsSent.length, 1);
            assert.equal(notificationsSent[0].kind, 'battle_scored');

            // Re-submitting after finalization is rejected with 400 and does not duplicate XP.
            const retryAfterComplete = await app.inject({
                method: 'POST',
                url: '/api/oms/battles/100/score',
                headers: { 'x-test-user-id': 'judge-2' },
                payload: { memberAScore: 80, memberBScore: 84, feedback: 'Retry' },
            });
            assert.equal(retryAfterComplete.statusCode, 400);
            assert.equal(xpEntries.size, 4);

            // Even if battle status were forcibly reset to 'scheduled' and re-scored,
            // idempotency keys prevent inserting duplicate oms_xp_entries.
            battles.get(100)!.status = 'scheduled';
            const replay = await app.inject({
                method: 'POST',
                url: '/api/oms/battles/100/score',
                headers: { 'x-test-user-id': 'judge-2' },
                payload: { memberAScore: 80, memberBScore: 84, feedback: 'Replayed finalization' },
            });
            assert.equal(replay.statusCode, 200);
            assert.equal(xpEntries.size, 4);
            assert.equal(getUserXpBalance('member-a'), 40);
            assert.equal(getUserXpBalance('member-b'), 40);
            assert.equal(getUserXpBalance('judge-1'), 30);
            assert.equal(getUserXpBalance('judge-2'), 30);
        } finally {
            await app.close();
        }
    });
});

describe('OMS rewards redemption XP flow', () => {
    it('does not deduct XP on request, deducts -xpCost once on approve, and leaves XP untouched on reject', async () => {
        const { app, xpEntries, insertXpIdempotently, getUserXpBalance, notificationsSent } =
            createInMemoryOmsApp();
        try {
            // Seed member-a with 400 XP.
            insertXpIdempotently({
                userId: 'member-a',
                amount: 400,
                reason: 'battle_win',
                battleId: 999,
                idempotencyKey: 'seed:member-a:400',
            });
            assert.equal(getUserXpBalance('member-a'), 400);

            // 1. Requesting a 300 XP hoodie creates a pending request without deducting XP.
            const req1 = await app.inject({
                method: 'POST',
                url: '/api/oms/rewards/redeem',
                headers: { 'x-test-user-id': 'member-a' },
                payload: { rewardId: 'oms-hoodie', note: 'Size L' },
            });
            assert.equal(req1.statusCode, 201);
            const redemption1 = req1.json().redemption;
            assert.equal(redemption1.status, 'pending');
            assert.equal(getUserXpBalance('member-a'), 400);
            assert.equal(xpEntries.size, 1);

            // Pending XP hold prevents double-spending (only 100 available, sticker costs 150).
            const overdraftReq = await app.inject({
                method: 'POST',
                url: '/api/oms/rewards/oms-sticker/request',
                headers: { 'x-test-user-id': 'member-a' },
                payload: {},
            });
            assert.equal(overdraftReq.statusCode, 400);
            assert.match(overdraftReq.json().error, /Insufficient available XP/i);

            // 2. Rejecting the first request leaves XP untouched and releases the pending hold.
            const reject1 = await app.inject({
                method: 'PATCH',
                url: `/api/oms/redemptions/${redemption1.id}`,
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { action: 'reject', note: 'Out of stock in size L' },
            });
            assert.equal(reject1.statusCode, 200);
            assert.equal(reject1.json().redemption.status, 'rejected');
            assert.equal(getUserXpBalance('member-a'), 400);
            assert.equal(xpEntries.size, 1);

            // 3. Re-requesting now succeeds; approving deducts -300 XP exactly once.
            const req2 = await app.inject({
                method: 'POST',
                url: '/api/oms/rewards/oms-hoodie/request',
                headers: { 'x-test-user-id': 'member-a' },
                payload: { note: 'Size M' },
            });
            assert.equal(req2.statusCode, 201);
            const redemption2 = req2.json().redemption;
            assert.equal(getUserXpBalance('member-a'), 400);

            const approve2 = await app.inject({
                method: 'PATCH',
                url: `/api/oms/redemptions/${redemption2.id}`,
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { action: 'approve', note: 'Shipping next week' },
            });
            assert.equal(approve2.statusCode, 200);
            assert.equal(approve2.json().redemption.status, 'approved');
            assert.equal(getUserXpBalance('member-a'), 100);
            assert.equal(xpEntries.size, 2);
            assert.equal(
                xpEntries.get(`redemption:${redemption2.id}:approve`)?.amount,
                -300
            );

            // 4. Attempting to approve again returns 400 and never deducts twice.
            const duplicateApprove = await app.inject({
                method: 'PATCH',
                url: `/api/oms/redemptions/${redemption2.id}`,
                headers: { 'x-test-user-id': 'admin-1' },
                payload: { action: 'approve' },
            });
            assert.equal(duplicateApprove.statusCode, 400);
            assert.equal(getUserXpBalance('member-a'), 100);
            assert.equal(xpEntries.size, 2);

            // Verify both rejection and approval notifications were triggered.
            assert.equal(notificationsSent.length, 2);
            assert.equal(notificationsSent[0].kind, 'redemption_reviewed');
            assert.equal(notificationsSent[1].kind, 'redemption_reviewed');
        } finally {
            await app.close();
        }
    });
});

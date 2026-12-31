import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildOmsLeaderboardRows,
    buildPublicOmsLeaderboardPayload,
    isOmsSeasonStartedStatus,
} from './oms-leaderboard.js';

const members = [
    {
        id: 1,
        userId: 'user-a',
        displayName: 'Amina',
        name: 'Amina A',
        username: 'amina',
        image: null,
    },
    {
        id: 2,
        userId: 'user-b',
        displayName: 'Bola',
        name: 'Bola B',
        username: 'bola',
        image: null,
    },
    {
        id: 3,
        userId: 'user-c',
        displayName: 'Chidi',
        name: 'Chidi C',
        username: 'chidi',
        image: null,
    },
];

test('leaderboard sums carried-over ledger XP and season activity accurately', () => {
    const rows = buildOmsLeaderboardRows({
        members,
        battles: [
            {
                memberAId: 1,
                memberBId: 2,
                category: 'tech_innovation',
                topicStatus: 'approved',
                status: 'completed',
                winnerMemberId: 1,
            },
            {
                memberAId: 1,
                memberBId: 3,
                category: 'culture_creativity',
                topicStatus: 'approved',
                status: 'forfeit',
                winnerMemberId: 3,
            },
        ],
        scores: [{ judgeMemberId: 3 }, { judgeMemberId: 2 }],
        xpTotalByUserId: new Map([
            ['user-a', 140],
            ['user-b', 40],
            ['user-c', 300],
        ]),
        seasonXpByUserId: new Map([
            ['user-a', 140],
            ['user-b', 40],
            ['user-c', 100],
        ]),
    });

    // Chidi's higher all-time ledger balance (including carry-over) puts him first,
    // while seasonXp reports only what was earned in the current season.
    assert.deepEqual(
        rows.map((row) => [
            row.name,
            row.totalXp,
            row.seasonXp,
            row.wins,
            row.battlesCompleted,
            row.judgedCount,
        ]),
        [
            ['Chidi', 300, 100, 1, 1, 1],
            ['Amina', 140, 140, 1, 2, 0],
            ['Bola', 40, 40, 0, 1, 1],
        ]
    );

    assert.deepEqual(rows[0].categoriesCovered, ['culture_creativity']);
    assert.deepEqual(rows[1].categoriesCovered.sort(), [
        'culture_creativity',
        'tech_innovation',
    ]);
});

test('carried-over XP ranks a member even when they earned 0 XP this season', () => {
    const rows = buildOmsLeaderboardRows({
        members: members.slice(0, 1),
        battles: [],
        scores: [],
        xpTotalByUserId: new Map([['user-a', 220]]),
        seasonXpByUserId: new Map(),
    });

    assert.equal(rows[0].totalXp, 220);
    assert.equal(rows[0].seasonXp, 0);
});

test('leaderboard breaks equal XP ties by wins, then member id', () => {
    const rows = buildOmsLeaderboardRows({
        members: members.slice(0, 2),
        battles: [
            {
                memberAId: 1,
                memberBId: 2,
                category: null,
                topicStatus: 'pending',
                status: 'completed',
                winnerMemberId: 2,
            },
        ],
        scores: [],
        xpTotalByUserId: new Map([
            ['user-a', 100],
            ['user-b', 100],
        ]),
    });

    assert.deepEqual(
        rows.map((row) => row.name),
        ['Bola', 'Amina']
    );
});

test('isOmsSeasonStartedStatus recognizes started statuses only', () => {
    assert.equal(isOmsSeasonStartedStatus('drawn'), true);
    assert.equal(isOmsSeasonStartedStatus('active'), true);
    assert.equal(isOmsSeasonStartedStatus('completed'), true);
    assert.equal(isOmsSeasonStartedStatus('draft'), false);
    assert.equal(isOmsSeasonStartedStatus('locked'), false);
    assert.equal(isOmsSeasonStartedStatus(null), false);
    assert.equal(isOmsSeasonStartedStatus(undefined), false);
});

test('buildPublicOmsLeaderboardPayload returns empty fallback when no season exists', () => {
    const payload = buildPublicOmsLeaderboardPayload({
        season: null,
        memberCount: 0,
        rows: [],
    });
    assert.deepEqual(payload, {
        started: false,
        season: null,
        leaderboard: [],
    });
});

test('buildPublicOmsLeaderboardPayload hides member names for draft and locked seasons', () => {
    const rows = buildOmsLeaderboardRows({
        members,
        battles: [],
        scores: [],
        xpTotalByUserId: new Map([['user-a', 100]]),
    });

    for (const status of ['draft', 'locked'] as const) {
        const payload = buildPublicOmsLeaderboardPayload({
            season: {
                id: 1,
                number: 1,
                name: 'Season 1',
                status,
                startsAt: null,
                endsAt: null,
            },
            memberCount: 3,
            rows,
        });
        assert.equal(payload.started, false);
        assert.equal(payload.season?.memberCount, 3);
        assert.equal(payload.season?.status, status);
        assert.deepEqual(payload.leaderboard, []);
    }
});

test('buildPublicOmsLeaderboardPayload returns started=false for drawn season with 0 rows', () => {
    const payload = buildPublicOmsLeaderboardPayload({
        season: {
            id: 2,
            number: 2,
            name: 'Season 2',
            status: 'drawn',
        },
        memberCount: 0,
        rows: [],
    });
    assert.equal(payload.started, false);
    assert.deepEqual(payload.leaderboard, []);
});

test('buildPublicOmsLeaderboardPayload exposes ranked public fields and strips userId when started', () => {
    const rows = buildOmsLeaderboardRows({
        members,
        battles: [
            {
                memberAId: 1,
                memberBId: 2,
                category: 'tech_innovation',
                topicStatus: 'approved',
                status: 'completed',
                winnerMemberId: 1,
            },
        ],
        scores: [],
        xpTotalByUserId: new Map([
            ['user-a', 140],
            ['user-b', 40],
            ['user-c', 220],
        ]),
        seasonXpByUserId: new Map([
            ['user-a', 140],
            ['user-b', 40],
            ['user-c', 120],
        ]),
    });

    for (const status of ['drawn', 'active', 'completed'] as const) {
        const payload = buildPublicOmsLeaderboardPayload({
            season: {
                id: 3,
                number: 3,
                name: 'Season 3',
                status,
                startsAt: new Date('2026-01-10T00:00:00.000Z'),
                endsAt: null,
            },
            memberCount: 3,
            rows,
        });

        assert.equal(payload.started, true);
        assert.equal(payload.season?.startsAt, '2026-01-10T00:00:00.000Z');
        assert.equal(payload.season?.endsAt, null);
        assert.deepEqual(
            payload.leaderboard.map((e) => [e.rank, e.name, e.username, e.points, e.seasonXp, e.wins]),
            [
                [1, 'Chidi', 'chidi', 220, 120, 0],
                [2, 'Amina', 'amina', 140, 140, 1],
                [3, 'Bola', 'bola', 40, 40, 0],
            ]
        );
        assert.equal('userId' in payload.leaderboard[0], false);
        assert.equal('memberId' in payload.leaderboard[0], false);
    }
});

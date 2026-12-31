import test from 'node:test';
import assert from 'node:assert/strict';
import {
    OMS_V2_BATTLE_PEER_VOTE_BUDGET,
    OMS_V2_BATTLE_PEER_VOTING_HOURS,
    buildPerSeasonBattleNumberMap,
    computeBattlePeerVotingWindow,
    evaluateBattlePeerVotingEligibility,
    filterActiveXpEntries,
    isOrphanedDeletedSeasonXpEntry,
    isValidOmsBattleFormat,
    maskV2BattleJudgeFields,
    maskV2DrawPreviewForZeroLeak,
    normalizeOmsBattleFormat,
    shouldHideV2JudgeIdentity,
    validateBattlePeerVoteSplit,
} from './oms-peer-voting.js';
import { planV2BattlePeerXp, v2BattlePeerXpKey } from './oms-xp.js';
import { buildOmsLeaderboardRows } from './oms-leaderboard.js';
import { canAdminScoreV2BattleInClosedTest } from './oms-closed-test.js';

test('buildPerSeasonBattleNumberMap assigns sequential 1..N numbers scoped per season', () => {
    const map = buildPerSeasonBattleNumberMap([
        { id: 105, seasonId: 2 },
        { id: 42, seasonId: 1 },
        { id: 101, seasonId: 2 },
        { id: 88, seasonId: 1 },
        { id: 110, seasonId: 2 },
    ]);

    assert.equal(map.get(42), 1);
    assert.equal(map.get(88), 2);
    assert.equal(map.get(101), 1);
    assert.equal(map.get(105), 2);
    assert.equal(map.get(110), 3);
});

test('filterActiveXpEntries filters orphaned deleted-season entries while keeping redemptions', () => {
    const entries = [
        { id: 1, seasonId: 5, reason: 'battle_win', redemptionId: null },
        { id: 2, seasonId: null, reason: 'battle_win', redemptionId: null },
        { id: 3, seasonId: null, reason: 'battle_peer', redemptionId: null },
        { id: 4, seasonId: null, reason: 'reward_redemption', redemptionId: 9 },
        { id: 5, seasonId: null, reason: 'reward_redemption', redemptionId: null },
    ];

    assert.equal(isOrphanedDeletedSeasonXpEntry(entries[0]), false);
    assert.equal(isOrphanedDeletedSeasonXpEntry(entries[1]), true);
    assert.equal(isOrphanedDeletedSeasonXpEntry(entries[2]), true);
    assert.equal(isOrphanedDeletedSeasonXpEntry(entries[3]), false);
    assert.equal(isOrphanedDeletedSeasonXpEntry(entries[4]), false);

    const active = filterActiveXpEntries(entries);
    assert.deepEqual(
        active.map((e) => e.id),
        [1, 4, 5]
    );
});

test('strict zero-leak judge masking hides judge identities on v2 seasons even for admins', () => {
    assert.equal(shouldHideV2JudgeIdentity(1), false);
    assert.equal(shouldHideV2JudgeIdentity(2), true);

    const battle = {
        id: 14,
        judgeMemberId: 9,
        topicApprovedBy: 9,
        topic: 'Distributed Caching',
    };
    const v1 = maskV2BattleJudgeFields(battle, 1);
    assert.equal(v1.judgeMemberId, 9);
    assert.equal(v1.topicApprovedBy, 9);

    const v2 = maskV2BattleJudgeFields(battle, 2);
    assert.equal(v2.judgeMemberId, null);
    assert.equal(v2.topicApprovedBy, null);
    assert.equal(v2.topic, 'Distributed Caching');

    const maskedPreview = maskV2DrawPreviewForZeroLeak({
        battles: [
            { challengerMemberId: 1, hostMemberId: 2, judgeMemberId: 3, judgeName: 'Alice' },
            { challengerMemberId: 2, hostMemberId: 1, judgeMemberId: null, judgeName: null },
        ],
        memberSummaries: [
            { memberId: 1, challengerCount: 1, hostCount: 1, judgeCount: 0 },
            { memberId: 3, challengerCount: 0, hostCount: 0, judgeCount: 2 },
        ],
    });
    assert.equal(maskedPreview.battles[0].judgeMemberId, null);
    assert.equal(maskedPreview.battles[0].judgeName, null);
    assert.equal(maskedPreview.battles[0].judgeAssigned, true);
    assert.equal(maskedPreview.battles[1].judgeAssigned, false);
    assert.deepEqual(
        maskedPreview.memberSummaries.map((s) => s.judgeCount),
        [0, 0]
    );
});

test('battle format helpers accept live_session and submission only', () => {
    assert.equal(isValidOmsBattleFormat('live_session'), true);
    assert.equal(isValidOmsBattleFormat('submission'), true);
    assert.equal(isValidOmsBattleFormat('async'), false);
    assert.equal(normalizeOmsBattleFormat('submission'), 'submission');
    assert.equal(normalizeOmsBattleFormat('unknown'), 'live_session');
});

test('validateBattlePeerVoteSplit enforces 0..10 integers with sum <= 10', () => {
    assert.equal(OMS_V2_BATTLE_PEER_VOTE_BUDGET, 10);
    assert.deepEqual(validateBattlePeerVoteSplit(5, 5), {
        ok: true,
        memberAPoints: 5,
        memberBPoints: 5,
    });
    assert.deepEqual(validateBattlePeerVoteSplit(10, 0), {
        ok: true,
        memberAPoints: 10,
        memberBPoints: 0,
    });
    assert.deepEqual(validateBattlePeerVoteSplit(0, 10), {
        ok: true,
        memberAPoints: 0,
        memberBPoints: 10,
    });
    assert.deepEqual(validateBattlePeerVoteSplit(3, 4), {
        ok: true,
        memberAPoints: 3,
        memberBPoints: 4,
    });
    assert.deepEqual(validateBattlePeerVoteSplit(0, 0), {
        ok: true,
        memberAPoints: 0,
        memberBPoints: 0,
    });

    assert.equal(validateBattlePeerVoteSplit(6, 5).ok, false);
    assert.equal(validateBattlePeerVoteSplit(-1, 5).ok, false);
    assert.equal(validateBattlePeerVoteSplit(5, -1).ok, false);
    assert.equal(validateBattlePeerVoteSplit(11, 0).ok, false);
    assert.equal(validateBattlePeerVoteSplit(2.5, 2.5).ok, false);
    assert.equal(validateBattlePeerVoteSplit('abc', 2).ok, false);
});

test('computeBattlePeerVotingWindow opens for 48 hours and eligibility checks work', () => {
    const start = new Date('2026-06-01T10:00:00.000Z');
    const win = computeBattlePeerVotingWindow(start);
    assert.equal(
        win.closesAt.getTime() - win.opensAt.getTime(),
        OMS_V2_BATTLE_PEER_VOTING_HOURS * 60 * 60 * 1000
    );

    const midWindow = new Date('2026-06-02T10:00:00.000Z');
    const afterWindow = new Date('2026-06-03T10:00:01.000Z');

    // Neutral seated member can vote during window
    assert.equal(
        evaluateBattlePeerVotingEligibility({
            flowVersion: 2,
            battleStatus: 'completed',
            memberAId: 1,
            memberBId: 2,
            voterMemberId: 3,
            hasVoted: false,
            opensAt: win.opensAt,
            closesAt: win.closesAt,
            finalizedAt: null,
            now: midWindow,
        }).canVote,
        true
    );

    // Participants cannot vote on their own battle
    assert.equal(
        evaluateBattlePeerVotingEligibility({
            flowVersion: 2,
            battleStatus: 'completed',
            memberAId: 1,
            memberBId: 2,
            voterMemberId: 1,
            hasVoted: false,
            opensAt: win.opensAt,
            closesAt: win.closesAt,
            finalizedAt: null,
            now: midWindow,
        }).canVote,
        false
    );

    // Already voted is irreversible
    assert.equal(
        evaluateBattlePeerVotingEligibility({
            flowVersion: 2,
            battleStatus: 'completed',
            memberAId: 1,
            memberBId: 2,
            voterMemberId: 3,
            hasVoted: true,
            opensAt: win.opensAt,
            closesAt: win.closesAt,
            finalizedAt: null,
            now: midWindow,
        }).canVote,
        false
    );

    // Expired window closes voting
    const expired = evaluateBattlePeerVotingEligibility({
        flowVersion: 2,
        battleStatus: 'completed',
        memberAId: 1,
        memberBId: 2,
        voterMemberId: 3,
        hasVoted: false,
        opensAt: win.opensAt,
        closesAt: win.closesAt,
        finalizedAt: null,
        now: afterWindow,
    });
    assert.equal(expired.canVote, false);
    assert.equal(expired.isWindowOpen, false);
});

test('planV2BattlePeerXp generates idempotent battle_peer XP entries for positive totals', () => {
    const entries = planV2BattlePeerXp({
        battleId: 77,
        seasonId: 4,
        memberAUserId: 'user-a',
        memberBUserId: 'user-b',
        memberATotalPoints: 18,
        memberBTotalPoints: 12,
    });

    assert.equal(entries.length, 2);
    assert.deepEqual(entries[0], {
        userId: 'user-a',
        seasonId: 4,
        amount: 18,
        reason: 'battle_peer',
        battleId: 77,
        episodeId: null,
        openSessionId: null,
        openDialogueId: null,
        idempotencyKey: v2BattlePeerXpKey(77, 'user-a'),
    });
    assert.deepEqual(entries[1], {
        userId: 'user-b',
        seasonId: 4,
        amount: 12,
        reason: 'battle_peer',
        battleId: 77,
        episodeId: null,
        openSessionId: null,
        openDialogueId: null,
        idempotencyKey: v2BattlePeerXpKey(77, 'user-b'),
    });

    // Zero points produces no zero-amount noise
    const partial = planV2BattlePeerXp({
        battleId: 77,
        seasonId: 4,
        memberAUserId: 'user-a',
        memberBUserId: 'user-b',
        memberATotalPoints: 0,
        memberBTotalPoints: 7,
    });
    assert.equal(partial.length, 1);
    assert.equal(partial[0].userId, 'user-b');
    assert.equal(partial[0].amount, 7);
});

test('closed-test admin scoring works without a 3rd judge and leaderboard handles null judgeMemberId', () => {
    assert.equal(
        canAdminScoreV2BattleInClosedTest({
            isClosedTest: true,
            isAdmin: true,
            isAssignedJudge: false,
        }),
        true
    );

    const rows = buildOmsLeaderboardRows({
        members: [
            { id: 1, userId: 'u1', displayName: 'Alice', name: 'Alice', username: 'alice', image: null },
            { id: 2, userId: 'u2', displayName: 'Bob', name: 'Bob', username: 'bob', image: null },
        ],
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
        scores: [{ judgeMemberId: null }],
        xpTotalByUserId: new Map([
            ['u1', 100],
            ['u2', 0],
        ]),
        hideJudgeCounts: true,
    });

    assert.equal(rows[0].memberId, 1);
    assert.equal(rows[0].judgedCount, 0);
    assert.equal(rows[1].judgedCount, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    OMS_V2_OPEN_SESSION_VOTING_HOURS,
    OMS_V2_XP_BATTLE_WIN,
    OMS_V2_XP_JUDGE_SEASON_BONUS,
    OMS_V2_XP_OPEN_DIALOGUE,
    OMS_V2_XP_OPEN_SESSION_MAX_PER_VOTER,
    OMS_XP_BATTLE_FINISH,
    OMS_XP_BATTLE_JUDGE,
    OMS_XP_BATTLE_WIN,
    OMS_XP_EPISODE,
    battleFinishXpKey,
    battleJudgeXpKey,
    battleWinXpKey,
    episodeXpKey,
    planEpisodeXp,
    planForfeitBattleXp,
    planScoredBattleXp,
    planV2BattleWinnerXp,
    planV2OpenDialogueXp,
    planV2OpenSessionXp,
    planV2SeasonEndJudgeBatchXp,
    type OmsXpLedgerDraft,
} from './oms-xp.js';

function applyIdempotently(
    ledger: Map<string, OmsXpLedgerDraft>,
    entries: OmsXpLedgerDraft[]
): number {
    let inserted = 0;
    for (const entry of entries) {
        if (!ledger.has(entry.idempotencyKey)) {
            ledger.set(entry.idempotencyKey, entry);
            inserted += 1;
        }
    }
    return inserted;
}

function sumLedger(ledger: Map<string, OmsXpLedgerDraft>, userId?: string): number {
    let total = 0;
    for (const entry of ledger.values()) {
        if (!userId || entry.userId === userId) total += entry.amount;
    }
    return total;
}

test('XP award constants match the Season 1 rules', () => {
    assert.equal(OMS_XP_BATTLE_FINISH, 40);
    assert.equal(OMS_XP_BATTLE_WIN, 100);
    assert.equal(OMS_XP_BATTLE_JUDGE, 30);
    assert.equal(OMS_XP_EPISODE, 50);
});

test('scored battle awards finish, win, and judging XP once', () => {
    const entries = planScoredBattleXp({
        battleId: 12,
        seasonId: 1,
        memberAId: 1,
        memberBId: 2,
        memberAUserId: 'user-a',
        memberBUserId: 'user-b',
        winnerMemberId: 1,
        judgeUserIds: ['judge-1', 'judge-2'],
    });

    const ledger = new Map<string, OmsXpLedgerDraft>();
    assert.equal(applyIdempotently(ledger, entries), 5);
    assert.equal(sumLedger(ledger), 240);
    assert.equal(sumLedger(ledger, 'user-a'), 140);
    assert.equal(sumLedger(ledger, 'user-b'), 40);
    assert.equal(sumLedger(ledger, 'judge-1'), 30);
    assert.equal(sumLedger(ledger, 'judge-2'), 30);

    assert.equal(ledger.get(battleFinishXpKey(12, 'user-a'))?.reason, 'battle_finish');
    assert.equal(ledger.get(battleWinXpKey(12, 'user-a'))?.reason, 'battle_win');
    assert.equal(ledger.get(battleJudgeXpKey(12, 'judge-1'))?.reason, 'battle_judge');

    // Re-saving the same final result produces no new ledger rows.
    assert.equal(applyIdempotently(ledger, entries), 0);
    assert.equal(sumLedger(ledger), 240);
});

test('tied battle gives both participants finish XP and no win bonus', () => {
    const entries = planScoredBattleXp({
        battleId: 13,
        seasonId: 1,
        memberAId: 1,
        memberBId: 2,
        memberAUserId: 'user-a',
        memberBUserId: 'user-b',
        winnerMemberId: null,
        judgeUserIds: ['judge-1', 'judge-2'],
    });

    assert.equal(entries.length, 4);
    assert.equal(entries.some((entry) => entry.reason === 'battle_win'), false);
    assert.equal(
        entries.some((entry) => entry.idempotencyKey.includes(':win:')),
        false
    );

    const ledger = new Map<string, OmsXpLedgerDraft>();
    applyIdempotently(ledger, entries);
    assert.equal(sumLedger(ledger, 'user-a'), 40);
    assert.equal(sumLedger(ledger, 'user-b'), 40);
    assert.equal(sumLedger(ledger, 'judge-1'), 30);
    assert.equal(sumLedger(ledger, 'judge-2'), 30);
    assert.equal(sumLedger(ledger), 140);
});

test('forfeit awards finish and win XP to the winner only and is idempotent', () => {
    const entries = planForfeitBattleXp({
        battleId: 14,
        seasonId: 1,
        winnerUserId: 'user-b',
    });

    assert.deepEqual(
        entries.map((entry) => [entry.userId, entry.reason, entry.amount]),
        [
            ['user-b', 'battle_finish', 40],
            ['user-b', 'battle_win', 100],
        ]
    );

    const ledger = new Map<string, OmsXpLedgerDraft>();
    assert.equal(applyIdempotently(ledger, entries), 2);
    assert.equal(sumLedger(ledger), 140);
    assert.equal(applyIdempotently(ledger, entries), 0);
    assert.equal(sumLedger(ledger), 140);

    // Missing winner (corrupt/deleted member) must not create partial awards.
    assert.deepEqual(
        planForfeitBattleXp({ battleId: 14, seasonId: 1, winnerUserId: null }),
        []
    );
});

test('episode awards 50 XP to each participant once', () => {
    const entries = planEpisodeXp({
        episodeId: 7,
        seasonId: 1,
        userIds: ['user-a', 'user-b'],
    });

    assert.deepEqual(
        entries.map((entry) => [entry.userId, entry.reason, entry.amount, entry.idempotencyKey]),
        [
            ['user-a', 'episode', 50, episodeXpKey(7, 'user-a')],
            ['user-b', 'episode', 50, episodeXpKey(7, 'user-b')],
        ]
    );
    assert.equal(episodeXpKey(7, 'user-a'), 'episode:7:user-a');

    const ledger = new Map<string, OmsXpLedgerDraft>();
    assert.equal(applyIdempotently(ledger, entries), 2);
    assert.equal(sumLedger(ledger), 100);
    assert.equal(applyIdempotently(ledger, entries), 0);
    assert.equal(sumLedger(ledger), 100);
});

test('duplicate judge IDs are de-duplicated in battle XP plans', () => {
    const entries = planScoredBattleXp({
        battleId: 15,
        seasonId: 1,
        memberAId: 1,
        memberBId: 2,
        memberAUserId: 'user-a',
        memberBUserId: 'user-b',
        winnerMemberId: 2,
        judgeUserIds: ['judge-1', 'judge-1'],
    });

    const judgeEntries = entries.filter((entry) => entry.reason === 'battle_judge');
    assert.equal(judgeEntries.length, 1);
    assert.equal(judgeEntries[0].amount, 30);
});

test('v2 XP constants match locked reward rules', () => {
    assert.equal(OMS_V2_XP_BATTLE_WIN, 100);
    assert.equal(OMS_V2_XP_JUDGE_SEASON_BONUS, 30);
    assert.equal(OMS_V2_XP_OPEN_SESSION_MAX_PER_VOTER, 20);
    assert.equal(OMS_V2_OPEN_SESSION_VOTING_HOURS, 48);
    assert.equal(OMS_V2_XP_OPEN_DIALOGUE, 100);
});

test('v2 battle awards winner-takes-all +100 XP with zero loser or instant judge XP', () => {
    const entries = planV2BattleWinnerXp({
        battleId: 44,
        seasonId: 2,
        winnerUserId: 'winner-1',
    });

    assert.equal(entries.length, 1);
    assert.equal(entries[0].userId, 'winner-1');
    assert.equal(entries[0].amount, 100);
    assert.equal(entries[0].reason, 'battle_win');
    assert.equal(entries[0].battleId, 44);
    assert.equal(entries[0].idempotencyKey, 'v2:battle:44:win:winner-1');

    assert.deepEqual(
        planV2BattleWinnerXp({ battleId: 44, seasonId: 2, winnerUserId: null }),
        []
    );
});

test('v2 season-end judge batch awards +30 XP per battle and deduplicates', () => {
    const entries = planV2SeasonEndJudgeBatchXp({
        seasonId: 2,
        judgedBattles: [
            { battleId: 10, judgeUserId: 'j1' },
            { battleId: 10, judgeUserId: 'j1' },
            { battleId: 11, judgeUserId: 'j1' },
            { battleId: 12, judgeUserId: 'j2' },
        ],
    });

    assert.equal(entries.length, 3);
    const ledger = new Map<string, OmsXpLedgerDraft>();
    assert.equal(applyIdempotently(ledger, entries), 3);
    assert.equal(sumLedger(ledger, 'j1'), 60);
    assert.equal(sumLedger(ledger, 'j2'), 30);
    assert.equal(applyIdempotently(ledger, entries), 0);
});

test('v2 open session awards summed anonymous points and skips zero total', () => {
    assert.deepEqual(
        planV2OpenSessionXp({
            openSessionId: 5,
            seasonId: 2,
            presenterUserId: 'u1',
            totalPoints: 0,
        }),
        []
    );

    const entries = planV2OpenSessionXp({
        openSessionId: 5,
        seasonId: 2,
        presenterUserId: 'u1',
        totalPoints: 145,
    });
    assert.equal(entries.length, 1);
    assert.equal(entries[0].amount, 145);
    assert.equal(entries[0].reason, 'open_session');
    assert.equal(entries[0].openSessionId, 5);
    assert.equal(entries[0].battleId, null);
    assert.equal(entries[0].idempotencyKey, 'v2:open_session:5:u1');
});

test('v2 open dialogue awards flat +100 XP per unique participant (pair or trio)', () => {
    const entries = planV2OpenDialogueXp({
        openDialogueId: 8,
        seasonId: 2,
        participantUserIds: ['u1', 'u2', 'u3', 'u2'],
    });
    assert.equal(entries.length, 3);
    assert.deepEqual(
        entries.map((e) => [e.userId, e.amount, e.reason, e.openDialogueId]),
        [
            ['u1', 100, 'open_dialogue', 8],
            ['u2', 100, 'open_dialogue', 8],
            ['u3', 100, 'open_dialogue', 8],
        ]
    );
});

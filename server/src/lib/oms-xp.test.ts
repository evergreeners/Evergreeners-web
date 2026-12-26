import test from 'node:test';
import assert from 'node:assert/strict';
import {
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    computeFinalBattleResult,
    getBattleForfeitStateError,
    getBattleScoringStateError,
    isBattleParticipant,
    isValidJudgePairForBattle,
    parseJudgeScoreSubmission,
    resolveForfeitOutcome,
} from './oms-battle.js';

test('parseJudgeScoreSubmission accepts valid canonical and legacy score fields', () => {
    assert.deepEqual(
        parseJudgeScoreSubmission({
            memberAScore: 88,
            memberBScore: 75,
            feedback: '  Strong structure; challenge the premise earlier.  ',
        }),
        {
            ok: true,
            value: {
                memberAScore: 88,
                memberBScore: 75,
                feedback: 'Strong structure; challenge the premise earlier.',
            },
        }
    );

    assert.deepEqual(
        parseJudgeScoreSubmission({
            scoreA: '0',
            scoreB: '100',
            feedback: 'Clear feedback',
        }),
        {
            ok: true,
            value: { memberAScore: 0, memberBScore: 100, feedback: 'Clear feedback' },
        }
    );
});

test('parseJudgeScoreSubmission rejects out-of-range, non-integer, missing, and empty values', () => {
    const invalidInputs = [
        { memberAScore: -1, memberBScore: 50, feedback: 'ok' },
        { memberAScore: 101, memberBScore: 50, feedback: 'ok' },
        { memberAScore: 50.5, memberBScore: 50, feedback: 'ok' },
        { memberAScore: '', memberBScore: 50, feedback: 'ok' },
        { memberAScore: null, memberBScore: 50, feedback: 'ok' },
        { memberAScore: 50, memberBScore: 50, feedback: '   ' },
        { memberAScore: 50, memberBScore: 50 },
        { memberAScore: 50, memberBScore: 50, feedback: 'x'.repeat(1001) },
    ];

    for (const input of invalidInputs) {
        const result = parseJudgeScoreSubmission(input);
        assert.equal(result.ok, false, `Expected invalid input to be rejected: ${JSON.stringify(input)}`);
    }
});

test('computeFinalBattleResult does not finalize until both judges submit', () => {
    assert.equal(
        computeFinalBattleResult([{ memberAScore: 90, memberBScore: 80 }], 1, 2),
        null
    );
});

test('computeFinalBattleResult averages both judges and declares a winner', () => {
    const result = computeFinalBattleResult(
        [
            { memberAScore: 90, memberBScore: 70 },
            { memberAScore: 80, memberBScore: 60 },
        ],
        11,
        22
    );

    assert.ok(result);
    assert.equal(result.memberAAvgScore, 85);
    assert.equal(result.memberBAvgScore, 65);
    assert.equal(result.winnerMemberId, 11);
    assert.equal(result.isTie, false);
    assert.equal(result.scoresCount, 2);
});

test('computeFinalBattleResult returns a tie with no winner when averages are equal', () => {
    const result = computeFinalBattleResult(
        [
            { memberAScore: 80, memberBScore: 90 },
            { memberAScore: 90, memberBScore: 80 },
        ],
        11,
        22
    );

    assert.ok(result);
    assert.equal(result.memberAAvgScore, 85);
    assert.equal(result.memberBAvgScore, 85);
    assert.equal(result.winnerMemberId, null);
    assert.equal(result.isTie, true);
});

test('isValidJudgePairForBattle rejects self-judging and duplicate judges', () => {
    assert.equal(isValidJudgePairForBattle([3, 4], 1, 2), true);
    assert.equal(isValidJudgePairForBattle([1, 3], 1, 2), false);
    assert.equal(isValidJudgePairForBattle([3, 2], 1, 2), false);
    assert.equal(isValidJudgePairForBattle([3, 3], 1, 2), false);
    assert.equal(isValidJudgePairForBattle([3], 1, 2), false);
    assert.equal(isBattleParticipant(2, 1, 2), true);
    assert.equal(isBattleParticipant(3, 1, 2), false);
});

test('battle state guards prevent scoring after finalization or forfeit', () => {
    assert.equal(getBattleScoringStateError('scheduled'), null);
    assert.equal(getBattleScoringStateError('completed'), 'Battle result is already finalized.');
    assert.equal(getBattleScoringStateError('forfeit'), 'Cannot score a forfeited battle.');
    assert.equal(getBattleForfeitStateError('scheduled'), null);
    assert.equal(getBattleForfeitStateError('completed'), 'Battle is already finished.');
    assert.equal(getBattleForfeitStateError('forfeit'), 'Battle is already finished.');
});

test('resolveForfeitOutcome awards the win to the other participant', () => {
    assert.deepEqual(resolveForfeitOutcome(1, 2, 1), {
        ok: true,
        forfeitedByMemberId: 1,
        winnerMemberId: 2,
    });
    assert.deepEqual(resolveForfeitOutcome(1, 2, '2'), {
        ok: true,
        forfeitedByMemberId: 2,
        winnerMemberId: 1,
    });
    assert.equal(resolveForfeitOutcome(1, 2, 3).ok, false);
    assert.equal(resolveForfeitOutcome(1, 2, null).ok, false);
    assert.equal(resolveForfeitOutcome(1, 2, undefined).ok, false);
});

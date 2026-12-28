import test from 'node:test';
import assert from 'node:assert/strict';
import {
    computeSeasonAwards,
    getSeasonCompletionError,
    isSeasonCompleted,
    type SeasonEpisodeLike,
    type SeasonLeaderboardEntryLike,
} from './oms-season-awards.js';

function makeMember(
    overrides: Partial<SeasonLeaderboardEntryLike> & { memberId: number; name: string }
): SeasonLeaderboardEntryLike {
    return {
        userId: `user-${overrides.memberId}`,
        username: overrides.name.toLowerCase(),
        image: null,
        totalXp: 0,
        wins: 0,
        battlesCompleted: 0,
        judgedCount: 0,
        ...overrides,
    };
}

test('computeSeasonAwards picks top 3 by XP/wins, top judge by judgedCount, and best episode', () => {
    const leaderboard: SeasonLeaderboardEntryLike[] = [
        makeMember({ memberId: 1, name: 'Amina', totalXp: 320, wins: 2, judgedCount: 1 }),
        makeMember({ memberId: 2, name: 'Bala', totalXp: 460, wins: 3, judgedCount: 2 }),
        makeMember({ memberId: 3, name: 'Chidi', totalXp: 320, wins: 3, judgedCount: 4 }),
        makeMember({ memberId: 4, name: 'Dami', totalXp: 180, wins: 1, judgedCount: 3 }),
    ];
    const episodes: SeasonEpisodeLike[] = [
        {
            id: 9,
            title: 'AI Agents in Production',
            format: 'podcast',
            memberAId: 2,
            memberBId: 3,
            recordingUrl: 'https://example.com/ep-9',
        },
    ];

    const awards = computeSeasonAwards(leaderboard, episodes);
    assert.equal(awards.champion?.memberId, 2);
    assert.equal(awards.runnerUp?.memberId, 3);
    assert.equal(awards.thirdPlace?.memberId, 1);
    assert.equal(awards.bestJudge?.memberId, 3);
    assert.equal(awards.bestJudge?.judgedCount, 4);
    assert.deepEqual(awards.bestEpisode, {
        id: 9,
        title: 'AI Agents in Production',
        format: 'podcast',
        memberAId: 2,
        memberBId: 3,
        recordingUrl: 'https://example.com/ep-9',
    });
});

test('computeSeasonAwards returns nulls when roster is small or nobody has judged', () => {
    const leaderboard: SeasonLeaderboardEntryLike[] = [
        makeMember({ memberId: 1, name: 'Solo', totalXp: 140, wins: 1, judgedCount: 0 }),
    ];

    const awards = computeSeasonAwards(leaderboard, []);
    assert.equal(awards.champion?.memberId, 1);
    assert.equal(awards.runnerUp, null);
    assert.equal(awards.thirdPlace, null);
    assert.equal(awards.bestJudge, null);
    assert.equal(awards.bestEpisode, null);
});

test('getSeasonCompletionError blocks draft/unlocked and already-completed seasons', () => {
    assert.equal(
        getSeasonCompletionError({ status: 'draft', lockedAt: null }),
        'Season must be locked and drawn before it can be completed.'
    );
    assert.equal(
        getSeasonCompletionError({ status: 'completed', lockedAt: new Date() }),
        'Season is already completed.'
    );
    assert.equal(getSeasonCompletionError({ status: 'drawn', lockedAt: new Date() }), null);
    assert.equal(getSeasonCompletionError({ status: 'active', lockedAt: new Date() }), null);
});

test('isSeasonCompleted matches only completed status', () => {
    assert.equal(isSeasonCompleted('completed'), true);
    assert.equal(isSeasonCompleted('drawn'), false);
    assert.equal(isSeasonCompleted('draft'), false);
    assert.equal(isSeasonCompleted(null), false);
});

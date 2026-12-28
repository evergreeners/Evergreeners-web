import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateCurrentStreak,
    detectBackdatedDays,
    effectiveContributionCount,
    type ContributionDay,
} from './backdating.js';
import {
    computeNextBackdatingStrikeState,
    MAX_MONTHLY_BACKDATING_STRIKES,
} from './backdating-enforcement.js';
import { enforcePasswordLoginPolicy } from './auth-hooks.js';

function makeDays(entries: Array<[string, number, boolean?]>): ContributionDay[] {
    return entries.map(([date, contributionCount, backdated]) =>
        backdated ? { date, contributionCount, backdated } : { date, contributionCount }
    );
}

describe('backdating detection and streak integrity', () => {
    const now = new Date('2026-12-28T16:00:00Z');
    const prevSync = new Date('2026-12-28T15:00:00Z');

    it('flags a broken streak day patched days later via backdated commit', () => {
        const previousDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 2],
            ['2026-12-26', 1],
            ['2026-12-25', 0], // missed day, already observed after 36h grace
            ['2026-12-24', 3],
            ['2026-12-23', 4],
        ]);

        const incomingDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 2],
            ['2026-12-26', 1],
            ['2026-12-25', 2], // backdated commit pushed on Dec 28
            ['2026-12-24', 3],
            ['2026-12-23', 4],
        ]);

        const result = detectBackdatedDays({
            incomingDays,
            previousDays,
            previousSyncedAt: prevSync,
            mergedPullRequests: [],
            now,
        });

        assert.deepEqual(result.newlyFlaggedDates, ['2026-12-25']);
        assert.equal(effectiveContributionCount(result.days[3]), 0);
        // Streak only counts Dec 26-28 (3 days), NOT bridging across Dec 25 to Dec 23-24
        assert.equal(calculateCurrentStreak(result.days, now), 3);
    });

    it('preserves existing backdated flags on subsequent syncs', () => {
        const previousDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 2],
            ['2026-12-26', 1],
            ['2026-12-25', 2, true],
            ['2026-12-24', 3],
        ]);

        const incomingDays = makeDays([
            ['2026-12-28', 2],
            ['2026-12-27', 2],
            ['2026-12-26', 1],
            ['2026-12-25', 2],
            ['2026-12-24', 3],
        ]);

        const result = detectBackdatedDays({
            incomingDays,
            previousDays,
            previousSyncedAt: prevSync,
            mergedPullRequests: [],
            now,
        });

        assert.deepEqual(result.newlyFlaggedDates, []);
        assert.equal(result.days[3].backdated, true);
        assert.equal(calculateCurrentStreak(result.days, now), 3);
    });

    it('exempts a legitimate PR opened a week earlier and merged today', () => {
        const previousDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 1],
            ['2026-12-26', 1],
            ['2026-12-25', 0], // PR wasn't merged yet on Dec 25
            ['2026-12-24', 2],
        ]);

        const incomingDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 1],
            ['2026-12-26', 1],
            ['2026-12-25', 1], // appeared when PR merged on Dec 28
            ['2026-12-24', 2],
        ]);

        const result = detectBackdatedDays({
            incomingDays,
            previousDays,
            previousSyncedAt: prevSync,
            mergedPullRequests: [
                {
                    createdAt: '2026-12-21T10:00:00Z',
                    mergedAt: '2026-12-28T15:30:00Z',
                    commits: {
                        nodes: [
                            { commit: { authoredDate: '2026-12-25T14:00:00Z' } },
                        ],
                    },
                },
            ],
            now,
        });

        assert.deepEqual(result.newlyFlaggedDates, []);
        assert.deepEqual(result.exemptedPrDates, ['2026-12-25']);
        assert.equal(calculateCurrentStreak(result.days, now), 5);
    });

    it('exempts a PR opened after branch commits when it waited >= 24h before merge', () => {
        const previousDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 1],
            ['2026-12-26', 1],
            ['2026-12-25', 0],
            ['2026-12-24', 2],
        ]);

        const incomingDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 1],
            ['2026-12-26', 1],
            ['2026-12-25', 1],
            ['2026-12-24', 2],
        ]);

        const result = detectBackdatedDays({
            incomingDays,
            previousDays,
            previousSyncedAt: prevSync,
            mergedPullRequests: [
                {
                    // Commit authored Dec 25, PR opened Dec 27, merged Dec 28 (>24h later)
                    createdAt: '2026-12-27T12:00:00Z',
                    mergedAt: '2026-12-28T15:30:00Z',
                    commits: {
                        nodes: [
                            { commit: { authoredDate: '2026-12-25T18:00:00Z' } },
                        ],
                    },
                },
            ],
            now,
        });

        assert.deepEqual(result.newlyFlaggedDates, []);
        assert.deepEqual(result.exemptedPrDates, ['2026-12-25']);
        assert.equal(calculateCurrentStreak(result.days, now), 5);
    });

    it('does NOT exempt a same-day self-merged PR laundering backdated commits', () => {
        const previousDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 1],
            ['2026-12-26', 1],
            ['2026-12-25', 0],
            ['2026-12-24', 2],
        ]);

        const incomingDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 1],
            ['2026-12-26', 1],
            ['2026-12-25', 1],
            ['2026-12-24', 2],
        ]);

        const result = detectBackdatedDays({
            incomingDays,
            previousDays,
            previousSyncedAt: prevSync,
            mergedPullRequests: [
                {
                    // Opened & merged today within 5 minutes with a commit backdated to Dec 25
                    createdAt: '2026-12-28T15:25:00Z',
                    mergedAt: '2026-12-28T15:30:00Z',
                    commits: {
                        nodes: [
                            { commit: { authoredDate: '2026-12-25T14:00:00Z' } },
                        ],
                    },
                },
            ],
            now,
        });

        assert.deepEqual(result.newlyFlaggedDates, ['2026-12-25']);
        assert.equal(calculateCurrentStreak(result.days, now), 3);
    });

    it('respects the 36-hour grace window for yesterday and timezone offsets', () => {
        // Dec 27 ended at 2026-12-27T23:59:59.999Z; +36h is 2026-12-29T11:59:59.999Z
        const previousDays = makeDays([
            ['2026-12-28', 0],
            ['2026-12-27', 0],
            ['2026-12-26', 2],
        ]);

        const incomingDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-27', 1],
            ['2026-12-26', 2],
        ]);

        const result = detectBackdatedDays({
            incomingDays,
            previousDays,
            previousSyncedAt: prevSync,
            mergedPullRequests: [],
            now,
        });

        assert.deepEqual(result.newlyFlaggedDates, []);
        assert.equal(calculateCurrentStreak(result.days, now), 3);
    });

    it('does not flag historical days on first-time sync or when PR data is unavailable', () => {
        const incomingDays = makeDays([
            ['2026-12-28', 1],
            ['2026-12-25', 2],
        ]);

        const firstSync = detectBackdatedDays({
            incomingDays,
            previousDays: null,
            previousSyncedAt: null,
            mergedPullRequests: [],
            now,
        });
        assert.deepEqual(firstSync.newlyFlaggedDates, []);

        const missingPrData = detectBackdatedDays({
            incomingDays,
            previousDays: makeDays([['2026-12-28', 1], ['2026-12-25', 0]]),
            previousSyncedAt: prevSync,
            mergedPullRequests: null,
            now,
        });
        assert.deepEqual(missingPrData.newlyFlaggedDates, []);
    });

    it('suspends on the 3rd backdating strike in the same month and resets on a new month', () => {
        const s1 = computeNextBackdatingStrikeState({
            existingMonth: null,
            existingCount: 0,
            existingStrikes: [],
            newlyFlaggedDates: ['2026-12-10'],
            now: new Date('2026-12-12T10:00:00Z'),
        });
        assert.equal(s1.triggered, true);
        assert.equal(s1.strikeCount, 1);
        assert.equal(s1.shouldSuspend, false);

        const s2 = computeNextBackdatingStrikeState({
            existingMonth: s1.month,
            existingCount: s1.strikeCount,
            existingStrikes: s1.strikes,
            newlyFlaggedDates: ['2026-12-15'],
            now: new Date('2026-12-17T10:00:00Z'),
        });
        assert.equal(s2.strikeCount, 2);
        assert.equal(s2.shouldSuspend, false);

        const s3 = computeNextBackdatingStrikeState({
            existingMonth: s2.month,
            existingCount: s2.strikeCount,
            existingStrikes: s2.strikes,
            newlyFlaggedDates: ['2026-12-25'],
            now: new Date('2026-12-28T10:00:00Z'),
        });
        assert.equal(s3.strikeCount, MAX_MONTHLY_BACKDATING_STRIKES);
        assert.equal(s3.shouldSuspend, true);
        assert.ok(s3.suspendedReason?.includes('3 backdating incidents'));

        const nextMonth = computeNextBackdatingStrikeState({
            existingMonth: s3.month,
            existingCount: s3.strikeCount,
            existingStrikes: s3.strikes,
            newlyFlaggedDates: ['2027-01-02'],
            now: new Date('2027-01-05T10:00:00Z'),
        });
        assert.equal(nextMonth.month, '2027-01');
        assert.equal(nextMonth.strikeCount, 1);
        assert.equal(nextMonth.shouldSuspend, false);
    });

    it('blocks email sign-in for suspended accounts', async () => {
        await assert.rejects(
            () =>
                enforcePasswordLoginPolicy(
                    { path: '/sign-in/email', body: { email: 'user@example.com' } },
                    async () => ({ passwordLoginDisabled: false, isSuspended: true })
                ),
            (err: any) => err?.status === 'FORBIDDEN' || err?.statusCode === 403
        );
    });
});

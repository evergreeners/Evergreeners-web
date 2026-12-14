import assert from 'node:assert/strict';
import test from 'node:test';
import {
    computeWrappedStats,
    dayCountForYear,
    summarizeWrapped,
    type WrappedRawYear,
} from './wrapped-stats.js';

function buildRaw(overrides: Partial<WrappedRawYear> = {}): WrappedRawYear {
    return {
        year: 2025,
        generatedAt: '2026-01-02T00:00:00.000Z',
        source: 'github',
        gardener: {
            name: 'Ada Lovelace',
            username: 'ada',
            avatarUrl: null,
            joinedYear: 2020,
        },
        accountCreatedAt: '2020-03-01T00:00:00.000Z',
        days: [],
        breakdown: { commits: 0, pullRequests: 0, issues: 0, reviews: 0, restricted: 0 },
        repositories: [],
        previousYearTotal: null,
        followers: null,
        publicRepos: null,
        popularIssue: null,
        popularPullRequest: null,
        honours: { badges: [], goalsCompleted: 0, questsCompleted: 0 },
        ...overrides,
    };
}

test('dayCountForYear handles leap years', () => {
    assert.equal(dayCountForYear(2024), 366);
    assert.equal(dayCountForYear(2025), 365);
    assert.equal(dayCountForYear(2000), 366);
    assert.equal(dayCountForYear(1900), 365);
});

test('computes totals, consistency, streaks and peaks from a daily calendar', () => {
    const raw = buildRaw({
        days: [
            { date: '2025-01-01', count: 3, weekday: 3 },
            { date: '2025-01-02', count: 8, weekday: 4 },
            { date: '2025-01-03', count: 0, weekday: 5 },
            { date: '2025-01-04', count: 2, weekday: 6 },
            { date: '2025-01-05', count: 5, weekday: 0 },
        ],
    });

    const result = computeWrappedStats(raw, new Date('2026-01-02T00:00:00Z'));

    assert.equal(result.headline.totalContributions, 18);
    assert.equal(result.headline.activeDays, 4);
    assert.equal(result.headline.daysInScope, 365);
    assert.equal(result.headline.consistency, 1);
    assert.deepEqual(result.headline.busiestDay, { date: '2025-01-02', count: 8 });
    assert.equal(result.streaks.longest, 2);
    assert.equal(result.streaks.longestStart, '2025-01-01');
    assert.equal(result.streaks.longestEnd, '2025-01-02');
    assert.equal(result.calendar.days.length, 5);
    assert.equal(result.calendar.monthly[0].total, 18);
});

test('detects a trailing streak at the end of the year', () => {
    const raw = buildRaw({
        days: [
            { date: '2025-12-28', count: 1, weekday: 0 },
            { date: '2025-12-29', count: 1, weekday: 1 },
            { date: '2025-12-30', count: 1, weekday: 2 },
            { date: '2025-12-31', count: 1, weekday: 3 },
        ],
    });

    const result = computeWrappedStats(raw, new Date('2026-01-02T00:00:00Z'));
    assert.equal(result.streaks.yearEnd, 4);
    assert.equal(result.streaks.longest, 4);
});

test('measures the longest gap between active days', () => {
    const raw = buildRaw({
        days: [
            { date: '2025-01-01', count: 1, weekday: 3 },
            { date: '2025-02-15', count: 1, weekday: 6 },
        ],
    });

    const result = computeWrappedStats(raw, new Date('2026-01-02T00:00:00Z'));
    assert.equal(result.streaks.longestGapDays, 44);
});

test('picks The Constant archetype for a consistent streak keeper', () => {
    const days = Array.from({ length: 300 }, (_, i) => {
        const date = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
        return { date, count: 5, weekday: new Date(Date.UTC(2025, 0, 1 + i)).getUTCDay() };
    });

    const result = computeWrappedStats(buildRaw({ days }), new Date('2026-01-02T00:00:00Z'));
    assert.equal(result.identity.archetype.id, 'constant');
    assert.equal(result.identity.narrativeSource, 'template');
    assert.match(result.identity.narrative, /2025/);
});

test('scopes the year from GitHub account creation so January streaks survive', () => {
    const days = Array.from({ length: 120 }, (_, i) => {
        const date = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
        return { date, count: 3, weekday: new Date(Date.UTC(2025, 0, 1 + i)).getUTCDay() };
    });

    // Someone whose Evergreeners account is from June but whose GitHub history
    // starts in January must still get the full 120-day run.
    const result = computeWrappedStats(
        buildRaw({ days, githubCreatedAt: '2021-04-02T00:00:00Z' }),
        new Date('2026-01-02T00:00:00Z'),
    );
    assert.equal(result.streaks.longest, 120);
    assert.equal(result.streaks.longestStart, '2025-01-01');

    const scopedLate = computeWrappedStats(
        buildRaw({ days, accountCreatedAt: '2025-06-01T00:00:00Z', githubCreatedAt: null }),
        new Date('2026-01-02T00:00:00Z'),
    );
    // Without a GitHub start date the platform join date is the honest floor.
    assert.equal(scopedLate.headline.daysInScope, 214);
});

test('derives records, busiest week and the longest gap', () => {
    const days = [
        { date: '2025-03-03', count: 4 },
        { date: '2025-03-04', count: 9 },
        { date: '2025-03-05', count: 2 },
        { date: '2025-04-20', count: 7 },
    ].map((day) => ({
        ...day,
        weekday: new Date(`${day.date}T00:00:00Z`).getUTCDay(),
    }));

    const result = computeWrappedStats(buildRaw({ days }), new Date('2026-01-02T00:00:00Z'));
    assert.equal(result.records.topDays[0].date, '2025-03-04');
    assert.equal(result.records.busiestWeek?.total, 15);
    assert.equal(result.records.firstActive, '2025-03-03');
    assert.equal(result.records.lastActive, '2025-04-20');
    assert.equal(result.records.longestGap?.days, 45);
    assert.equal(result.records.longestGap?.start, '2025-03-06');
});

test('picks the Comeback archetype after a long gap', () => {
    const firstBlock = Array.from({ length: 59 }, (_, i) => {
        const date = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
        return { date, count: 2, weekday: new Date(Date.UTC(2025, 0, 1 + i)).getUTCDay() };
    });
    const secondBlock = Array.from({ length: 41 }, (_, i) => {
        const date = new Date(Date.UTC(2025, 7, 1 + i)).toISOString().slice(0, 10);
        return { date, count: 1, weekday: new Date(Date.UTC(2025, 7, 1 + i)).getUTCDay() };
    });

    const result = computeWrappedStats(
        buildRaw({ days: [...firstBlock, ...secondBlock] }),
        new Date('2026-01-02T00:00:00Z'),
    );
    assert.equal(result.identity.archetype.id, 'comeback');
});

test('weights languages by repository contributions', () => {
    const raw = buildRaw({
        repositories: [
            {
                nameWithOwner: 'ada/engine',
                url: 'https://github.com/ada/engine',
                contributions: 80,
                stars: 12,
                language: 'TypeScript',
                color: '#3178c6',
                languageSizes: [
                    { name: 'TypeScript', color: '#3178c6', size: 900 },
                    { name: 'Rust', color: '#dea584', size: 100 },
                ],
            },
            {
                nameWithOwner: 'ada/scripts',
                url: 'https://github.com/ada/scripts',
                contributions: 20,
                stars: 3,
                language: 'Python',
                color: '#3572A5',
            },
        ],
    });

    const result = computeWrappedStats(raw, new Date('2026-01-02T00:00:00Z'));
    assert.equal(result.languages[0].name, 'TypeScript');
    assert.equal(result.languages[0].percent, 72);
    assert.equal(result.repositories[0].nameWithOwner, 'ada/engine');
});

test('compares against the previous year', () => {
    const result = computeWrappedStats(
        buildRaw({
            days: [{ date: '2025-01-01', count: 150, weekday: 3 }],
            previousYearTotal: 100,
        }),
        new Date('2026-01-02T00:00:00Z'),
    );

    assert.equal(result.comparison.delta, 50);
    assert.equal(result.comparison.deltaPercent, 50);
    assert.equal(result.comparison.direction, 'up');
});

test('uses the account creation date for a partial first year', () => {
    const result = computeWrappedStats(
        buildRaw({
            year: 2025,
            accountCreatedAt: '2025-12-01T00:00:00.000Z',
            days: [
                { date: '2025-12-01', count: 1, weekday: 1 },
                { date: '2025-12-02', count: 1, weekday: 2 },
            ],
        }),
        new Date('2026-01-02T00:00:00Z'),
    );

    assert.equal(result.headline.daysInScope, 31);
    assert.equal(result.headline.consistency, 6);
});

test('summarizeWrapped returns the archive fields', () => {
    const result = computeWrappedStats(
        buildRaw({ days: [{ date: '2025-01-01', count: 4, weekday: 3 }] }),
        new Date('2026-01-02T00:00:00Z'),
    );
    const summary = summarizeWrapped(result);
    assert.equal(summary.year, 2025);
    assert.equal(summary.totalContributions, 4);
    assert.equal(summary.archetype.title, result.identity.archetype.title);
});

test('keeps repositories from offline snapshots that carry no counts', () => {
    const result = computeWrappedStats(
        buildRaw({
            source: 'fallback',
            days: [{ date: '2025-01-01', count: 4, weekday: 3 }],
            fallbackLanguages: [{ name: 'Go', color: '#00ADD8', size: 800 }],
            repositories: [
                {
                    nameWithOwner: 'ada/atlas',
                    url: 'https://github.com/ada/atlas',
                    contributions: 0,
                    stars: 0,
                    language: 'Go',
                    color: '#00ADD8',
                    languageSizes: [{ name: 'Go', color: '#00ADD8', size: 800 }],
                },
            ],
        }),
        new Date('2026-01-02T00:00:00Z'),
    );

    assert.equal(result.repositories.length, 1);
    assert.equal(result.repositories[0].nameWithOwner, 'ada/atlas');
    assert.equal(result.repositories[0].contributions, 0);
    assert.equal(result.languages[0].name, 'Go');
    assert.equal(result.languages[0].percent, 100);
});

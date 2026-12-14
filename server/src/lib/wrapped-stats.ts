// ─── Year Wrap: pure stats engine ─────────────────────────────────────────────
// No DB or network access. Everything here is deterministic so it can be unit
// tested and reused by the snapshot generator.
// Shape is documented in docs/features/year-wrap/DATA-MODEL.md.

export type WrappedSource = 'github' | 'fallback';

export interface WrappedDay {
    date: string;      // YYYY-MM-DD (UTC)
    count: number;
    weekday: number;   // 0 = Sunday
}

export interface WrappedRepoInput {
    nameWithOwner: string;
    url: string;
    contributions: number;
    stars: number;
    language: string | null;
    color: string | null;
    languageSizes?: { name: string; color: string; size: number }[];
}

export interface WrappedBadgeInput {
    id: string;
    name: string;
    rarity: string;
    earnedAt: string;
}

export interface WrappedRawYear {
    year: number;
    generatedAt: string;
    source: WrappedSource;
    gardener: {
        name: string;
        username: string;
        avatarUrl: string | null;
        joinedYear: number;
    };
    accountCreatedAt?: string | null;
    /** GitHub account creation date — the real start of a Gardener's code history. */
    githubCreatedAt?: string | null;
    days: WrappedDay[];
    breakdown: {
        commits: number;
        pullRequests: number;
        issues: number;
        reviews: number;
        restricted: number;
    };
    repositories: WrappedRepoInput[];
    /** Language totals to use when repositories carry no weights (offline fallback). */
    fallbackLanguages?: { name: string; color: string; size: number }[];
    previousYearTotal: number | null;
    followers: number | null;
    publicRepos: number | null;
    popularIssue: { title: string; url: string; repo: string } | null;
    popularPullRequest: { title: string; url: string; repo: string } | null;
    honours: {
        badges: WrappedBadgeInput[];
        goalsCompleted: number;
        questsCompleted: number;
    };
    /** GitHub-side identity, the "twin" of the Evergreeners Garden. */
    profile?: WrappedGithubProfile | null;
    /** People the Gardener reviewed, replied to, or was reviewed by this year. */
    collaborators?: WrappedCollaborator[];
    /** Close friends and inner circle (mutuals, watchlist Gardeners, top collaborators). */
    friends?: WrappedFriend[];
    /** Where this Gardener stands among the public Garden for the year. */
    standing?: WrappedStanding | null;
}

export interface WrappedProfileRepo {
    nameWithOwner: string;
    url: string;
    stars: number;
    language: string | null;
    color: string | null;
}

export interface WrappedOrganization {
    login: string;
    name: string | null;
    avatarUrl: string | null;
}

export interface WrappedGithubProfile {
    login: string;
    createdAt: string | null;
    accountAgeYears: number | null;
    followers: number;
    following: number;
    publicRepos: number;
    totalStars: number;
    topStarredRepos: WrappedProfileRepo[];
    organizations: WrappedOrganization[];
    lifetime: {
        mergedPullRequests: number;
        issues: number;
        reviews: number;
    } | null;
}

export interface WrappedCollaborator {
    login: string;
    name: string | null;
    avatarUrl: string | null;
    url: string;
    interactions: number;
    reviews: number;
    comments: number;
    mutual?: boolean;
    onEvergreeners?: boolean;
    inWatchlist?: boolean;
}

export interface WrappedFriend {
    login: string;
    name: string | null;
    avatarUrl: string | null;
    url: string;
    kind: 'close-friend' | 'mutual' | 'watchlist' | 'collaborator';
    interactions: number;
    onEvergreeners?: boolean;
}

export interface WrappedStandingPerson {
    name: string;
    username: string;
    avatarUrl: string | null;
    total: number;
}

export interface WrappedStanding {
    basis: 'year' | 'lifetime';
    rank: number;
    totalRanked: number;
    percentile: number;
    leader: WrappedStandingPerson | null;
    rivals: (WrappedStandingPerson & { delta: number })[];
    community: {
        gardeners: number;
        totalContributions: number;
        averageActiveDays: number;
    };
}

export interface WrappedRecords {
    topDays: { date: string; count: number; weekday: number }[];
    busiestWeek: { start: string; end: string; total: number } | null;
    longestGap: { start: string; end: string; days: number } | null;
    firstActive: string | null;
    lastActive: string | null;
}

export interface WrappedArchetype {
    id: string;
    title: string;
    description: string;
    traits: string[];
}

export interface WrapSnapshotData {
    version: 2;
    year: number;
    generatedAt: string;
    source: WrappedSource;

    gardener: {
        name: string;
        username: string;
        avatarUrl: string | null;
        joinedYear: number;
    };

    headline: {
        totalContributions: number;
        activeDays: number;
        daysInScope: number;
        consistency: number;
        evergreenScore: number;
        bestMonth: { month: number; label: string; total: number };
        busiestDay: { date: string; count: number };
        favouriteWeekday: { weekday: number; label: string; total: number };
    };

    streaks: {
        longest: number;
        longestStart: string | null;
        longestEnd: string | null;
        yearEnd: number;
        activeDays: number;
        longestGapDays: number;
    };

    breakdown: {
        commits: number;
        pullRequests: number;
        issues: number;
        reviews: number;
        restricted: number;
    };

    calendar: {
        days: { date: string; count: number; weekday: number }[];
        monthly: { month: number; label: string; total: number }[];
        weekdays: { weekday: number; label: string; total: number }[];
    };

    languages: { name: string; color: string; weight: number; percent: number }[];

    repositories: {
        nameWithOwner: string;
        url: string;
        contributions: number;
        stars: number;
        language: string | null;
        color: string | null;
    }[];

    comparison: {
        previousYear: number | null;
        previousTotal: number | null;
        delta: number | null;
        deltaPercent: number | null;
        direction: 'up' | 'down' | 'flat' | 'new';
    };

    highlights: {
        popularIssue: { title: string; url: string; repo: string } | null;
        popularPullRequest: { title: string; url: string; repo: string } | null;
    };

    honours: {
        badges: WrappedBadgeInput[];
        goalsCompleted: number;
        questsCompleted: number;
    };

    identity: {
        archetype: WrappedArchetype;
        narrative: string;
        narrativeSource: 'ai' | 'template';
    };

    social: {
        followers: number | null;
        publicRepos: number | null;
    };

    records: WrappedRecords;

    profile: WrappedGithubProfile | null;

    collaborators: WrappedCollaborator[];

    friends?: WrappedFriend[];

    standing: WrappedStanding | null;
}

export const MONTH_LABELS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];

export const WEEKDAY_LABELS = [
    'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

export function daysInYear(year: number): number {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

function isoDate(year: number, monthIndex: number, day: number): string {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dayOfYear(dateStr: string): number {
    const [y, m, d] = dateStr.split('-').map(Number);
    const start = Date.UTC(y, 0, 1);
    const current = Date.UTC(y, m - 1, d);
    return Math.floor((current - start) / 86400000) + 1;
}

function weekdayOf(dateStr: string): number {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDays(dateStr: string, days: number): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d) + days * 86400000);
    return next.toISOString().slice(0, 10);
}

function clampNumber(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
    return Math.round(value);
}

/**
 * Determine the first day of the year a snapshot actually covers. GitHub account
 * creation is the true start of a Gardener's code history; the Evergreeners join
 * date is only a fallback for offline snapshots. This keeps streaks intact even
 * for people who joined the platform mid-year.
 */
function scopeStart(year: number, historyStartedAt?: string | null): string {
    const jan1 = isoDate(year, 0, 1);
    if (!historyStartedAt) return jan1;
    const created = new Date(historyStartedAt);
    if (Number.isNaN(created.getTime())) return jan1;
    const createdDate = created.toISOString().slice(0, 10);
    return createdDate > jan1 ? createdDate : jan1;
}

function scopeEnd(year: number, now: Date): string {
    const dec31 = isoDate(year, 11, 31);
    const today = now.toISOString().slice(0, 10);
    return today < dec31 ? today : dec31;
}

function countScopeDays(start: string, end: string): number {
    if (start > end) return 0;
    const [sy, sm, sd] = start.split('-').map(Number);
    const [ey, em, ed] = end.split('-').map(Number);
    return Math.floor((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000) + 1;
}

function aggregateLanguages(
    repositories: WrappedRepoInput[],
    fallback?: { name: string; color: string; size: number }[],
): { name: string; color: string; weight: number; percent: number }[] {
    const totals = new Map<string, { color: string; weight: number }>();

    for (const repo of repositories) {
        const contributions = Math.max(0, repo.contributions);
        if (contributions === 0) continue;

        const sizes = (repo.languageSizes || []).filter((l) => l.size > 0);
        const totalSize = sizes.reduce((sum, l) => sum + l.size, 0);

        if (sizes.length > 0 && totalSize > 0) {
            for (const lang of sizes) {
                const share = (lang.size / totalSize) * contributions;
                const existing = totals.get(lang.name) || { color: lang.color, weight: 0 };
                totals.set(lang.name, { color: existing.color || lang.color, weight: existing.weight + share });
            }
        } else if (repo.language) {
            const existing = totals.get(repo.language) || { color: repo.color || '#22c55e', weight: 0 };
            totals.set(repo.language, { color: existing.color, weight: existing.weight + contributions });
        }
    }

    const totalWeight = [...totals.values()].reduce((sum, l) => sum + l.weight, 0);

    // Offline fallback: users.languages already carries aggregated sizes.
    if (totals.size === 0 && fallback) {
        for (const lang of fallback) {
            if (lang.size <= 0) continue;
            totals.set(lang.name, { color: lang.color || '#22c55e', weight: lang.size });
        }
        const fallbackWeight = [...totals.values()].reduce((sum, l) => sum + l.weight, 0);
        return [...totals.entries()]
            .map(([name, value]) => ({
                name,
                color: value.color,
                weight: round(value.weight),
                percent: fallbackWeight > 0 ? round((value.weight / fallbackWeight) * 100) : 0,
            }))
            .sort((a, b) => b.weight - a.weight)
            .slice(0, 6);
    }

    return [...totals.entries()]
        .map(([name, value]) => ({
            name,
            color: value.color,
            weight: round(value.weight),
            percent: totalWeight > 0 ? round((value.weight / totalWeight) * 100) : 0,
        }))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 6);
}

function computeStreaks(days: { date: string; count: number }[], start: string, end: string): {
    longest: number;
    longestStart: string | null;
    longestEnd: string | null;
    yearEnd: number;
    longestGapDays: number;
    longestGapStart: string | null;
    longestGapEnd: string | null;
} {
    if (start > end) {
        return {
            longest: 0, longestStart: null, longestEnd: null,
            yearEnd: 0, longestGapDays: 0, longestGapStart: null, longestGapEnd: null,
        };
    }

    const counts = new Map(days.map((d) => [d.date, d.count]));
    let longest = 0;
    let longestStart: string | null = null;
    let longestEnd: string | null = null;
    let run = 0;
    let runStart: string | null = null;
    let trailing = 0;
    let gap = 0;
    let gapStart: string | null = null;
    let longestGap = 0;
    let longestGapStart: string | null = null;
    let longestGapEnd: string | null = null;
    let hasActive = false;
    let cursor = start;

    while (cursor <= end) {
        const count = counts.get(cursor) || 0;
        if (count > 0) {
            // A gap only counts once activity resumes; this ignores leading and
            // trailing quiet stretches.
            if (hasActive && gap > longestGap) {
                longestGap = gap;
                longestGapStart = gapStart;
                longestGapEnd = addDays(cursor, -1);
            }
            gap = 0;
            gapStart = null;
            if (run === 0) runStart = cursor;
            run += 1;
            if (run > longest) {
                longest = run;
                longestStart = runStart;
                longestEnd = cursor;
            }
            hasActive = true;
        } else {
            if (gap === 0) gapStart = cursor;
            run = 0;
            runStart = null;
            gap += 1;
        }
        cursor = addDays(cursor, 1);
    }

    // Trailing streak at the end of the scope
    let back = end;
    while (back >= start) {
        const count = counts.get(back) || 0;
        if (count <= 0) break;
        trailing += 1;
        back = addDays(back, -1);
    }

    return {
        longest,
        longestStart,
        longestEnd,
        yearEnd: trailing,
        longestGapDays: longestGap,
        longestGapStart,
        longestGapEnd,
    };
}

function pickArchetype(input: {
    consistency: number;
    longestStreak: number;
    activeDays: number;
    total: number;
    commits: number;
    collaboration: number;
    bestMonthShare: number;
    longestGapDays: number;
    deltaPercent: number | null;
    previousTotal: number | null;
}): WrappedArchetype {
    const {
        consistency, longestStreak, activeDays, total, commits,
        collaboration, bestMonthShare, longestGapDays, deltaPercent, previousTotal,
    } = input;

    if (total === 0) {
        return {
            id: 'seedling',
            title: 'The Seedling',
            description: 'A quiet year in the garden. The soil is rested, and the next season is still yours to plant.',
            traits: ['Resting', 'Ready', 'Still growing'],
        };
    }

    if (consistency >= 75 && longestStreak >= 30) {
        return {
            id: 'constant',
            title: 'The Constant',
            description: 'You did not wait for motivation. You built a rhythm that outlasted the seasons, and the garden stayed green.',
            traits: ['Relentless', 'Consistent', 'Unshaken'],
        };
    }

    if (longestStreak >= 100) {
        return {
            id: 'streak_keeper',
            title: 'The Streak Keeper',
            description: 'A hundred days is not a habit. It is a decision repeated until it became part of who you are.',
            traits: ['Disciplined', 'Unbroken', 'On fire'],
        };
    }

    if (activeDays >= 200) {
        return {
            id: 'daily_gardener',
            title: 'The Daily Gardener',
            description: 'You showed up so often that showing up stopped being a choice. The garden grew because you kept returning.',
            traits: ['Present', 'Patient', 'Proven'],
        };
    }

    if (collaboration >= Math.max(30, commits * 0.25)) {
        return {
            id: 'collaborator',
            title: 'The Collaborator',
            description: 'Your year was measured in reviews, conversations, and unblocked teammates. The work moved because you pushed it forward.',
            traits: ['Generous', 'Sharp', 'Team-first'],
        };
    }

    if (bestMonthShare >= 0.4 && total >= 200) {
        return {
            id: 'monsoon',
            title: 'The Monsoon',
            description: 'You saved it up and let it pour. One month carried the year, and the garden drank every drop.',
            traits: ['Explosive', 'Focused', 'Unstoppable'],
        };
    }

    if (longestGapDays >= 30 && total >= 100) {
        return {
            id: 'comeback',
            title: 'The Comeback',
            description: 'You stepped away, then came back stronger. The garden does not remember the gap; it remembers the return.',
            traits: ['Resilient', 'Honest', 'Back'],
        };
    }

    if (previousTotal !== null && deltaPercent !== null && deltaPercent >= 50 && previousTotal > 0) {
        return {
            id: 'grower',
            title: 'The Grower',
            description: 'This year did not just repeat last year. It compounded it. You are clearly building something bigger than a streak.',
            traits: ['Rising', 'Building', 'Compounding'],
        };
    }

    return {
        id: 'cultivator',
        title: 'The Cultivator',
        description: 'You kept the garden alive. Not every season is a harvest, but every season you showed up counts.',
        traits: ['Steady', 'Curious', 'Growing'],
    };
}

function evergreenScore(input: {
    consistency: number;
    longestStreak: number;
    total: number;
    collaboration: number;
    repoCount: number;
}): number {
    const consistencyPart = clampNumber(input.consistency / 100, 0, 1) * 40;
    const streakPart = clampNumber(input.longestStreak / 100, 0, 1) * 20;
    const volumePart = clampNumber(Math.log10(input.total + 1) / 3, 0, 1) * 15;
    const collaborationPart = clampNumber(input.collaboration / 50, 0, 1) * 15;
    const breadthPart = clampNumber(input.repoCount / 10, 0, 1) * 10;
    return round(consistencyPart + streakPart + volumePart + collaborationPart + breadthPart);
}

function buildNarrative(data: {
    year: number;
    activeDays: number;
    longestStreak: number;
    total: number;
    topLanguage: string | null;
    topRepo: string | null;
    deltaPercent: number | null;
    archetype: WrappedArchetype;
}): string {
    const { year, activeDays, longestStreak, total, topLanguage, topRepo, deltaPercent, archetype } = data;

    if (total === 0) {
        return `In ${year}, the garden rested. No contributions were recorded, and that is allowed. Rest is part of the practice — the next season is still yours to plant.`;
    }

    const opener = `In ${year}, you showed up on ${activeDays} ${activeDays === 1 ? 'day' : 'days'} and logged ${total.toLocaleString()} contributions.`;
    const streakLine = longestStreak >= 7
        ? ` Your longest run was ${longestStreak} days straight — proof that momentum is built, not found.`
        : ` You kept finding your way back, even without a long streak.`;
    const craft = topLanguage
        ? ` Most of your craft went into ${topLanguage}${topRepo ? `, with ${topRepo} carrying the biggest share` : ''}.`
        : topRepo
            ? ` ${topRepo} carried the biggest share of your work.`
            : '';
    const comparison = deltaPercent !== null
        ? deltaPercent >= 0
            ? ` That is ${deltaPercent}% more than last year.`
            : ` That is ${Math.abs(deltaPercent)}% less than last year — a quieter season, not a lesser one.`
        : '';

    return `${opener}${streakLine}${craft}${comparison} ${archetype.description}`;
}

function computeRecords(
    days: { date: string; count: number; weekday: number }[],
    start: string,
    end: string,
    longestGap: { start: string | null; end: string | null; days: number },
): WrappedRecords {
    const active = days.filter((day) => day.count > 0);
    const topDays = [...active]
        .sort((a, b) => b.count - a.count || a.date.localeCompare(b.date))
        .slice(0, 5);

    const counts = new Map(days.map((day) => [day.date, day.count]));
    let busiestWeek: WrappedRecords['busiestWeek'] = null;
    let cursor = start;
    while (cursor <= end) {
        let total = 0;
        let probe = cursor;
        for (let offset = 0; offset < 7 && probe <= end; offset += 1) {
            total += counts.get(probe) || 0;
            probe = addDays(probe, 1);
        }
        if (!busiestWeek || total > busiestWeek.total) {
            busiestWeek = {
                start: cursor,
                end: addDays(probe, -1),
                total,
            };
        }
        cursor = addDays(cursor, 1);
    }

    return {
        topDays,
        busiestWeek: busiestWeek && busiestWeek.total > 0 ? busiestWeek : null,
        longestGap: longestGap.days > 0 && longestGap.start && longestGap.end
            ? { start: longestGap.start, end: longestGap.end, days: longestGap.days }
            : null,
        firstActive: active[0]?.date ?? null,
        lastActive: active[active.length - 1]?.date ?? null,
    };
}

export function computeWrappedStats(raw: WrappedRawYear, now: Date = new Date()): WrapSnapshotData {
    const year = raw.year;
    // GitHub account creation (not the Evergreeners join date) defines how far
    // back the year is in scope, so streaks that started on Jan 1 stay intact.
    const start = scopeStart(year, raw.githubCreatedAt ?? raw.accountCreatedAt);
    const end = scopeEnd(year, now);
    const daysInScope = countScopeDays(start, end);

    // Normalise + filter the calendar to the scope. Deduplicate defensively.
    const byDate = new Map<string, number>();
    for (const day of raw.days) {
        if (!day?.date || day.date < start || day.date > end) continue;
        byDate.set(day.date, Math.max(byDate.get(day.date) || 0, Number(day.count) || 0));
    }

    const days = [...byDate.entries()]
        .map(([date, count]) => ({ date, count, weekday: weekdayOf(date) }))
        .sort((a, b) => a.date.localeCompare(b.date));

    const total = days.reduce((sum, d) => sum + d.count, 0);
    const activeDays = days.filter((d) => d.count > 0).length;
    const consistency = daysInScope > 0 ? round((activeDays / daysInScope) * 100) : 0;

    const monthly = Array.from({ length: 12 }, (_, month) => {
        const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
        const totalForMonth = days
            .filter((d) => d.date.startsWith(prefix))
            .reduce((sum, d) => sum + d.count, 0);
        return { month, label: MONTH_LABELS[month], total: totalForMonth };
    }).filter((m) => {
        // Keep months that have started in the scope
        const monthStart = `${year}-${String(m.month + 1).padStart(2, '0')}-01`;
        return monthStart <= end && (year < now.getUTCFullYear() || m.month <= now.getUTCMonth());
    });

    const weekdays = Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        label: WEEKDAY_LABELS[weekday],
        total: days.filter((d) => d.weekday === weekday).reduce((sum, d) => sum + d.count, 0),
    }));

    const bestMonth = monthly.reduce(
        (best, m) => (m.total > best.total ? m : best),
        monthly[0] || { month: 0, label: MONTH_LABELS[0], total: 0 },
    );
    const favouriteWeekday = weekdays.reduce(
        (best, w) => (w.total > best.total ? w : best),
        weekdays[0],
    );
    const busiestDay = days.reduce(
        (best, d) => (d.count > best.count ? d : best),
        { date: start, count: 0, weekday: weekdayOf(start) },
    );

    const streak = computeStreaks(days, start, end);
    const records = computeRecords(days, start, end, {
        start: streak.longestGapStart,
        end: streak.longestGapEnd,
        days: streak.longestGapDays,
    });
    const repoCount = raw.repositories.filter((r) => r.contributions > 0).length;
    const collaboration = raw.breakdown.pullRequests + raw.breakdown.issues + raw.breakdown.reviews;
    const commitTotal = raw.breakdown.commits > 0 ? raw.breakdown.commits : total;
    const bestMonthShare = total > 0 ? bestMonth.total / total : 0;

    const previousTotal = raw.previousYearTotal;
    const delta = previousTotal === null ? null : total - previousTotal;
    const deltaPercent = previousTotal && previousTotal > 0
        ? round(((total - previousTotal) / previousTotal) * 100)
        : null;
    const direction: 'up' | 'down' | 'flat' | 'new' =
        previousTotal === null
            ? 'new'
            : previousTotal === 0
                ? total > 0 ? 'new' : 'flat'
                : delta! > 0 ? 'up' : delta! < 0 ? 'down' : 'flat';

    const archetype = pickArchetype({
        consistency,
        longestStreak: streak.longest,
        activeDays,
        total,
        commits: commitTotal,
        collaboration,
        bestMonthShare,
        longestGapDays: streak.longestGapDays,
        deltaPercent,
        previousTotal,
    });

    const languages = aggregateLanguages(raw.repositories, raw.fallbackLanguages);
    // Offline fallback snapshots have no per-repository counts. Keep the rooms
    // Gardener worked in (in sync order) rather than dropping the whole slide.
    const scoredRepositories = raw.repositories.filter((repo) => repo.contributions > 0);
    const repositories = (scoredRepositories.length > 0 ? scoredRepositories : raw.repositories)
        .sort((a, b) => b.contributions - a.contributions)
        .slice(0, 5)
        .map((repo) => ({
            nameWithOwner: repo.nameWithOwner,
            url: repo.url,
            contributions: repo.contributions,
            stars: repo.stars,
            language: repo.language,
            color: repo.color,
        }));

    const score = evergreenScore({
        consistency,
        longestStreak: streak.longest,
        total,
        collaboration,
        repoCount,
    });

    const narrative = buildNarrative({
        year,
        activeDays,
        longestStreak: streak.longest,
        total,
        topLanguage: languages[0]?.name || null,
        topRepo: repositories[0]?.nameWithOwner || null,
        deltaPercent,
        archetype,
    });

    return {
        version: 2,
        year,
        generatedAt: raw.generatedAt,
        source: raw.source,
        gardener: raw.gardener,
        headline: {
            totalContributions: total,
            activeDays,
            daysInScope,
            consistency,
            evergreenScore: score,
            bestMonth,
            busiestDay: { date: busiestDay.date, count: busiestDay.count },
            favouriteWeekday,
        },
        streaks: {
            longest: streak.longest,
            longestStart: streak.longestStart,
            longestEnd: streak.longestEnd,
            yearEnd: streak.yearEnd,
            activeDays,
            longestGapDays: streak.longestGapDays,
        },
        breakdown: {
            commits: raw.breakdown.commits,
            pullRequests: raw.breakdown.pullRequests,
            issues: raw.breakdown.issues,
            reviews: raw.breakdown.reviews,
            restricted: raw.breakdown.restricted,
        },
        calendar: { days, monthly, weekdays },
        languages,
        repositories,
        comparison: {
            previousYear: previousTotal === null ? null : year - 1,
            previousTotal,
            delta,
            deltaPercent,
            direction,
        },
        highlights: {
            popularIssue: raw.popularIssue,
            popularPullRequest: raw.popularPullRequest,
        },
        honours: raw.honours,
        identity: {
            archetype,
            narrative,
            narrativeSource: 'template',
        },
        social: {
            followers: raw.followers,
            publicRepos: raw.publicRepos,
        },
        records,
        profile: raw.profile || null,
        collaborators: raw.collaborators || [],
        friends: raw.friends || [],
        standing: raw.standing || null,
    };
}

/** Compact summary used by the archive list and community aggregation. */
export function summarizeWrapped(data: WrapSnapshotData) {
    return {
        year: data.year,
        totalContributions: data.headline.totalContributions,
        activeDays: data.headline.activeDays,
        consistency: data.headline.consistency,
        evergreenScore: data.headline.evergreenScore,
        longestStreak: data.streaks.longest,
        topLanguage: data.languages[0]?.name || null,
        archetype: data.identity.archetype,
        generatedAt: data.generatedAt,
    };
}

/** Number of days in the year, exposed for tests. */
export function dayCountForYear(year: number): number {
    return daysInYear(year);
}

export { dayOfYear };

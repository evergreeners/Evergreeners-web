// ─── Year Wrap types (mirror server/src/lib/wrapped-stats.ts) ─────────────────
// Keep in sync with docs/features/year-wrap/DATA-MODEL.md.

export interface WrappedArchetype {
    id: string;
    title: string;
    emoji: string;
    description: string;
    traits: string[];
}

export interface WrapSnapshotData {
    version: 1;
    year: number;
    generatedAt: string;
    source: 'github' | 'fallback';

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
        badges: { id: string; name: string; rarity: string; earnedAt: string }[];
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
}

export interface WrappedSummary {
    year: number;
    totalContributions: number;
    activeDays: number;
    consistency: number;
    evergreenScore: number;
    longestStreak: number;
    topLanguage: string | null;
    archetype: WrappedArchetype;
    generatedAt: string;
}

export interface WrappedYearEntry {
    year: number;
    generated: boolean;
    inProgress: boolean;
    summary: WrappedSummary | null;
    shared: boolean;
    shareSlug: string | null;
    views: number;
    generatedAt: string | null;
}

export interface WrappedArchiveResponse {
    years: WrappedYearEntry[];
    currentYear: number;
    wrapSeason: boolean;
}

export interface WrappedResponse {
    wrapped: WrapSnapshotData;
    summary: WrappedSummary;
    meta: {
        shareSlug: string | null;
        views: number;
        generatedAt: string | null;
        source: string;
        generated?: boolean;
        stale?: boolean;
    };
}

export interface WrappedPublicResponse {
    wrapped: WrapSnapshotData;
    owner: { name: string; username: string; avatarUrl: string | null };
    meta: { views: number; sharedAt: string | null; slug: string };
}

export interface CommunityLanguage {
    name: string;
    color: string;
    weight: number;
    percent: number;
}

export interface CommunityWrapped {
    year: number;
    gardeners: number;
    totalContributions: number;
    totalActiveDays: number;
    averageConsistency: number;
    longestStreak: { value: number; username: string } | null;
    topLanguages: CommunityLanguage[];
    topRepositories: { nameWithOwner: string; url: string; contributions: number }[];
    busiestDay: { date: string; count: number } | null;
    archetypes: { id: string; title: string; emoji: string; count: number }[];
    generatedAt: string;
}

export interface WrappedShareResponse {
    success: boolean;
    slug: string;
    url: string;
    sharedAt: string;
    alreadyShared: boolean;
}

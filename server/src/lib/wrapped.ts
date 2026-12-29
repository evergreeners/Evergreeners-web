// ─── Year Wrap: GitHub fetch, snapshot generation and public sharing ──────────
// See docs/features/year-wrap/PLAN.md and docs/features/year-wrap/DATA-MODEL.md.

import { randomBytes } from 'crypto';
import { and, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { BADGES } from '../badges/badge-definitions.js';
import {
    computeWrappedStats,
    summarizeWrapped,
    type WrapSnapshotData,
    type WrappedCollaborator,
    type WrappedFriend,
    type WrappedGithubProfile,
    type WrappedOrganization,
    type WrappedProfileRepo,
    type WrappedRawYear,
    type WrappedRepoInput,
    type WrappedStanding,
} from './wrapped-stats.js';

const GITHUB_GRAPHQL = 'https://api.github.com/graphql';
const MIN_YEAR = 2008;
const CURRENT_YEAR_REFRESH_MS = 6 * 60 * 60 * 1000;
const SNAPSHOT_VERSION = 4;
const COMMUNITY_CACHE_MS = 5 * 60 * 1000;

export interface WrappedSnapshotRow {
    id: string;
    userId: string;
    year: number;
    data: WrapSnapshotData;
    version: number;
    generatedAt: Date;
    updatedAt: Date;
    source: string;
    shareSlug: string | null;
    sharedAt: Date | null;
    views: number;
}

export type GenerationSource = 'manual' | 'cron' | 'fallback';

function publicBaseUrl(): string {
    const candidate =
        process.env.PUBLIC_APP_URL ||
        process.env.APP_URL ||
        process.env.BETTER_AUTH_URL ||
        'https://evergreeners.dev';
    return candidate.replace(/\/+$/, '');
}

export function wrappedPublicUrl(slug: string): string {
    return `${publicBaseUrl()}/w/${slug}`;
}

export function currentYearUtc(): number {
    return new Date().getUTCFullYear();
}

export function isWrapSeason(date: Date = new Date()): boolean {
    const month = date.getUTCMonth(); // 0-indexed
    const day = date.getUTCDate();
    return (month === 10 && day >= 15) || month === 11 || (month === 0 && day <= 15);
}

export function validateWrappedYear(year: number): number | null {
    if (!Number.isInteger(year)) return null;
    if (year < MIN_YEAR || year > currentYearUtc()) return null;
    return year;
}

function yearRange(year: number, now: Date): { from: string; to: string; prevFrom: string; prevTo: string } {
    const from = `${year}-01-01T00:00:00Z`;
    const dec31 = `${year}-12-31T23:59:59Z`;
    const to = year < now.getUTCFullYear() ? dec31 : now.toISOString();
    const prevYear = year - 1;
    return {
        from,
        to,
        prevFrom: `${prevYear}-01-01T00:00:00Z`,
        prevTo: `${prevYear}-12-31T23:59:59Z`,
    };
}

interface GithubYearResponse {
    login: string;
    name: string | null;
    avatarUrl: string;
    days: { date: string; count: number }[];
    startDate: string;
    endDate: string;
    totalContributions: number;
    breakdown: {
        commits: number;
        pullRequests: number;
        issues: number;
        reviews: number;
        restricted: number;
    };
    repositories: WrappedRepoInput[];
    previousYearTotal: number;
    followers: number;
    following: number;
    publicRepos: number;
    popularIssue: { title: string; url: string; repo: string } | null;
    popularPullRequest: { title: string; url: string; repo: string } | null;
    githubCreatedAt: string | null;
    profile: WrappedGithubProfile;
    collaborators: WrappedCollaborator[];
}

function personKey(login: string): string {
    return login.trim().toLowerCase();
}

function isBot(login: string): boolean {
    return /\[bot\]$/i.test(login)
        || /(^|[-_])bot([-_]|$)/i.test(login)
        || /copilot/i.test(login)
        || /^(dependabot|renovate|github-actions|codecov)$/i.test(login);
}

/** Year-scoped GitHub GraphQL query. Does not touch the database. */
export async function fetchGithubWrappedYear(
    username: string,
    token: string,
    year: number,
    now: Date = new Date(),
): Promise<GithubYearResponse> {
    const { from, to, prevFrom, prevTo } = yearRange(year, now);
    const fromDay = from.slice(0, 10);
    const toDay = to.slice(0, 10);

    const query = `
        query EvergreenersWrapped(
            $username: String!
            $from: DateTime!
            $to: DateTime!
            $gitFrom: GitTimestamp!
            $gitTo: GitTimestamp!
            $prevFrom: DateTime!
            $prevTo: DateTime!
            $collabQuery: String!
            $reviewedQuery: String!
            $involvedQuery: String!
            $mergedQuery: String!
            $issuesQuery: String!
            $reviewsQuery: String!
        ) {
            user(login: $username) {
                login
                name
                avatarUrl
                createdAt
                followers { totalCount }
                following { totalCount }
                repositories(privacy: PUBLIC, ownerAffiliations: [OWNER], isFork: false) { totalCount }
                topRepos: repositories(first: 30, privacy: PUBLIC, ownerAffiliations: [OWNER], isFork: false, orderBy: { field: STARGAZERS, direction: DESC }) {
                    nodes {
                        nameWithOwner
                        url
                        stargazerCount
                        primaryLanguage { name color }
                    }
                }
                year: contributionsCollection(from: $from, to: $to) {
                    totalCommitContributions
                    totalIssueContributions
                    totalPullRequestContributions
                    totalPullRequestReviewContributions
                    restrictedContributionsCount
                    contributionCalendar {
                        totalContributions
                        weeks {
                            contributionDays { date contributionCount }
                        }
                    }
                    commitContributionsByRepository(maxRepositories: 100) {
                        contributions { totalCount }
                        repository {
                            nameWithOwner
                            url
                            stargazerCount
                            isFork
                            primaryLanguage { name color }
                            languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
                                edges { size node { name color } }
                            }
                        }
                    }
                    sharedRepos: commitContributionsByRepository(maxRepositories: 12) {
                        repository {
                            isFork
                            defaultBranchRef {
                                target {
                                    ... on Commit {
                                        history(first: 30, since: $gitFrom, until: $gitTo) {
                                            nodes {
                                                author {
                                                    user { login name avatarUrl url }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    popularIssueContribution {
                        issue { title url number repository { nameWithOwner } }
                    }
                    popularPullRequestContribution {
                        pullRequest { title url number repository { nameWithOwner } }
                    }
                }
                previous: contributionsCollection(from: $prevFrom, to: $prevTo) {
                    contributionCalendar { totalContributions }
                }
            }
            merged: search(query: $mergedQuery, type: ISSUE) { issueCount }
            lifetimeIssues: search(query: $issuesQuery, type: ISSUE) { issueCount }
            lifetimeReviews: search(query: $reviewsQuery, type: ISSUE) { issueCount }
            collabs: search(query: $collabQuery, type: ISSUE, first: 30) {
                nodes {
                    ... on PullRequest {
                        reviews(first: 20) { nodes { author { login avatarUrl url } } }
                        comments(first: 20) { nodes { author { login avatarUrl url } } }
                    }
                    ... on Issue {
                        comments(first: 20) { nodes { author { login avatarUrl url } } }
                    }
                }
            }
            reviewed: search(query: $reviewedQuery, type: ISSUE, first: 20) {
                nodes {
                    ... on PullRequest {
                        author { login avatarUrl url }
                    }
                }
            }
            involved: search(query: $involvedQuery, type: ISSUE, first: 30) {
                nodes {
                    ... on PullRequest {
                        author { login avatarUrl url }
                        comments(first: 15) { nodes { author { login avatarUrl url } } }
                    }
                    ... on Issue {
                        author { login avatarUrl url }
                        comments(first: 15) { nodes { author { login avatarUrl url } } }
                    }
                }
            }
        }
    `;

    const variables = {
        username,
        from,
        to,
        gitFrom: from,
        gitTo: to,
        prevFrom,
        prevTo,
        collabQuery: `author:${username} created:${fromDay}..${toDay}`,
        reviewedQuery: `reviewed-by:${username} type:pr created:${fromDay}..${toDay}`,
        involvedQuery: `involves:${username} created:${fromDay}..${toDay}`,
        mergedQuery: `author:${username} is:pr is:merged`,
        issuesQuery: `author:${username} is:issue`,
        reviewsQuery: `reviewed-by:${username} type:pr`,
    };

    const response = await fetch(GITHUB_GRAPHQL, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'Evergreeners-Wrapped',
        },
        body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`GitHub GraphQL failed (${response.status}): ${text.slice(0, 200)}`);
    }

    const payload: any = await response.json();
    const user = payload.data?.user;
    if (!user) {
        throw new Error(payload.errors?.[0]?.message || `GitHub user @${username} was not found`);
    }
    if (payload.errors?.length) {
        // Search can be rate-limited without invalidating the year calendar.
        console.warn('[Wrapped] GitHub partial errors:', payload.errors.map((e: any) => e?.message).slice(0, 2));
    }

    const collection = user.year;
    const days: { date: string; count: number }[] = [];
    for (const week of collection.contributionCalendar?.weeks || []) {
        for (const day of week?.contributionDays || []) {
            if (day?.date) {
                days.push({ date: day.date, count: Number(day.contributionCount) || 0 });
            }
        }
    }

    const repositories: WrappedRepoInput[] = (collection.commitContributionsByRepository || [])
        .map((row: any) => {
            const repo = row?.repository;
            if (!repo?.nameWithOwner) return null;
            const languageSizes = (repo.languages?.edges || [])
                .filter((edge: any) => edge?.node?.name)
                .map((edge: any) => ({
                    name: edge.node.name,
                    color: edge.node.color || '#22c55e',
                    size: Number(edge.size) || 0,
                }));
            return {
                nameWithOwner: repo.nameWithOwner,
                url: repo.url || `https://github.com/${repo.nameWithOwner}`,
                contributions: Number(row.contributions?.totalCount) || 0,
                stars: Number(repo.stargazerCount) || 0,
                language: repo.primaryLanguage?.name || languageSizes[0]?.name || null,
                color: repo.primaryLanguage?.color || languageSizes[0]?.color || null,
                languageSizes,
            } satisfies WrappedRepoInput;
        })
        .filter(Boolean) as WrappedRepoInput[];

    const popularIssue = collection.popularIssueContribution?.issue
        ? {
            title: collection.popularIssueContribution.issue.title,
            url: collection.popularIssueContribution.issue.url,
            repo: collection.popularIssueContribution.issue.repository?.nameWithOwner || '',
        }
        : null;

    const popularPullRequest = collection.popularPullRequestContribution?.pullRequest
        ? {
            title: collection.popularPullRequestContribution.pullRequest.title,
            url: collection.popularPullRequestContribution.pullRequest.url,
            repo: collection.popularPullRequestContribution.pullRequest.repository?.nameWithOwner || '',
        }
        : null;

    // ── GitHub twin: the profile behind the year ───────────────────────────────
    const topRepos = (user.topRepos?.nodes || [])
        .filter((repo: any) => repo?.nameWithOwner)
        .map((repo: any) => ({
            nameWithOwner: repo.nameWithOwner,
            url: repo.url || `https://github.com/${repo.nameWithOwner}`,
            stars: Number(repo.stargazerCount) || 0,
            language: repo.primaryLanguage?.name || null,
            color: repo.primaryLanguage?.color || null,
        }));

    // Organizations need the read:org scope, which most Gardeners never grant.
    // The twin stands on public profile facts instead.
    const organizations: WrappedOrganization[] = [];

    const createdAt = user.createdAt || null;
    const accountAgeYears = createdAt
        ? Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / (365.25 * 86400000)))
        : null;

    const profile: WrappedGithubProfile = {
        login: user.login,
        createdAt,
        accountAgeYears,
        followers: Number(user.followers?.totalCount) || 0,
        following: Number(user.following?.totalCount) || 0,
        publicRepos: Number(user.repositories?.totalCount) || 0,
        totalStars: topRepos.reduce((sum: number, repo: WrappedProfileRepo) => sum + repo.stars, 0),
        topStarredRepos: topRepos.slice(0, 6),
        organizations,
        lifetime: payload.data?.merged
            ? {
                mergedPullRequests: Number(payload.data.merged.issueCount) || 0,
                issues: Number(payload.data.lifetimeIssues?.issueCount) || 0,
                reviews: Number(payload.data.lifetimeReviews?.issueCount) || 0,
            }
            : null,
    };

    // ── The people in your year ────────────────────────────────────────────────
    const collaboration = new Map<string, WrappedCollaborator>();
    const fromThem = new Set<string>();
    const toThem = new Set<string>();
    const addInteraction = (author: any, kind: 'review' | 'comment', direction: 'from' | 'to') => {
        const login = typeof author?.login === 'string' ? author.login : '';
        if (!login || personKey(login) === personKey(username) || isBot(login)) return;
        const key = personKey(login);
        if (direction === 'from') fromThem.add(key);
        else toThem.add(key);
        const existing = collaboration.get(key) || {
            login,
            name: author.name || null,
            avatarUrl: author.avatarUrl || null,
            url: author.url || `https://github.com/${login}`,
            interactions: 0,
            reviews: 0,
            comments: 0,
            mutual: false,
        };
        existing.interactions += 1;
        if (kind === 'review') existing.reviews += 1;
        else existing.comments += 1;
        existing.mutual = fromThem.has(key) && toThem.has(key);
        collaboration.set(key, existing);
    };

    for (const node of payload.data?.collabs?.nodes || []) {
        for (const review of node?.reviews?.nodes || []) addInteraction(review?.author, 'review', 'from');
        for (const comment of node?.comments?.nodes || []) addInteraction(comment?.author, 'comment', 'from');
    }
    // The other direction: people whose work you reviewed this year.
    for (const node of payload.data?.reviewed?.nodes || []) {
        addInteraction(node?.author, 'review', 'to');
    }
    // Issues & PRs you were both involved in.
    for (const node of payload.data?.involved?.nodes || []) {
        addInteraction(node?.author, 'comment', 'to');
        for (const comment of node?.comments?.nodes || []) addInteraction(comment?.author, 'comment', 'from');
    }
    // People who committed to the same non-fork repositories this year.
    for (const entry of collection.sharedRepos || []) {
        if (entry?.repository?.isFork) continue;
        const commits = entry?.repository?.defaultBranchRef?.target?.history?.nodes || [];
        const seenInRepo = new Set<string>();
        for (const commit of commits) {
            const authorUser = commit?.author?.user;
            const login = typeof authorUser?.login === 'string' ? authorUser.login : '';
            if (!login || seenInRepo.has(personKey(login))) continue;
            seenInRepo.add(personKey(login));
            addInteraction(authorUser, 'comment', 'to');
        }
    }

    const collaborators = [...collaboration.values()]
        .sort((a, b) => b.interactions - a.interactions || a.login.localeCompare(b.login))
        .slice(0, 8);

    return {
        login: user.login,
        name: user.name,
        avatarUrl: user.avatarUrl,
        days,
        startDate: from,
        endDate: to,
        totalContributions: Number(collection.contributionCalendar?.totalContributions) || 0,
        breakdown: {
            commits: Number(collection.totalCommitContributions) || 0,
            pullRequests: Number(collection.totalPullRequestContributions) || 0,
            issues: Number(collection.totalIssueContributions) || 0,
            reviews: Number(collection.totalPullRequestReviewContributions) || 0,
            restricted: Number(collection.restrictedContributionsCount) || 0,
        },
        repositories,
        previousYearTotal: Number(user.previous?.contributionCalendar?.totalContributions) || 0,
        followers: Number(user.followers?.totalCount) || 0,
        following: Number(user.following?.totalCount) || 0,
        publicRepos: Number(user.repositories?.totalCount) || 0,
        popularIssue,
        popularPullRequest,
        githubCreatedAt: createdAt,
        profile,
        collaborators,
    };
}

/** Build a snapshot from a template when GitHub is unavailable. */
function buildFallbackRaw(user: any, year: number, honours: WrappedRawYear['honours']): WrappedRawYear | null {
    const storedDays: any[] = Array.isArray(user.contributionData) ? user.contributionData : [];
    const days = storedDays
        .filter((day) => typeof day?.date === 'string' && day.date.startsWith(`${year}-`))
        .map((day) => ({
            date: day.date.slice(0, 10),
            count: Number(day.contributionCount ?? day.count) || 0,
            weekday: new Date(`${day.date.slice(0, 10)}T00:00:00Z`).getUTCDay(),
        }));

    if (days.length === 0) return null;

    const projects: any[] = Array.isArray(user.projectsData) ? user.projectsData : [];
    const repositories: WrappedRepoInput[] = projects
        .filter((project) => project?.nameWithOwner)
        .map((project) => {
            const edges = project.languages?.edges || [];
            const languageSizes = edges
                .filter((edge: any) => edge?.node?.name)
                .map((edge: any) => ({
                    name: edge.node.name,
                    color: edge.node.color || '#22c55e',
                    size: Number(edge.size) || 0,
                }));
            return {
                nameWithOwner: project.nameWithOwner,
                url: project.url || `https://github.com/${project.nameWithOwner}`,
                contributions: 0,
                stars: 0,
                language: languageSizes[0]?.name || null,
                color: languageSizes[0]?.color || null,
                languageSizes,
            };
        });

    const rawLanguages: any[] = Array.isArray(user.languages) ? user.languages : [];
    const fallbackLanguages = rawLanguages
        .filter((lang) => lang?.name)
        .map((lang) => ({
            name: lang.name,
            color: lang.color || '#22c55e',
            size: Number(lang.value ?? lang.size) || 0,
        }));

    const total = days.reduce((sum, day) => sum + day.count, 0);

    return {
        year,
        generatedAt: new Date().toISOString(),
        source: 'fallback',
        gardener: {
            name: user.name,
            username: user.username || user.name || 'gardener',
            avatarUrl: user.image || null,
            joinedYear: user.createdAt ? new Date(user.createdAt).getUTCFullYear() : year,
        },
        accountCreatedAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
        githubCreatedAt: null,
        days,
        breakdown: { commits: total, pullRequests: 0, issues: 0, reviews: 0, restricted: 0 },
        repositories,
        fallbackLanguages,
        previousYearTotal: null,
        followers: null,
        publicRepos: null,
        popularIssue: null,
        popularPullRequest: null,
        honours,
        profile: null,
        collaborators: [],
        standing: null,
    };
}

async function loadHonours(userId: string, year: number): Promise<WrappedRawYear['honours']> {
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));

    const [badgeRows, goalRows, questRows] = await Promise.all([
        db.select()
            .from(schema.userBadges)
            .where(and(
                eq(schema.userBadges.userId, userId),
                gte(schema.userBadges.earnedAt, start),
                lte(schema.userBadges.earnedAt, end),
            )),
        db.select({ id: schema.goals.id })
            .from(schema.goals)
            .where(and(
                eq(schema.goals.userId, userId),
                eq(schema.goals.completed, true),
                gte(schema.goals.updatedAt, start),
                lte(schema.goals.updatedAt, end),
            )),
        db.select({ id: schema.userQuests.id })
            .from(schema.userQuests)
            .where(and(
                eq(schema.userQuests.userId, userId),
                eq(schema.userQuests.status, 'completed'),
                gte(schema.userQuests.completedAt, start),
                lte(schema.userQuests.completedAt, end),
            )),
    ]);

    const byId = new Map(BADGES.map((badge) => [badge.id, badge]));
    const badges = badgeRows
        .map((row) => {
            const definition = byId.get(row.badgeId);
            return {
                id: row.badgeId,
                name: definition?.name || row.badgeId,
                rarity: definition?.rarity || 'common',
                earnedAt: row.earnedAt.toISOString(),
            };
        })
        .sort((a, b) => a.earnedAt.localeCompare(b.earnedAt));

    return {
        badges,
        goalsCompleted: goalRows.length,
        questsCompleted: questRows.length,
    };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('AI narrative timed out')), ms);
        promise.then(
            (value) => { clearTimeout(timer); resolve(value); },
            (error) => { clearTimeout(timer); reject(error); },
        );
    });
}

async function maybeGenerateNarrative(data: WrapSnapshotData): Promise<WrapSnapshotData> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return data;

    const prompt = `You are the voice of Evergreeners, a developer consistency platform. Write a year-wrap paragraph for one Gardener.

Facts (do not invent anything else):
- Year: ${data.year}
- Contributions: ${data.headline.totalContributions}
- Active days: ${data.headline.activeDays} of ${data.headline.daysInScope}
- Longest streak: ${data.streaks.longest} days
- Consistency: ${data.headline.consistency}%
- Top language: ${data.languages[0]?.name || 'not recorded'}
- Top repository: ${data.repositories[0]?.nameWithOwner || 'not recorded'}
- Pull requests: ${data.breakdown.pullRequests}, issues: ${data.breakdown.issues}, reviews: ${data.breakdown.reviews}
- Archetype: ${data.identity.archetype.title}
- Previous year total: ${data.comparison.previousTotal ?? 'unknown'}

Write warm, specific, second-person prose in exactly 2 sentences (maximum 55 words). No emojis, no markdown, no quotation marks, no headings. Do not repeat the archetype description verbatim. Output plain text only.`;

    try {
        const { GoogleGenerativeAI } = await import('@google/generative-ai');
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
        const result = await withTimeout(model.generateContent(prompt), 12000);
        const text = result.response.text().trim().replace(/\s+/g, ' ');
        if (text.length > 20) {
            return {
                ...data,
                identity: { ...data.identity, narrative: text, narrativeSource: 'ai' },
            };
        }
    } catch (error) {
        console.warn('[Wrapped] AI narrative unavailable, using template:', error instanceof Error ? error.message : error);
    }

    return data;
}

type StandingRow = {
    userId: string;
    name: string;
    username: string;
    image: string | null;
    total: number;
    activeDays: number;
    isSelf: boolean;
};

/**
 * Where this Gardener stands. Prefers year-scoped snapshots when enough people
 * have wrapped that year; otherwise falls back to the Garden's all-time table so
 * the slide is never empty. Deltas are always computed against the same basis.
 */
async function enrichFriends(
    userId: string,
    collaborators: WrappedCollaborator[],
): Promise<{ collaborators: WrappedCollaborator[]; friends: WrappedFriend[] }> {
    const watchRows = await db
        .select({
            githubUsername: schema.watchlist.githubUsername,
            displayName: schema.watchlist.displayName,
            avatarUrl: schema.watchlist.avatarUrl,
        })
        .from(schema.watchlist)
        .where(eq(schema.watchlist.userId, userId));

    const watchByKey = new Map(watchRows.map((row) => [personKey(row.githubUsername), row]));
    const allKeys = Array.from(
        new Set([
            ...collaborators.map((c) => personKey(c.login)),
            ...watchRows.map((w) => personKey(w.githubUsername)),
        ]),
    );

    const evergreenSet = new Set<string>();
    if (allKeys.length > 0) {
        const matchingUsers = await db
            .select({ username: schema.users.username })
            .from(schema.users)
            .where(inArray(sql`lower(${schema.users.username})`, allKeys));
        for (const u of matchingUsers) {
            if (u.username) evergreenSet.add(personKey(u.username));
        }
    }

    const enrichedCollaborators = collaborators.map((c) => {
        const key = personKey(c.login);
        return {
            ...c,
            onEvergreeners: evergreenSet.has(key),
            inWatchlist: watchByKey.has(key),
        };
    });

    const friendMap = new Map<string, { friend: WrappedFriend; score: number }>();

    for (const c of enrichedCollaborators) {
        const key = personKey(c.login);
        const kind: WrappedFriend['kind'] =
            (c.mutual && c.interactions >= 2) || c.interactions >= 5 || (c.inWatchlist && c.interactions >= 3)
                ? 'close-friend'
                : c.mutual
                    ? 'mutual'
                    : c.inWatchlist
                        ? 'watchlist'
                        : 'collaborator';
        const score =
            (c.mutual ? 100 : 0)
            + (c.inWatchlist ? 60 : 0)
            + (c.onEvergreeners ? 30 : 0)
            + c.interactions * 5;
        friendMap.set(key, {
            score,
            friend: {
                login: c.login,
                name: c.name,
                avatarUrl: c.avatarUrl,
                url: c.url,
                kind,
                interactions: c.interactions,
                onEvergreeners: c.onEvergreeners,
            },
        });
    }

    for (const w of watchRows) {
        const key = personKey(w.githubUsername);
        if (friendMap.has(key)) continue;
        const onEvergreeners = evergreenSet.has(key);
        friendMap.set(key, {
            score: 40 + (onEvergreeners ? 20 : 0),
            friend: {
                login: w.githubUsername,
                name: w.displayName || null,
                avatarUrl: w.avatarUrl || null,
                url: `https://github.com/${w.githubUsername}`,
                kind: 'watchlist',
                interactions: 0,
                onEvergreeners,
            },
        });
    }

    const friends = [...friendMap.values()]
        .sort((a, b) => b.score - a.score || a.friend.login.localeCompare(b.friend.login))
        .slice(0, 6)
        .map((entry) => entry.friend);

    return { collaborators: enrichedCollaborators, friends };
}

async function computeStanding(
    userId: string,
    year: number,
    totalThisYear: number,
    activeDaysThisYear: number,
): Promise<WrappedStanding | null> {
    const snapshotRows = await db.select({
        userId: schema.wrappedSnapshots.userId,
        name: schema.users.name,
        username: schema.users.username,
        image: schema.users.image,
        total: sql<number>`coalesce((${schema.wrappedSnapshots.data}->'headline'->>'totalContributions')::int, 0)`,
        activeDays: sql<number>`coalesce((${schema.wrappedSnapshots.data}->'headline'->>'activeDays')::int, 0)`,
    })
        .from(schema.wrappedSnapshots)
        .innerJoin(schema.users, eq(schema.wrappedSnapshots.userId, schema.users.id))
        .where(and(
            eq(schema.wrappedSnapshots.year, year),
            eq(schema.users.isPublic, true),
        ))
        .limit(5000);

    let basis: 'year' | 'lifetime' = 'year';
    let people: StandingRow[] = [];

    if (snapshotRows.length + 1 >= 3) {
        people = [
            ...snapshotRows
                .filter((row) => row.userId !== userId)
                .map((row) => ({
                    userId: row.userId,
                    name: row.name || row.username || 'Gardener',
                    username: row.username || 'gardener',
                    image: row.image || null,
                    total: Number(row.total) || 0,
                    activeDays: Number(row.activeDays) || 0,
                    isSelf: false,
                })),
            {
                userId,
                name: 'You',
                username: 'you',
                image: null,
                total: totalThisYear,
                activeDays: activeDaysThisYear,
                isSelf: true,
            },
        ];
    } else {
        basis = 'lifetime';
        const allRows = await db.select({
            userId: schema.users.id,
            name: schema.users.name,
            username: schema.users.username,
            image: schema.users.image,
            total: schema.users.totalCommits,
        })
            .from(schema.users)
            .where(eq(schema.users.isPublic, true))
            .limit(5000);

        people = allRows.map((row) => ({
            userId: row.userId,
            name: row.name || row.username || 'Gardener',
            username: row.username || 'gardener',
            image: row.image || null,
            total: Number(row.total) || 0,
            activeDays: 0,
            isSelf: row.userId === userId,
        }));
        if (!people.some((person) => person.isSelf)) {
            people.push({
                userId,
                name: 'You',
                username: 'you',
                image: null,
                total: totalThisYear,
                activeDays: activeDaysThisYear,
                isSelf: true,
            });
        }
    }

    people.sort((a, b) => b.total - a.total);
    if (people.length < 3) return null;

    const totalRanked = people.length;
    const rank = people.findIndex((person) => person.isSelf) + 1;
    if (rank === 0) return null;
    const me = people[rank - 1];
    const leader = people[0].isSelf ? null : people[0];

    const above = people
        .slice(Math.max(0, rank - 3), rank - 1)
        .map((person) => ({ ...person, delta: person.total - me.total }));
    const below = people
        .slice(rank, rank + 2)
        .map((person) => ({ ...person, delta: person.total - me.total }));
    const rivals = [...above.reverse(), ...below]
        .slice(0, 4)
        .map(({ name, username, image, total, delta }) => ({
            name,
            username,
            avatarUrl: image,
            total,
            delta,
        }));

    const totalContributions = people.reduce((sum, person) => sum + person.total, 0);
    const activeDaysTotal = people.reduce((sum, person) => sum + person.activeDays, 0);

    return {
        basis,
        rank,
        totalRanked,
        percentile: Math.max(1, Math.round(((totalRanked - rank) / totalRanked) * 100)),
        leader: leader
            ? {
                name: leader.name,
                username: leader.username,
                avatarUrl: leader.image,
                total: leader.total,
            }
            : null,
        rivals,
        community: {
            gardeners: totalRanked,
            totalContributions,
            averageActiveDays: basis === 'year'
                ? Math.round(activeDaysTotal / people.length)
                : 0,
        },
    };
}

export interface GenerateWrappedOptions {
    source?: GenerationSource;
    allowAI?: boolean;
}

/** Build and persist one Gardener's wrap for one year. */
export async function generateWrappedSnapshot(
    userId: string,
    year: number,
    options: GenerateWrappedOptions = {},
): Promise<WrappedSnapshotRow> {
    const validated = validateWrappedYear(year);
    if (!validated) throw new Error(`Invalid wrap year: ${year}`);

    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!user) throw new Error('Gardener not found');

    const honours = await loadHonours(userId, year);
    const now = new Date();

    let raw: WrappedRawYear | null = null;
    let source: GenerationSource = options.source || 'manual';

    const [account] = await db.select()
        .from(schema.accounts)
        .where(and(eq(schema.accounts.userId, userId), eq(schema.accounts.providerId, 'github')))
        .limit(1);

    if (account?.accessToken && user.username) {
        const github = await fetchGithubWrappedYear(user.username, account.accessToken, year, now);
        raw = {
            year,
            generatedAt: now.toISOString(),
            source: 'github',
            gardener: {
                name: user.name,
                username: user.username,
                avatarUrl: user.image || github.avatarUrl || null,
                joinedYear: user.createdAt ? new Date(user.createdAt).getUTCFullYear() : year,
            },
            accountCreatedAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
            githubCreatedAt: github.githubCreatedAt,
            days: github.days.map((day) => ({
                date: day.date,
                count: day.count,
                weekday: new Date(`${day.date}T00:00:00Z`).getUTCDay(),
            })),
            breakdown: github.breakdown,
            repositories: github.repositories,
            previousYearTotal: github.previousYearTotal,
            followers: github.followers,
            publicRepos: github.publicRepos,
            popularIssue: github.popularIssue,
            popularPullRequest: github.popularPullRequest,
            honours,
            profile: github.profile,
            collaborators: github.collaborators,
            standing: null,
        };
    } else {
        raw = buildFallbackRaw(user, year, honours);
        if (!raw) {
            throw new Error(
                'GitHub is not connected and no synced calendar is available for this year. Reconnect GitHub to generate this wrap.',
            );
        }
        source = 'fallback';
    }

    let data = computeWrappedStats(raw, now);

    // Standing is a cross-user read, so it is attached after the single-user
    // computation and never allowed to fail the whole wrap.
    try {
        const standing = await computeStanding(
            userId,
            year,
            data.headline.totalContributions,
            data.headline.activeDays,
        );
        if (standing) data = { ...data, standing };
    } catch (error) {
        console.warn('[Wrapped] Standing unavailable:', error instanceof Error ? error.message : error);
    }

    try {
        const enriched = await enrichFriends(userId, data.collaborators || []);
        data = { ...data, collaborators: enriched.collaborators, friends: enriched.friends };
    } catch (error) {
        console.warn('[Wrapped] Friends enrichment unavailable:', error instanceof Error ? error.message : error);
    }

    if (options.allowAI !== false) {
        data = await maybeGenerateNarrative(data);
    }

    const row = {
        userId,
        year,
        data: data as unknown as Record<string, unknown>,
        version: data.version,
        generatedAt: now,
        updatedAt: now,
        source,
    };

    const [saved] = await db.insert(schema.wrappedSnapshots)
        .values(row)
        .onConflictDoUpdate({
            target: [schema.wrappedSnapshots.userId, schema.wrappedSnapshots.year],
            set: {
                data: row.data,
                version: row.version,
                generatedAt: row.generatedAt,
                updatedAt: row.updatedAt,
                source: row.source,
            },
        })
        .returning();

    return saved as unknown as WrappedSnapshotRow;
}

export interface GetWrappedResult {
    snapshot: WrappedSnapshotRow;
    data: WrapSnapshotData;
    generated: boolean;
    stale: boolean;
}

/** Return a snapshot, refreshing the current year when stale, and falling back to cached data on error. */
export async function getWrappedSnapshot(
    userId: string,
    year: number,
    options: { force?: boolean; allowAI?: boolean } = {},
): Promise<GetWrappedResult> {
    const now = Date.now();
    const [existing] = await db.select()
        .from(schema.wrappedSnapshots)
        .where(and(
            eq(schema.wrappedSnapshots.userId, userId),
            eq(schema.wrappedSnapshots.year, year),
        ))
        .limit(1);

    const isCurrentYear = year === currentYearUtc();
    const isOutdated = Boolean(existing) && Number((existing.data as any)?.version || 1) < SNAPSHOT_VERSION;
    const isStale = isCurrentYear && (
        !existing
        || isOutdated
        || now - new Date(existing.generatedAt).getTime() > CURRENT_YEAR_REFRESH_MS
    );
    const shouldRegenerate = Boolean(options.force) || (!existing) || isStale;

    if (existing && !shouldRegenerate) {
        return {
            snapshot: existing as unknown as WrappedSnapshotRow,
            data: existing.data as unknown as WrapSnapshotData,
            generated: false,
            stale: false,
        };
    }

    try {
        const snapshot = await generateWrappedSnapshot(userId, year, { allowAI: options.allowAI });
        return {
            snapshot,
            data: snapshot.data,
            generated: true,
            stale: false,
        };
    } catch (error) {
        if (existing) {
            console.warn(`[Wrapped] Regeneration failed for ${userId}/${year}; serving cached snapshot.`, error);
            return {
                snapshot: existing as unknown as WrappedSnapshotRow,
                data: existing.data as unknown as WrapSnapshotData,
                generated: false,
                stale: true,
            };
        }
        throw error;
    }
}

export interface WrappedYearEntry {
    year: number;
    generated: boolean;
    inProgress: boolean;
    summary: ReturnType<typeof summarizeWrapped> | null;
    shared: boolean;
    shareSlug: string | null;
    views: number;
    generatedAt: string | null;
}

export async function listWrappedYears(userId: string): Promise<{
    years: WrappedYearEntry[];
    currentYear: number;
    wrapSeason: boolean;
}> {
    const [user] = await db.select({
        id: schema.users.id,
        createdAt: schema.users.createdAt,
    }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);

    if (!user) throw new Error('Gardener not found');

    const snapshots = await db.select()
        .from(schema.wrappedSnapshots)
        .where(eq(schema.wrappedSnapshots.userId, userId));

    const byYear = new Map(snapshots.map((snapshot) => [snapshot.year, snapshot]));
    const currentYear = currentYearUtc();
    const joinedYear = Math.max(MIN_YEAR, new Date(user.createdAt).getUTCFullYear());
    const firstYear = Math.min(joinedYear, currentYear);

    const years: WrappedYearEntry[] = [];
    for (let year = currentYear; year >= firstYear; year -= 1) {
        const snapshot = byYear.get(year);
        years.push({
            year,
            generated: Boolean(snapshot),
            inProgress: year === currentYear,
            summary: snapshot ? summarizeWrapped(snapshot.data as unknown as WrapSnapshotData) : null,
            shared: Boolean(snapshot?.shareSlug),
            shareSlug: snapshot?.shareSlug || null,
            views: snapshot?.views || 0,
            generatedAt: snapshot?.generatedAt ? new Date(snapshot.generatedAt).toISOString() : null,
        });
    }

    return { years, currentYear, wrapSeason: isWrapSeason() };
}

function generateShareSlug(username: string | null, year: number): string {
    const handle = (username || 'gardener').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'gardener';
    return `${handle}-${year}-${randomBytes(5).toString('hex')}`;
}

export async function createWrappedShare(userId: string, year: number): Promise<{
    slug: string;
    url: string;
    sharedAt: string;
    alreadyShared: boolean;
}> {
    const { snapshot } = await getWrappedSnapshot(userId, year);
    const [user] = await db.select({ username: schema.users.username })
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .limit(1);

    let slug = snapshot.shareSlug;
    const alreadyShared = Boolean(slug);
    if (!slug) {
        slug = generateShareSlug(user?.username || null, year);
        await db.update(schema.wrappedSnapshots)
            .set({ shareSlug: slug, sharedAt: new Date(), updatedAt: new Date() })
            .where(eq(schema.wrappedSnapshots.id, snapshot.id));
    }

    const [fresh] = await db.select({ sharedAt: schema.wrappedSnapshots.sharedAt })
        .from(schema.wrappedSnapshots)
        .where(eq(schema.wrappedSnapshots.id, snapshot.id))
        .limit(1);

    return {
        slug,
        url: wrappedPublicUrl(slug),
        sharedAt: (fresh?.sharedAt || new Date()).toISOString(),
        alreadyShared,
    };
}

export async function revokeWrappedShare(userId: string, year: number): Promise<void> {
    await db.update(schema.wrappedSnapshots)
        .set({ shareSlug: null, sharedAt: null, updatedAt: new Date() })
        .where(and(
            eq(schema.wrappedSnapshots.userId, userId),
            eq(schema.wrappedSnapshots.year, year),
        ));
}

export interface PublicWrapped {
    data: WrapSnapshotData;
    owner: { name: string; username: string; avatarUrl: string | null };
    year: number;
    views: number;
    sharedAt: string | null;
    slug: string;
}

export async function getPublicWrappedBySlug(slug: string): Promise<PublicWrapped | null> {
    const [row] = await db.select({
        snapshot: schema.wrappedSnapshots,
        userName: schema.users.name,
        username: schema.users.username,
        userImage: schema.users.image,
        isPublic: schema.users.isPublic,
    })
        .from(schema.wrappedSnapshots)
        .innerJoin(schema.users, eq(schema.wrappedSnapshots.userId, schema.users.id))
        .where(eq(schema.wrappedSnapshots.shareSlug, slug))
        .limit(1);

    if (!row || !row.isPublic) return null;

    // Views are best-effort social proof; never block the read on the write.
    void db.update(schema.wrappedSnapshots)
        .set({ views: sql`${schema.wrappedSnapshots.views} + 1` })
        .where(eq(schema.wrappedSnapshots.id, row.snapshot.id))
        .then(() => undefined)
        .catch((error) => console.warn('[Wrapped] View increment failed:', error));

    return {
        data: row.snapshot.data as unknown as WrapSnapshotData,
        owner: {
            name: row.userName,
            username: row.username || 'gardener',
            avatarUrl: row.userImage || null,
        },
        year: row.snapshot.year,
        views: row.snapshot.views + 1,
        sharedAt: row.snapshot.sharedAt ? new Date(row.snapshot.sharedAt).toISOString() : null,
        slug,
    };
}

interface CommunityAggregate {
    year: number;
    gardeners: number;
    totalContributions: number;
    totalActiveDays: number;
    averageConsistency: number;
    longestStreak: { value: number; username: string } | null;
    topLanguages: { name: string; color: string; weight: number; percent: number }[];
    topRepositories: { nameWithOwner: string; url: string; contributions: number }[];
    busiestDay: { date: string; count: number } | null;
    archetypes: { id: string; title: string; count: number }[];
    generatedAt: string;
}

const communityCache = new Map<number, { expires: number; value: CommunityAggregate }>();

/** Aggregate public snapshots for the archive's Community Garden panel. */
export async function getCommunityWrapped(year: number): Promise<CommunityAggregate> {
    const cached = communityCache.get(year);
    if (cached && cached.expires > Date.now()) return cached.value;

    const rows = await db.select({
        data: schema.wrappedSnapshots.data,
        username: schema.users.username,
    })
        .from(schema.wrappedSnapshots)
        .innerJoin(schema.users, eq(schema.wrappedSnapshots.userId, schema.users.id))
        .where(and(
            eq(schema.wrappedSnapshots.year, year),
            isNotNull(schema.wrappedSnapshots.shareSlug),
            eq(schema.users.isPublic, true),
        ))
        .limit(5000);

    const languageTotals = new Map<string, { color: string; weight: number }>();
    const repoTotals = new Map<string, { url: string; contributions: number }>();
    const dayTotals = new Map<string, number>();
    const archetypeCounts = new Map<string, { title: string; count: number }>();

    let totalContributions = 0;
    let totalActiveDays = 0;
    let consistencySum = 0;
    let longestStreak = { value: 0, username: '' };

    for (const row of rows) {
        const data = row.data as unknown as WrapSnapshotData;
        if (!data?.headline) continue;
        totalContributions += data.headline.totalContributions;
        totalActiveDays += data.headline.activeDays;
        consistencySum += data.headline.consistency;

        if (data.streaks.longest > longestStreak.value) {
            longestStreak = { value: data.streaks.longest, username: row.username || 'gardener' };
        }

        for (const language of data.languages || []) {
            const existing = languageTotals.get(language.name) || { color: language.color, weight: 0 };
            languageTotals.set(language.name, {
                color: existing.color,
                weight: existing.weight + language.weight,
            });
        }

        for (const repo of data.repositories || []) {
            const existing = repoTotals.get(repo.nameWithOwner) || { url: repo.url, contributions: 0 };
            repoTotals.set(repo.nameWithOwner, {
                url: existing.url,
                contributions: existing.contributions + repo.contributions,
            });
        }

        for (const day of data.calendar?.days || []) {
            if (day.count > 0) {
                dayTotals.set(day.date, (dayTotals.get(day.date) || 0) + day.count);
            }
        }

        const archetype = data.identity?.archetype;
        if (archetype) {
            const existing = archetypeCounts.get(archetype.id) || {
                title: archetype.title,
                count: 0,
            };
            archetypeCounts.set(archetype.id, { ...existing, count: existing.count + 1 });
        }
    }

    const languageWeight = [...languageTotals.values()].reduce((sum, l) => sum + l.weight, 0);
    const busiest = [...dayTotals.entries()].sort((a, b) => b[1] - a[1])[0];

    const value: CommunityAggregate = {
        year,
        gardeners: rows.length,
        totalContributions,
        totalActiveDays,
        averageConsistency: rows.length > 0 ? Math.round(consistencySum / rows.length) : 0,
        longestStreak: longestStreak.value > 0 ? longestStreak : null,
        topLanguages: [...languageTotals.entries()]
            .map(([name, value]) => ({
                name,
                color: value.color,
                weight: Math.round(value.weight),
                percent: languageWeight > 0 ? Math.round((value.weight / languageWeight) * 100) : 0,
            }))
            .sort((a, b) => b.weight - a.weight)
            .slice(0, 5),
        topRepositories: [...repoTotals.entries()]
            .map(([nameWithOwner, value]) => ({ nameWithOwner, ...value }))
            .sort((a, b) => b.contributions - a.contributions)
            .slice(0, 5),
        busiestDay: busiest ? { date: busiest[0], count: busiest[1] } : null,
        archetypes: [...archetypeCounts.entries()]
            .map(([id, value]) => ({ id, ...value }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5),
        generatedAt: new Date().toISOString(),
    };

    communityCache.set(year, { expires: Date.now() + COMMUNITY_CACHE_MS, value });
    return value;
}

/**
 * Generate the previous year's snapshot for every GitHub-connected Gardener.
 * Called by the January cron. Failures are isolated per user.
 */
export async function archivePreviousYearForAllUsers(
    year = currentYearUtc() - 1,
): Promise<{ attempted: number; generated: number; failed: number }> {
    const users = await db.select({
        id: schema.users.id,
        username: schema.users.username,
    })
        .from(schema.users)
        .where(eq(schema.users.isGithubConnected, true));

    let generated = 0;
    let failed = 0;

    for (const user of users) {
        if (!user.username) continue;
        try {
            await generateWrappedSnapshot(user.id, year, { source: 'cron', allowAI: true });
            generated += 1;
        } catch (error) {
            failed += 1;
            console.error(`[Wrapped] Archive failed for @${user.username} (${year}):`, error);
        }
        // Be polite to the GitHub API in a batch job.
        await new Promise((resolve) => setTimeout(resolve, 250));
    }

    console.log(`[Wrapped] Archived ${year}: ${generated} generated, ${failed} failed.`);
    return { attempted: users.length, generated, failed };
}

export interface ContributionDay {
    date: string;
    contributionCount: number;
    backdated?: boolean;
}

export interface MergedPullRequestCommit {
    authoredDate: string;
    committedDate?: string | null;
}

export interface MergedPullRequest {
    createdAt: string;
    mergedAt: string | null;
    commits?: {
        nodes?: Array<{
            commit?: MergedPullRequestCommit | null;
        } | null>;
    } | null;
}

export interface BackdatingDetectionInput {
    incomingDays: ContributionDay[];
    previousDays?: ContributionDay[] | null;
    previousSyncedAt?: Date | string | null;
    mergedPullRequests?: MergedPullRequest[] | null;
    now?: Date;
}

export interface BackdatingDetectionResult {
    days: ContributionDay[];
    newlyFlaggedDates: string[];
    exemptedPrDates: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_WINDOW_MS = 36 * 60 * 60 * 1000;
const MIN_PR_OPEN_DURATION_MS = 24 * 60 * 60 * 1000;
const MAX_BRANCH_LEAD_MS = 14 * DAY_MS;
const MERGE_RECENT_FALLBACK_MS = 14 * DAY_MS;

function parseEndOfDayUtcMs(dateStr: string): number | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const ms = Date.parse(`${dateStr}T23:59:59.999Z`);
    return Number.isFinite(ms) ? ms : null;
}

function toUtcDateStr(ms: number): string {
    return new Date(ms).toISOString().split('T')[0];
}

function isDateWithinOneDay(commitDateStr: string, targetDateStr: string): boolean {
    if (commitDateStr === targetDateStr) return true;
    const targetMs = Date.parse(`${targetDateStr}T00:00:00.000Z`);
    const commitMs = Date.parse(`${commitDateStr}T00:00:00.000Z`);
    if (!Number.isFinite(targetMs) || !Number.isFinite(commitMs)) return false;
    return Math.abs(commitMs - targetMs) <= DAY_MS;
}

function isExplainedByMergedPr(
    dateStr: string,
    endOfDayMs: number,
    previousSyncedMs: number,
    nowMs: number,
    mergedPullRequests: MergedPullRequest[]
): boolean {
    const mergeWindowStartMs = Math.min(previousSyncedMs - DAY_MS, nowMs - MERGE_RECENT_FALLBACK_MS);

    for (const pr of mergedPullRequests) {
        if (!pr.mergedAt) continue;
        const mergedMs = Date.parse(pr.mergedAt);
        const createdMs = Date.parse(pr.createdAt);
        if (!Number.isFinite(mergedMs) || !Number.isFinite(createdMs)) continue;

        // Only consider PRs merged around or after the previous sync
        if (mergedMs < mergeWindowStartMs) continue;

        const commitNodes = pr.commits?.nodes ?? [];
        const matchingCommit = commitNodes.find((node) => {
            const authoredDate = node?.commit?.authoredDate;
            if (!authoredDate) return false;
            const authoredMs = Date.parse(authoredDate);
            if (!Number.isFinite(authoredMs)) return false;
            return isDateWithinOneDay(toUtcDateStr(authoredMs), dateStr);
        });

        if (!matchingCommit?.commit?.authoredDate) continue;
        const authoredMs = Date.parse(matchingCommit.commit.authoredDate);

        // Case 1: PR was already opened before or within the 36h grace window of day D.
        if (createdMs <= endOfDayMs + GRACE_WINDOW_MS) {
            return true;
        }

        // Case 2: Developer worked on a branch first, opened PR days later, and it waited >= 24h for merge.
        const openDurationMs = mergedMs - createdMs;
        const branchLeadMs = createdMs - authoredMs;
        if (openDurationMs >= MIN_PR_OPEN_DURATION_MS && branchLeadMs >= 0 && branchLeadMs <= MAX_BRANCH_LEAD_MS) {
            return true;
        }
    }

    return false;
}

/**
 * Returns the effective contribution count for streak/goal calculations,
 * treating flagged backdated days as 0.
 */
export function effectiveContributionCount(day: Pick<ContributionDay, 'contributionCount' | 'backdated'>): number {
    if (day.backdated) return 0;
    return Number(day.contributionCount) || 0;
}

/**
 * Detects retroactive `0 -> >0` changes on closed days that are not explained
 * by a legitimate delayed PR merge, and preserves previously flagged dates.
 */
export function detectBackdatedDays(input: BackdatingDetectionInput): BackdatingDetectionResult {
    const nowMs = (input.now ?? new Date()).getTime();
    const prevMap = new Map<string, ContributionDay>();
    for (const day of input.previousDays ?? []) {
        if (day?.date) prevMap.set(day.date, day);
    }

    const previousSyncedMs = input.previousSyncedAt
        ? new Date(input.previousSyncedAt).getTime()
        : NaN;
    const hasPriorObservation = prevMap.size > 0 && Number.isFinite(previousSyncedMs);
    const hasPrData = Array.isArray(input.mergedPullRequests);
    const mergedPrs = input.mergedPullRequests ?? [];

    const newlyFlaggedDates: string[] = [];
    const exemptedPrDates: string[] = [];

    const days = input.incomingDays.map((day) => {
        const count = Number(day.contributionCount) || 0;
        const prev = prevMap.get(day.date);

        // Preserve existing flag as long as the day still has contributions.
        if (prev?.backdated && count > 0) {
            return { ...day, contributionCount: count, backdated: true };
        }

        if (!hasPriorObservation || !hasPrData || count <= 0) {
            return { date: day.date, contributionCount: count };
        }

        if (!prev || (Number(prev.contributionCount) || 0) > 0) {
            return { date: day.date, contributionCount: count };
        }

        const endOfDayMs = parseEndOfDayUtcMs(day.date);
        if (endOfDayMs === null) {
            return { date: day.date, contributionCount: count };
        }

        // Only evaluate days that were already closed + 36h grace window at the previous sync.
        const finalizedAtMs = endOfDayMs + GRACE_WINDOW_MS;
        if (nowMs < finalizedAtMs || previousSyncedMs < finalizedAtMs) {
            return { date: day.date, contributionCount: count };
        }

        if (isExplainedByMergedPr(day.date, endOfDayMs, previousSyncedMs, nowMs, mergedPrs)) {
            exemptedPrDates.push(day.date);
            return { date: day.date, contributionCount: count };
        }

        newlyFlaggedDates.push(day.date);
        return { date: day.date, contributionCount: count, backdated: true };
    });

    return { days, newlyFlaggedDates, exemptedPrDates };
}

/**
 * Calculates the current active streak from reverse-chronological calendar days,
 * excluding any days marked as backdated.
 */
export function calculateCurrentStreak(
    daysDescending: ContributionDay[],
    now: Date = new Date()
): number {
    const todayStr = now.toISOString().split('T')[0];
    const yesterdayStr = new Date(now.getTime() - DAY_MS).toISOString().split('T')[0];

    const startIndex = daysDescending.findIndex((d) => effectiveContributionCount(d) > 0);
    if (startIndex === -1) return 0;

    const lastContribDate = daysDescending[startIndex].date;
    if (lastContribDate < yesterdayStr && lastContribDate !== todayStr) {
        return 0;
    }

    let streak = 0;
    for (let i = startIndex; i < daysDescending.length; i++) {
        if (effectiveContributionCount(daysDescending[i]) > 0) {
            streak++;
        } else {
            break;
        }
    }
    return streak;
}

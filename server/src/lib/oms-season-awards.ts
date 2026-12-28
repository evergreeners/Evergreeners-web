export interface SeasonLeaderboardEntryLike {
    memberId: number;
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    totalXp: number;
    wins: number;
    battlesCompleted: number;
    judgedCount: number;
}

export interface SeasonEpisodeLike {
    id: number;
    title: string;
    format: 'debate' | 'podcast' | string;
    memberAId: number;
    memberBId: number;
    recordingUrl: string | null;
    recordedAt?: Date | string | null;
}

export interface SeasonAwardNominee {
    memberId: number;
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    totalXp: number;
    wins: number;
    judgedCount: number;
}

export interface SeasonEpisodeAward {
    id: number;
    title: string;
    format: string;
    memberAId: number;
    memberBId: number;
    recordingUrl: string | null;
}

export interface ComputedSeasonAwards {
    champion: SeasonAwardNominee | null;
    runnerUp: SeasonAwardNominee | null;
    thirdPlace: SeasonAwardNominee | null;
    bestJudge: SeasonAwardNominee | null;
    bestEpisode: SeasonEpisodeAward | null;
}

function toNominee(entry: SeasonLeaderboardEntryLike): SeasonAwardNominee {
    return {
        memberId: entry.memberId,
        userId: entry.userId,
        name: entry.name,
        username: entry.username,
        image: entry.image,
        totalXp: entry.totalXp,
        wins: entry.wins,
        judgedCount: entry.judgedCount,
    };
}

/**
 * Computes season award candidates from leaderboard standings and recorded episodes:
 * - Champion / Runner-up / Third place: top 3 members by totalXp, then wins.
 * - Best Judge: member with highest judgedCount (> 0), breaking ties by totalXp then wins.
 * - Best Episode: most recent recorded episode candidate, if any exist.
 */
export function computeSeasonAwards(
    leaderboard: SeasonLeaderboardEntryLike[],
    episodes: SeasonEpisodeLike[]
): ComputedSeasonAwards {
    const rankedByXp = [...leaderboard].sort(
        (a, b) => b.totalXp - a.totalXp || b.wins - a.wins || a.memberId - b.memberId
    );

    const judgeCandidates = [...leaderboard]
        .filter((entry) => entry.judgedCount > 0)
        .sort(
            (a, b) =>
                b.judgedCount - a.judgedCount ||
                b.totalXp - a.totalXp ||
                b.wins - a.wins ||
                a.memberId - b.memberId
        );

    const bestEp = episodes[0] ?? null;

    return {
        champion: rankedByXp[0] ? toNominee(rankedByXp[0]) : null,
        runnerUp: rankedByXp[1] ? toNominee(rankedByXp[1]) : null,
        thirdPlace: rankedByXp[2] ? toNominee(rankedByXp[2]) : null,
        bestJudge: judgeCandidates[0] ? toNominee(judgeCandidates[0]) : null,
        bestEpisode: bestEp
            ? {
                  id: bestEp.id,
                  title: bestEp.title,
                  format: bestEp.format,
                  memberAId: bestEp.memberAId,
                  memberBId: bestEp.memberBId,
                  recordingUrl: bestEp.recordingUrl,
              }
            : null,
    };
}

export function getSeasonCompletionError(season: {
    status: string;
    lockedAt: Date | string | null;
}): string | null {
    if (season.status === 'completed') {
        return 'Season is already completed.';
    }
    if (season.status === 'draft' || season.lockedAt === null) {
        return 'Season must be locked and drawn before it can be completed.';
    }
    return null;
}

export function isSeasonCompleted(status: string | null | undefined): boolean {
    return status === 'completed';
}

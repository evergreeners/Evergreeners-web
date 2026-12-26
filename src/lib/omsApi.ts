import { getApiUrl } from './api-config';
import { authClient } from './auth-client';

async function omsFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
    let token: string | null = null;
    try {
        const sessionRes = await authClient.getSession();
        token = (sessionRes as any)?.data?.session?.token ?? null;
    } catch {
        token = null;
    }

    const headers: Record<string, string> = {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...((options.headers as Record<string, string>) || {}),
    };

    const res = await fetch(getApiUrl(path), {
        ...options,
        credentials: 'include',
        headers,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data.error || data.message || `Request failed (${res.status})`) as Error & {
            status?: number;
            code?: string;
        };
        err.status = res.status;
        err.code = data.code;
        throw err;
    }
    return data as T;
}

export interface OmsSeasonInfo {
    id: number;
    number: number;
    name: string;
    status: 'draft' | 'locked' | 'drawn' | 'active' | 'completed';
    lockedAt: string | null;
    endsAt: string | null;
    createdAt: string;
}

export interface OmsMemberInfo {
    id: number;
    seasonId: number;
    userId: string;
    displayName: string;
    createdAt: string;
    name: string;
    username: string | null;
    image: string | null;
    role: string | null;
}

export interface OmsBattleScore {
    id: number;
    battleId: number;
    judgeMemberId: number;
    memberAScore: number;
    memberBScore: number;
    feedback: string;
    submittedAt: string;
    judgeName: string;
}

export interface OmsScoreSubmitResult {
    ok: boolean;
    finalized: boolean;
    scoresCount?: number;
    requiredScores?: number;
    memberAAvgScore?: number;
    memberBAvgScore?: number;
    winnerMemberId?: number | null;
    isTie?: boolean;
}

export interface OmsForfeitResult {
    ok: boolean;
    status: 'forfeit';
    winnerMemberId: number;
    forfeitedByMemberId: number;
}

export interface OmsBattleInfo {
    id: number;
    seasonId: number;
    pairingId: number;
    topic: string | null;
    category: string | null;
    topicStatus: 'pending' | 'submitted' | 'approved' | 'changes_requested';
    topicApprovedBy: number | null;
    scheduledAt: string | null;
    rescheduleCount: number;
    status: 'scheduled' | 'completed' | 'forfeit';
    forfeitedByMemberId: number | null;
    winnerMemberId: number | null;
    memberAAvgScore: number | null;
    memberBAvgScore: number | null;
    completedAt: string | null;
    memberAId: number;
    memberBId: number;
    topicPickerId: number;
    memberA: OmsMemberInfo | null;
    memberB: OmsMemberInfo | null;
    topicPicker: OmsMemberInfo | null;
    judges: Array<{
        battleId: number;
        judgeMemberId: number;
        userId: string;
        name: string;
        username: string | null;
        image: string | null;
    }>;
    scores: OmsBattleScore[];
}

export interface OmsEpisodeInfo {
    id: number;
    seasonId: number;
    memberAId: number;
    memberBId: number;
    format: 'debate' | 'podcast';
    title: string;
    recordingUrl: string | null;
    recordedAt: string;
}

export type OmsXpEntryReason =
    | 'battle_finish'
    | 'battle_win'
    | 'battle_judge'
    | 'episode'
    | 'reward_redemption';

export interface OmsXpEntry {
    id: number;
    userId: string;
    seasonId: number | null;
    amount: number;
    reason: OmsXpEntryReason;
    battleId: number | null;
    episodeId: number | null;
    redemptionId: number | null;
    idempotencyKey: string;
    createdAt: string;
}

export interface OmsMyXpResponse {
    balance: number;
    entries: OmsXpEntry[];
}

export interface OmsLeaderboardRow {
    memberId: number;
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    totalXp: number;
    wins: number;
    battlesCompleted: number;
    judgedCount: number;
    categoriesCovered: string[];
}

export interface OmsCategoryMeta {
    id: string;
    label: string;
}

export interface OmsAwardNominee {
    memberId: number;
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    totalXp: number;
    wins: number;
    judgedCount: number;
}

export interface OmsBestEpisodeAward {
    id: number;
    title: string;
    format: string;
    memberAId: number;
    memberBId: number;
    recordingUrl: string | null;
}

export interface OmsSeasonAwards {
    champion: OmsAwardNominee | null;
    runnerUp: OmsAwardNominee | null;
    thirdPlace: OmsAwardNominee | null;
    bestJudge: OmsAwardNominee | null;
    bestEpisode: OmsBestEpisodeAward | null;
}

export interface OmsSeasonPayload {
    seasons: OmsSeasonInfo[];
    activeSeason: OmsSeasonInfo | null;
    members: OmsMemberInfo[];
    battles: OmsBattleInfo[];
    episodes: OmsEpisodeInfo[];
    leaderboard: OmsLeaderboardRow[];
    awards: OmsSeasonAwards | null;
    categories: OmsCategoryMeta[];
    currentUser: {
        id: string;
        name: string;
        email: string;
        username: string | null;
        image: string | null;
        role: string | null;
        xpBalance: number;
        memberId: number | null;
    } | null;
}

export const omsApi = {
    getSeason: (seasonId?: number) =>
        omsFetch<OmsSeasonPayload>(seasonId ? `/api/oms/season?seasonId=${seasonId}` : '/api/oms/season'),

    searchUsers: (q: string) =>
        omsFetch<{ users: Array<{ id: string; name: string; email: string; username: string | null; role: string | null }> }>(
            `/api/oms/users/search?q=${encodeURIComponent(q)}`
        ),

    createSeason: (payload: { number: number; name?: string }) =>
        omsFetch<{ season: OmsSeasonInfo }>('/api/oms/seasons', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    addMember: (seasonId: number, userId: string) =>
        omsFetch(`/api/oms/seasons/${seasonId}/members`, {
            method: 'POST',
            body: JSON.stringify({ userId }),
        }),

    removeMember: (seasonId: number, userId: string) =>
        omsFetch(`/api/oms/seasons/${seasonId}/members/${userId}`, {
            method: 'DELETE',
        }),

    lockSeason: (seasonId: number) =>
        omsFetch<{ ok: boolean; pairingsCreated: number }>(`/api/oms/seasons/${seasonId}/lock`, {
            method: 'POST',
        }),

    completeSeason: (seasonId: number) =>
        omsFetch<{ ok: boolean; season: OmsSeasonInfo }>(`/api/oms/seasons/${seasonId}/complete`, {
            method: 'POST',
        }),

    submitTopic: (battleId: number, payload: { topic: string; category: string; scheduledAt?: string }) =>
        omsFetch(`/api/oms/battles/${battleId}/topic`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    approveTopic: (battleId: number) =>
        omsFetch(`/api/oms/battles/${battleId}/topic/approve`, {
            method: 'POST',
        }),

    requestTopicChanges: (battleId: number) =>
        omsFetch(`/api/oms/battles/${battleId}/topic/request-changes`, {
            method: 'POST',
        }),

    updateSchedule: (battleId: number, scheduledAt: string) =>
        omsFetch(`/api/oms/battles/${battleId}/schedule`, {
            method: 'PATCH',
            body: JSON.stringify({ scheduledAt }),
        }),

    submitScore: (
        battleId: number,
        payload: { memberAScore: number; memberBScore: number; feedback: string }
    ) =>
        omsFetch<OmsScoreSubmitResult>(`/api/oms/battles/${battleId}/scores`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    recordForfeit: (battleId: number, forfeitMemberId: number) =>
        omsFetch<OmsForfeitResult>(`/api/oms/battles/${battleId}/forfeit`, {
            method: 'POST',
            body: JSON.stringify({ forfeitMemberId }),
        }),

    recordEpisode: (
        seasonId: number,
        payload: { memberAId: number; memberBId: number; title: string; format: 'debate' | 'podcast'; recordingUrl?: string }
    ) =>
        omsFetch(`/api/oms/seasons/${seasonId}/episodes`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    getMyXp: () => omsFetch<OmsMyXpResponse>('/api/oms/me/xp'),

    getRewards: () =>
        omsFetch<{
            items: any[];
            currentUser: { id: string; name: string; role: string | null; xpBalance: number; availableXp: number } | null;
            myRedemptions: any[];
            adminRedemptions: any[];
        }>('/api/oms/rewards'),

    redeemReward: (rewardId: string, note?: string) =>
        omsFetch('/api/oms/rewards/redeem', {
            method: 'POST',
            body: JSON.stringify({ rewardId, note }),
        }),

    reviewRedemption: (redemptionId: number, action: 'approve' | 'reject', note?: string) =>
        omsFetch(`/api/oms/redemptions/${redemptionId}`, {
            method: 'PATCH',
            body: JSON.stringify({ action, note }),
        }),
};

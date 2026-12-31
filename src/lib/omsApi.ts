import { getApiUrl } from './api-config';
import { authClient } from './auth-client';
import type { OmsFocusDefinition, OmsMatchTier, OmsNicheChoice } from './omsNiches';

const SESSION_CACHE_TTL_MS = 60_000;

let syncedAuthToken: string | null | undefined = undefined;
let cachedSessionToken: string | null = null;
let cachedSessionExpiresAt = 0;
let inFlightSessionPromise: Promise<string | null> | null = null;
const inFlightGets = new Map<string, Promise<unknown>>();

export function setOmsAuthToken(token: string | null | undefined): void {
    syncedAuthToken = token;
    if (typeof token === 'string' && token.length > 0) {
        cachedSessionToken = token;
        cachedSessionExpiresAt = Date.now() + SESSION_CACHE_TTL_MS;
    } else if (token === null) {
        cachedSessionToken = null;
        cachedSessionExpiresAt = 0;
    }
}

export function resetOmsAuthTokenCache(): void {
    syncedAuthToken = undefined;
    cachedSessionToken = null;
    cachedSessionExpiresAt = 0;
    inFlightSessionPromise = null;
    inFlightGets.clear();
}

async function resolveOmsAuthToken(): Promise<string | null> {
    if (syncedAuthToken !== undefined) {
        return syncedAuthToken;
    }
    if (cachedSessionToken && Date.now() < cachedSessionExpiresAt) {
        return cachedSessionToken;
    }
    if (!inFlightSessionPromise) {
        inFlightSessionPromise = (async () => {
            try {
                const sessionRes = await authClient.getSession();
                const data = (sessionRes as { data?: { session?: { token?: string } } } | null)?.data;
                const token = data?.session?.token ?? null;
                if (token) {
                    cachedSessionToken = token;
                    cachedSessionExpiresAt = Date.now() + SESSION_CACHE_TTL_MS;
                } else {
                    cachedSessionToken = null;
                    cachedSessionExpiresAt = 0;
                }
                return token;
            } catch {
                return null;
            } finally {
                inFlightSessionPromise = null;
            }
        })();
    }
    return inFlightSessionPromise;
}

interface OmsFetchOptions extends RequestInit {
    skipAuth?: boolean;
    preferCookieIfUnsynced?: boolean;
}

async function omsFetch<T>(path: string, options: OmsFetchOptions = {}): Promise<T> {
    const { skipAuth = false, preferCookieIfUnsynced = false, ...fetchOptions } = options;
    const method = (fetchOptions.method ?? 'GET').toUpperCase();

    const execute = async (): Promise<T> => {
        const url = getApiUrl(path);
        const canUseSameOriginCookie =
            preferCookieIfUnsynced && syncedAuthToken === undefined && url.startsWith('/');
        const token =
            skipAuth || canUseSameOriginCookie ? null : await resolveOmsAuthToken();

        const headers: Record<string, string> = {
            ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...((fetchOptions.headers as Record<string, string>) || {}),
        };

        const res = await fetch(url, {
            ...fetchOptions,
            credentials: 'include',
            headers,
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            if (res.status === 401) {
                cachedSessionToken = null;
                cachedSessionExpiresAt = 0;
            }
            const err = new Error(data.error || data.message || `Request failed (${res.status})`) as Error & {
                status?: number;
                code?: string;
            };
            err.status = res.status;
            err.code = data.code;
            throw err;
        }
        return data as T;
    };

    if (method === 'GET' && !fetchOptions.signal) {
        const key = `${skipAuth ? 'pub' : 'auth'}:${path}`;
        const existing = inFlightGets.get(key);
        if (existing) {
            return existing as Promise<T>;
        }
        const promise = execute().finally(() => {
            inFlightGets.delete(key);
        });
        inFlightGets.set(key, promise);
        return promise;
    }

    return execute();
}

export interface OmsSeasonInfo {
    id: number;
    number: number;
    name: string;
    status: 'draft' | 'locked' | 'drawn' | 'active' | 'completed';
    flowVersion?: number;
    isClosedTest?: boolean;
    lockedAt: string | null;
    startsAt?: string | null;
    stage1EndsAt?: string | null;
    stage2EndsAt?: string | null;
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

export type OmsBattleFormat = 'live_session' | 'submission';

export interface OmsBattlePeerVotingInfo {
    opensAt: string | null;
    closesAt: string | null;
    finalizedAt: string | null;
    maxBudget: number;
    votesCount: number;
    memberATotalPoints: number | null;
    memberBTotalPoints: number | null;
    myVote: {
        memberAPoints: number;
        memberBPoints: number;
        note: string | null;
    } | null;
    canVote: boolean;
    isWindowOpen: boolean;
}

export interface OmsBattleInfo {
    id: number;
    battleNumber?: number;
    seasonId: number;
    pairingId: number | null;
    challengerMemberId?: number | null;
    hostMemberId?: number | null;
    judgeMemberId?: number | null;
    isAssignedJudge?: boolean;
    judgeAssigned?: boolean;
    legNumber?: number;
    matchedFocusId?: string | null;
    matchedSubNicheId?: string | null;
    matchTier?: OmsMatchTier | null;
    suggestedAt?: string | null;
    battleFormat?: OmsBattleFormat;
    sessionUrl?: string | null;
    sessionUrlUpdatedAt?: string | null;
    challengerSubmissionUrl?: string | null;
    challengerSubmissionNote?: string | null;
    challengerSubmittedAt?: string | null;
    hostSubmissionUrl?: string | null;
    hostSubmissionNote?: string | null;
    hostSubmittedAt?: string | null;
    peerVotingOpensAt?: string | null;
    peerVotingClosesAt?: string | null;
    peerVotesFinalizedAt?: string | null;
    peerVoting?: OmsBattlePeerVotingInfo | null;
    verificationStatus?: 'pending' | 'verified' | 'rejected';
    verificationNote?: string | null;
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
    | 'battle_peer'
    | 'episode'
    | 'reward_redemption';

export interface OmsXpEntry {
    id: number;
    userId: string;
    seasonId: number | null;
    amount: number;
    reason: OmsXpEntryReason;
    battleId: number | null;
    battleNumber?: number | null;
    episodeId: number | null;
    redemptionId: number | null;
    idempotencyKey: string;
    createdAt: string;
}

export interface OmsMyXpResponse {
    balance: number;
    entries: OmsXpEntry[];
}

export interface OmsLeaderboardEventItem {
    id: string;
    stage: 'battle' | 'open_session' | 'open_dialogue' | 'judge_bonus' | 'episode';
    label: string;
    points: number;
    createdAt: string;
    meta?: string | null;
}

export interface OmsOpenSessionDto {
    id: number;
    seasonId: number;
    memberId: number;
    topic: string;
    focusId: string | null;
    subNicheId: string | null;
    scheduledAt: string | null;
    resourceUrl: string | null;
    status: 'planned' | 'voting' | 'completed' | 'submitted' | 'verified' | 'rejected';
    votingOpensAt: string | null;
    votingClosesAt: string | null;
    pointsFinalizedAt: string | null;
    maxPointsPerVoter: number;
    createdAt: string;
    presenter: OmsMemberInfo | null;
    votesCount: number;
    totalPoints: number | null;
    myVote: { points: number; note: string | null } | null;
}

export interface OmsOpenDialogueDto {
    id: number;
    seasonId: number;
    title: string | null;
    discussionUrl: string | null;
    status: 'paired' | 'submitted' | 'completed' | 'verified' | 'rejected';
    createdAt: string;
    participants: OmsMemberInfo[];
}

export interface OmsLeaderboardRow {
    rank?: number;
    tied?: boolean;
    memberId: number;
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    /** All-time ledger balance, including XP carried over from earlier seasons. */
    totalXp: number;
    /** XP entries earned in the selected season. Falls back to totalXp for older payloads. */
    seasonXp?: number;
    battleXp?: number;
    openSessionXp?: number;
    openDialogueXp?: number;
    judgeXp?: number;
    wins: number;
    battlesCompleted: number;
    judgedCount: number;
    categoriesCovered: string[];
    eventBreakdown?: OmsLeaderboardEventItem[];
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

export interface OmsPublicLeaderboardEntry {
    rank: number;
    tied?: boolean;
    name: string;
    username: string | null;
    image: string | null;
    points: number;
    seasonXp: number;
    wins: number;
    battlesCompleted: number;
    prizeLabel?: string | null;
}

export interface OmsPublicLeaderboardSeason {
    id: number;
    number: number;
    name: string;
    status: 'draft' | 'locked' | 'drawn' | 'active' | 'completed';
    memberCount: number;
    startsAt: string | null;
    endsAt: string | null;
}

export interface OmsPublicLeaderboardPayload {
    started: boolean;
    season: OmsPublicLeaderboardSeason | null;
    leaderboard: OmsPublicLeaderboardEntry[];
    prizesFinalized?: boolean;
}

export interface OmsNichesPayload {
    seasons: OmsSeasonDto[];
    activeSeason: OmsSeasonDto | null;
    focusCatalogue?: OmsFocusDefinition[];
    myNiches?: OmsNicheChoice[];
    currentUser: {
        id: string;
        name: string;
        email?: string;
        username: string | null;
        image: string | null;
        role: string | null;
        isOmsAdmin?: boolean;
        xpBalance: number;
        memberId: number | null;
    } | null;
}

export interface OmsSeasonPayload {
    seasons: OmsSeasonInfo[];
    activeSeason: OmsSeasonInfo | null;
    isSeasonMember?: boolean;
    members: OmsMemberInfo[];
    battles: OmsBattleInfo[];
    episodes: OmsEpisodeInfo[];
    openSessions?: OmsOpenSessionDto[];
    openDialogues?: OmsOpenDialogueDto[];
    prizesFinalized?: boolean;
    leaderboard: OmsLeaderboardRow[];
    awards: OmsSeasonAwards | null;
    categories: OmsCategoryMeta[];
    focusCatalogue?: ReadonlyArray<OmsFocusDefinition>;
    myNiches?: OmsNicheChoice[];
    memberNichesByUserId?: Record<string, OmsNicheChoice[]>;
    currentUser: {
        id: string;
        name: string;
        email?: string;
        username: string | null;
        image: string | null;
        role: string | null;
        isOmsAdmin?: boolean;
        xpBalance: number;
        memberId: number | null;
    } | null;
}

export interface OmsRewardItemDto {
    id: string;
    name: string;
    description: string;
    category: 'digital' | 'small' | 'mid' | 'premium';
    categoryLabel: string;
    pointsCost: number;
    availability: 'available' | 'limited' | 'coming_soon';
    image: string;
    featured: boolean;
    spec: string | null;
    sortOrder: number;
    positionMin?: number | null;
    positionMax?: number | null;
    positionLabel?: string | null;
}

export interface OmsMyRedemptionDto {
    id: number;
    rewardId: string;
    xpCost: number;
    status: 'pending' | 'approved' | 'rejected';
    note: string | null;
    createdAt: string;
    rewardName: string;
}

export interface OmsAdminRedemptionDto extends OmsMyRedemptionDto {
    userId: string;
    userName: string;
    userUsername: string | null;
}

export interface OmsAdminUserInfo {
    userId: string;
    name: string;
    email: string;
    username: string | null;
    image: string | null;
    isGlobalAdmin: boolean;
    grantedBy: string | null;
    createdAt: string;
}

export interface OmsInviteDto {
    id: number;
    userId: string;
    email: string;
    seasonId: number | null;
    status: 'pending' | 'accepted' | 'revoked';
    expiresAt: string;
    acceptedAt: string | null;
    createdAt: string;
    userName: string;
    userUsername: string | null;
    seasonName: string | null;
}

export interface OmsV2DrawWarning {
    code: 'insufficient_members' | 'missing_niches' | 'lone_wolf' | 'shortfall' | 'needs_admin_judge';
    memberId?: number;
    displayName?: string;
    message: string;
}

export interface OmsV2MemberDrawSummary {
    memberId: number;
    userId: string;
    displayName: string;
    challengerCount: number;
    hostCount: number;
    judgeCount: number;
    nicheCount: number;
    shortfall: number;
}

export interface OmsV2DrawPreviewResponse {
    ok: boolean;
    stats: {
        totalBattles: number;
        subNicheMatches: number;
        focusMatches: number;
        manualOverrides: number;
    };
    warnings: OmsV2DrawWarning[];
    memberSummaries: OmsV2MemberDrawSummary[];
    battles: Array<{
        challengerMemberId: number;
        challengerName: string;
        hostMemberId: number;
        hostName: string;
        judgeMemberId: number | null;
        judgeName: string | null;
        judgeAssigned?: boolean;
        legNumber: number;
        matchedFocusId: string;
        matchedSubNicheId: string | null;
        matchTier: OmsMatchTier;
        suggestedAt: string | null;
    }>;
}

export interface OmsBulkInviteResponse {
    ok: boolean;
    sent: Array<{
        userId: string;
        userName: string;
        email: string;
        inviteId: number;
        emailSent: boolean;
        emailSuppressed?: boolean;
    }>;
    skipped: Array<{
        userId: string;
        userName?: string;
        reason: 'not_found' | 'no_email' | 'mock_user' | 'already_invited' | 'already_accepted';
    }>;
}

export interface OmsMyInviteDto {
    id: number;
    seasonId: number | null;
    expiresAt: string;
    createdAt: string;
    seasonName: string | null;
}

export interface OmsRewardsPayload {
    items: OmsRewardItemDto[];
    prizesFinalized?: boolean;
    currentUser: {
        id: string;
        name: string;
        role: string | null;
        isOmsAdmin?: boolean;
        xpBalance: number;
        pendingXp?: number;
        availableXp: number;
    } | null;
    myRedemptions: OmsMyRedemptionDto[];
    adminRedemptions: OmsAdminRedemptionDto[];
}

export interface CreateOmsRewardPayload {
    id?: string;
    name: string;
    description: string;
    category: 'digital' | 'small' | 'mid' | 'premium';
    categoryLabel?: string;
    pointsCost: number;
    availability?: 'available' | 'limited' | 'coming_soon';
    image: string;
    featured?: boolean;
    spec?: string | null;
    sortOrder?: number;
    positionMin?: number | null;
    positionMax?: number | null;
    positionLabel?: string | null;
}

export type UpdateOmsRewardPayload = Partial<Omit<CreateOmsRewardPayload, 'id'>>;

export const omsApi = {
    getNiches: (seasonId?: number) =>
        omsFetch<OmsNichesPayload>(
            seasonId ? `/api/oms/niches?seasonId=${seasonId}` : '/api/oms/niches',
            { preferCookieIfUnsynced: true }
        ),

    getSeason: (seasonId?: number) =>
        omsFetch<OmsSeasonPayload>(
            seasonId ? `/api/oms/season?seasonId=${seasonId}` : '/api/oms/season',
            { preferCookieIfUnsynced: true }
        ),

    searchUsers: (q: string) =>
        omsFetch<{
            users: Array<{
                id: string;
                name: string;
                email?: string;
                username: string | null;
                image?: string | null;
                role?: string | null;
            }>;
            total?: number;
        }>(`/api/oms/users/search?q=${encodeURIComponent(q)}`),

    purgeMockData: (payload?: { resetAllSeasons?: boolean }) =>
        omsFetch<{ ok: boolean; purgedUsers: number; purgedSeasons: number }>(
            '/api/oms/admin/purge-mock-data',
            {
                method: 'POST',
                body: JSON.stringify(payload ?? {}),
            }
        ),

    createSeason: (payload: {
        number: number;
        name?: string;
        flowVersion?: 1 | 2;
        isClosedTest?: boolean;
        startsAt?: string | null;
        stage1EndsAt?: string | null;
        stage2EndsAt?: string | null;
        endsAt?: string | null;
    }) =>
        omsFetch<{ season: OmsSeasonInfo }>('/api/oms/seasons', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    updateSeason: (
        seasonId: number,
        payload: {
            name?: string;
            flowVersion?: 1 | 2;
            isClosedTest?: boolean;
            startsAt?: string | null;
            stage1EndsAt?: string | null;
            stage2EndsAt?: string | null;
            endsAt?: string | null;
        }
    ) =>
        omsFetch<{ season: OmsSeasonInfo }>(`/api/oms/seasons/${seasonId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        }),

    autofillClosedTestNiches: (seasonId: number) =>
        omsFetch<{ ok: boolean; filledCount: number; totalMembers: number }>(
            `/api/oms/seasons/${seasonId}/closed-test/autofill-niches`,
            { method: 'POST' }
        ),

    seedTestUsers: (seasonId?: number | null) =>
        omsFetch<{
            ok: boolean;
            createdCount: number;
            enrolledCount: number;
            totalTestUsers: number;
        }>('/api/oms/admin/test-users/seed', {
            method: 'POST',
            body: JSON.stringify(seasonId ? { seasonId } : {}),
        }),

    deleteTestUsers: () =>
        omsFetch<{ ok: boolean; deletedCount: number }>('/api/oms/admin/test-users', {
            method: 'DELETE',
        }),

    resetClosedTest: (
        seasonId: number,
        payload?: { keepRoster?: boolean; keepNiches?: boolean; exitClosedTest?: boolean }
    ) =>
        omsFetch<{ ok: boolean; season: OmsSeasonInfo }>(
            `/api/oms/seasons/${seasonId}/reset-test`,
            {
                method: 'POST',
                body: JSON.stringify(payload ?? {}),
            }
        ),

    clearClosedTest: (seasonId: number) =>
        omsFetch<{
            ok: boolean;
            clearedSeasonId: number;
            clearedSeasonName: string;
            deletedInvitesCount: number;
        }>(`/api/oms/seasons/${seasonId}/clear-test`, {
            method: 'POST',
        }),

    deleteDraftSeason: (seasonId: number) =>
        omsFetch<{
            ok: boolean;
            deletedSeasonId: number;
            deletedSeasonName: string;
            deletedInvitesCount: number;
            reassignedInvitesCount?: number;
            movedMembersCount?: number;
            fallbackSeasonId?: number | null;
            fallbackSeasonName?: string | null;
        }>(`/api/oms/seasons/${seasonId}`, {
            method: 'DELETE',
        }),

    getMyNiches: (seasonId: number) =>
        omsFetch<{
            seasonId: number;
            flowVersion: number;
            locked: boolean;
            choices: OmsNicheChoice[];
            focusCatalogue: ReadonlyArray<OmsFocusDefinition>;
        }>(`/api/oms/seasons/${seasonId}/my-niches`),

    saveMyNiches: (seasonId: number, choices: OmsNicheChoice[]) =>
        omsFetch<{ ok: boolean; choices: OmsNicheChoice[] }>(
            `/api/oms/seasons/${seasonId}/my-niches`,
            {
                method: 'PUT',
                body: JSON.stringify({ choices }),
            }
        ),

    previewV2Draw: (seasonId: number, payload?: { allowManualOverrides?: boolean }) =>
        omsFetch<OmsV2DrawPreviewResponse>(`/api/oms/seasons/${seasonId}/draw-preview`, {
            method: 'POST',
            body: JSON.stringify(payload ?? {}),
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

    lockSeason: (seasonId: number, payload?: { allowManualOverrides?: boolean }) =>
        omsFetch<{
            ok: boolean;
            pairingsCreated: number;
            stats?: OmsV2DrawPreviewResponse['stats'];
            warnings?: OmsV2DrawWarning[];
        }>(`/api/oms/seasons/${seasonId}/lock`, {
            method: 'POST',
            body: JSON.stringify(payload ?? {}),
        }),

    completeSeason: (seasonId: number) =>
        omsFetch<{ ok: boolean; season: OmsSeasonInfo }>(`/api/oms/seasons/${seasonId}/complete`, {
            method: 'POST',
        }),

    submitTopic: (
        battleId: number,
        payload: {
            topic: string;
            category: string;
            scheduledAt?: string;
            battleFormat?: OmsBattleFormat;
        }
    ) =>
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
        omsFetch<{
            episode: OmsEpisodeInfo;
            deduplicated: boolean;
        }>(`/api/oms/seasons/${seasonId}/episodes`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    getLeaderboard: (seasonId: number) =>
        omsFetch<{
            seasonId: number;
            season: OmsSeasonInfo;
            leaderboard: OmsLeaderboardRow[];
            currentUser: {
                id: string;
                name: string;
                email: string;
                username: string | null;
                image: string | null;
                role: string | null;
                xpBalance: number;
                seasonXp: number;
                memberId: number | null;
            } | null;
        }>(`/api/oms/seasons/${seasonId}/leaderboard`),

    getMyXp: () => omsFetch<OmsMyXpResponse>('/api/oms/me/xp', { preferCookieIfUnsynced: true }),

    getAdmins: () => omsFetch<{ admins: OmsAdminUserInfo[] }>('/api/oms/admins'),

    addAdmin: (userId: string) =>
        omsFetch<{ admin: OmsAdminUserInfo }>('/api/oms/admins', {
            method: 'POST',
            body: JSON.stringify({ userId }),
        }),

    removeAdmin: (userId: string) =>
        omsFetch<{ ok: boolean }>(`/api/oms/admins/${encodeURIComponent(userId)}`, {
            method: 'DELETE',
        }),

    getInvites: () => omsFetch<{ invites: OmsInviteDto[] }>('/api/oms/invites'),

    createInvite: (payload: { userId: string; seasonId?: number | null }) =>
        omsFetch<{
            invite: OmsInviteDto;
            emailSent: boolean;
            emailSuppressed?: boolean;
            inviteUrl: string;
        }>('/api/oms/invites', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    createBulkInvites: (payload: { userIds: string[]; seasonId?: number | null }) =>
        omsFetch<OmsBulkInviteResponse>('/api/oms/invites/bulk', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    revokeInvite: (inviteId: number) =>
        omsFetch<{ ok: boolean }>(`/api/oms/invites/${inviteId}`, {
            method: 'DELETE',
        }),

    getMe: () =>
        omsFetch<{
            hasAccess: boolean;
            isAdmin: boolean;
            isMember: boolean;
            hasAcceptedInvite: boolean;
            xpBalance: number;
            pendingInvites: OmsMyInviteDto[];
            myNiches?: OmsNicheChoice[];
        }>('/api/oms/me', { preferCookieIfUnsynced: true }),

    getMyInvites: () => omsFetch<{ invites: OmsMyInviteDto[] }>('/api/oms/invites/mine'),

    acceptInvite: (payload: { token?: string; inviteId?: number }) =>
        omsFetch<{
            ok: boolean;
            seasonId: number | null;
            seasonName?: string | null;
            addedToSeason: boolean;
        }>(
            '/api/oms/invites/accept',
            {
                method: 'POST',
                body: JSON.stringify(payload),
            }
        ),

    getPublicLeaderboard: () =>
        omsFetch<OmsPublicLeaderboardPayload>('/api/oms/leaderboard/public', { skipAuth: true }),

    getHolidayMode: () => omsFetch<{ holidayEnabled: boolean }>('/api/oms/holiday', { skipAuth: true }),

    setHolidayMode: (holidayEnabled: boolean) =>
        omsFetch<{ holidayEnabled: boolean }>('/api/oms/holiday', {
            method: 'PATCH',
            body: JSON.stringify({ holidayEnabled }),
        }),

    getRewards: () => omsFetch<OmsRewardsPayload>('/api/oms/rewards', { preferCookieIfUnsynced: true }),

    createReward: (payload: CreateOmsRewardPayload) =>
        omsFetch<{ item: OmsRewardItemDto }>('/api/oms/rewards', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    updateReward: (rewardId: string, payload: UpdateOmsRewardPayload) =>
        omsFetch<{ item: OmsRewardItemDto }>(`/api/oms/rewards/${encodeURIComponent(rewardId)}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        }),

    deleteReward: (rewardId: string) =>
        omsFetch<{ ok: boolean; id: string }>(`/api/oms/rewards/${encodeURIComponent(rewardId)}`, {
            method: 'DELETE',
        }),

    redeemReward: (rewardId: string, note?: string) =>
        omsFetch<{ redemption: OmsMyRedemptionDto }>('/api/oms/rewards/redeem', {
            method: 'POST',
            body: JSON.stringify({ rewardId, note }),
        }),

    reviewRedemption: (redemptionId: number, action: 'approve' | 'reject', note?: string) =>
        omsFetch(`/api/oms/redemptions/${redemptionId}`, {
            method: 'PATCH',
            body: JSON.stringify({ action, note }),
        }),

    postBattleSessionLink: (battleId: number, sessionUrl: string) =>
        omsFetch<{ ok: boolean; sessionUrl: string; judgeNotified: boolean }>(
            `/api/oms/battles/${battleId}/session-link`,
            {
                method: 'POST',
                body: JSON.stringify({ sessionUrl }),
            }
        ),

    updateBattleFormat: (battleId: number, battleFormat: OmsBattleFormat) =>
        omsFetch<{ ok: boolean; battleFormat: OmsBattleFormat }>(
            `/api/oms/battles/${battleId}/format`,
            {
                method: 'PATCH',
                body: JSON.stringify({ battleFormat }),
            }
        ),

    submitBattleEntry: (
        battleId: number,
        payload: { submissionUrl: string; note?: string; side?: 'challenger' | 'host' }
    ) =>
        omsFetch<{
            ok: boolean;
            side: 'challenger' | 'host';
            submissionUrl: string;
            note: string | null;
            submittedAt: string;
            bothSubmitted: boolean;
            judgeNotified: boolean;
        }>(`/api/oms/battles/${battleId}/submission`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    voteBattlePeer: (
        battleId: number,
        payload: {
            memberAPoints: number;
            memberBPoints: number;
            note?: string;
            voterMemberId?: number;
        }
    ) =>
        omsFetch<{ ok: boolean; memberAPoints: number; memberBPoints: number }>(
            `/api/oms/battles/${battleId}/vote`,
            {
                method: 'POST',
                body: JSON.stringify(payload),
            }
        ),

    finalizeBattleVotes: (battleId: number) =>
        omsFetch<{
            ok: boolean;
            memberATotalPoints: number;
            memberBTotalPoints: number;
            votesCount: number;
            alreadyFinalized?: boolean;
        }>(`/api/oms/battles/${battleId}/votes/finalize`, {
            method: 'POST',
        }),

    upsertOpenSession: (
        seasonId: number,
        payload: {
            memberId?: number;
            topic: string;
            focusId?: string | null;
            subNicheId?: string | null;
            scheduledAt?: string | null;
            resourceUrl?: string | null;
        }
    ) =>
        omsFetch<{ ok: boolean; session: OmsOpenSessionDto }>(
            `/api/oms/seasons/${seasonId}/open-sessions`,
            {
                method: 'POST',
                body: JSON.stringify(payload),
            }
        ),

    endOpenSession: (sessionId: number) =>
        omsFetch<{ ok: boolean; session: OmsOpenSessionDto }>(
            `/api/oms/open-sessions/${sessionId}/end`,
            { method: 'POST' }
        ),

    voteOpenSession: (sessionId: number, payload: { points: number; note?: string }) =>
        omsFetch<{ ok: boolean; points: number }>(`/api/oms/open-sessions/${sessionId}/vote`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    finalizeOpenSession: (sessionId: number) =>
        omsFetch<{ ok: boolean; totalPoints: number; votesCount: number }>(
            `/api/oms/open-sessions/${sessionId}/finalize`,
            { method: 'POST' }
        ),

    pairOpenDialogues: (seasonId: number) =>
        omsFetch<{ ok: boolean; groupsCreated: number }>(
            `/api/oms/seasons/${seasonId}/open-dialogues/pair`,
            { method: 'POST' }
        ),

    completeOpenDialogue: (
        dialogueId: number,
        payload: { title: string; discussionUrl: string }
    ) =>
        omsFetch<{ ok: boolean; dialogue: OmsOpenDialogueDto; awardedCount: number }>(
            `/api/oms/open-dialogues/${dialogueId}/complete`,
            {
                method: 'POST',
                body: JSON.stringify(payload),
            }
        ),

    setPrizesFinalized: (prizesFinalized: boolean) =>
        omsFetch<{ ok: boolean; prizesFinalized: boolean }>('/api/oms/prizes/status', {
            method: 'PATCH',
            body: JSON.stringify({ prizesFinalized }),
        }),
};

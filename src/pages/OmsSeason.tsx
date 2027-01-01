import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { omsKeys, useOmsRealtimeSync } from '@/lib/omsQuery';
import {
    AlertTriangle,
    ArrowDown,
    Calendar,
    CheckCircle2,
    ChevronRight,
    FileText,
    Flag,
    Lock,
    Mic,
    Shield,
    Video,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    omsApi,
    type OmsBattleFormat,
    type OmsBattleInfo,
    type OmsLeaderboardRow,
    type OmsMyInviteDto,
    type OmsMyXpResponse,
    type OmsPublicLeaderboardPayload,
    type OmsSeasonPayload,
} from '@/lib/omsApi';
import {
    formatScoreSubmitToast,
    getParticipantName,
    getRecommendedBattleFormat,
    validateJudgeScoreForm,
} from '@/lib/omsBattle';
import { computeTopicCategoryGuardrail } from '@/lib/omsSeasonGuardrails';
import { useSession } from '@/lib/auth-client';
import { getApiUrl } from '@/lib/api-config';
import { safeHttpUrl } from '@/lib/url';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import { OmsNichePickerCard } from '@/components/oms/OmsNichePickerCard';
import { OmsStandingsView } from '@/components/oms/OmsStandingsView';
import { OmsFixturesBoard } from '@/components/oms/OmsFixturesBoard';
import { OmsMemberAvatar } from '@/components/oms/OmsMemberAvatar';
import { getClientPrizeBracketForRank } from '@/data/omsRewards';
import { OmsIcon } from '@/components/oms/OmsIcon';
import { getFocusLabel, getMatchTierLabel, getSubNicheLabel } from '@/lib/omsNiches';
import {
    getCachedOmsSeasonSnapshot,
    setCachedOmsIdentity,
    setCachedOmsSeasonSnapshot,
} from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';
import { OmsSideQuestsPanel } from '@/components/oms/OmsSideQuestsPanel';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const OmsSeasonTree = lazy(() =>
    import('@/components/oms/OmsSeasonTree').then((m) => ({ default: m.OmsSeasonTree }))
);
const OmsXpHistory = lazy(() =>
    import('@/components/oms/OmsXpHistory').then((m) => ({ default: m.OmsXpHistory }))
);
const OmsOpenSessionsPanel = lazy(() =>
    import('@/components/oms/OmsOpenSessionsPanel').then((m) => ({
        default: m.OmsOpenSessionsPanel,
    }))
);
const OmsOpenDialoguesPanel = lazy(() =>
    import('@/components/oms/OmsOpenDialoguesPanel').then((m) => ({
        default: m.OmsOpenDialoguesPanel,
    }))
);
const OmsEventBreakdownDialog = lazy(() =>
    import('@/components/oms/OmsEventBreakdownDialog').then((m) => ({
        default: m.OmsEventBreakdownDialog,
    }))
);
const OmsV2AnnouncementModal = lazy(() =>
    import('@/components/oms/OmsV2AnnouncementModal').then((m) => ({
        default: m.OmsV2AnnouncementModal,
    }))
);

const LazyTabFallback = () => (
    <div className="py-10 text-center text-xs text-zinc-500">Loading...</div>
);
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';

function getBattleDisplayStatus(battle: OmsBattleInfo): {
    key: string;
    label: string;
    badgeClass: string;
} {
    if (battle.status === 'completed') {
        return {
            key: 'completed',
            label: 'Completed',
            badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
        };
    }
    if (battle.status === 'forfeit') {
        return {
            key: 'forfeit',
            label: 'Forfeit',
            badgeClass: 'border-red-500/30 bg-red-500/10 text-red-300',
        };
    }
    if (battle.topicStatus === 'approved') {
        return {
            key: 'topic_approved',
            label: 'Ready to Battle',
            badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
        };
    }
    if (battle.topicStatus === 'submitted') {
        return {
            key: 'topic_submitted',
            label: 'Needs Judge Approval',
            badgeClass: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
        };
    }
    if (battle.topicStatus === 'changes_requested') {
        return {
            key: 'changes_requested',
            label: 'Revision Requested',
            badgeClass: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
        };
    }
    return {
        key: 'pending_topic',
        label: 'Awaiting Topic',
        badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    };
}

export default function OmsSeason() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = searchParams.get('tab') || 'workspace';
    const [stageModalOpen, setStageModalOpen] = useState(false);
    const setActiveTab = (tab: string) => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.set('tab', tab);
                return next;
            },
            { replace: true }
        );
    };
    const [fixturesView, setFixturesView] = useState<'board' | 'list'>('board');
    const { data: authSession, isPending: sessionPending } = useSession();
    const [selectedSeasonId, setSelectedSeasonId] = useState<number | undefined>(undefined);
    const getInitialSeason = () =>
        queryClient.getQueryData<OmsSeasonPayload>(omsKeys.season(selectedSeasonId)) ??
        getCachedOmsSeasonSnapshot<OmsSeasonPayload>(selectedSeasonId);
    const [data, setData] = useState<OmsSeasonPayload | null>(() => getInitialSeason() ?? null);
    const [accessError, setAccessError] = useState<'unauthenticated' | 'forbidden' | null>(null);
    const [loading, setLoading] = useState(() => !getInitialSeason());
    const [busy, setBusy] = useState(false);
    const [xpData, setXpData] = useState<OmsMyXpResponse | null>(
        () => queryClient.getQueryData<OmsMyXpResponse>(omsKeys.xp()) ?? null
    );
    const [xpLoading, setXpLoading] = useState(
        () => !queryClient.getQueryData<OmsMyXpResponse>(omsKeys.xp())
    );
    const [xpError, setXpError] = useState(false);
    const sessionPendingRef = useRef(sessionPending);
    sessionPendingRef.current = sessionPending;

    // Active battle modal
    const [selectedBattleId, setSelectedBattleId] = useState<number | null>(null);
    const [topicForm, setTopicForm] = useState({ topic: '', category: '', scheduledAt: '' });
    const [scheduleInput, setScheduleInput] = useState('');
    const [scoreForm, setScoreForm] = useState({ scoreA: '', scoreB: '', feedback: '' });
    const [forfeitConfirmMemberId, setForfeitConfirmMemberId] = useState<number | null>(null);

    // Fixtures filters
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [fixtureSearch, setFixtureSearch] = useState('');
    const [guideOpen, setGuideOpen] = useState(false);
    const [myPendingInvites, setMyPendingInvites] = useState<OmsMyInviteDto[]>([]);
    const [publicLeaderboard, setPublicLeaderboard] = useState<OmsPublicLeaderboardPayload | null>(null);
    const [sessionLinkDraft, setSessionLinkDraft] = useState('');
    const [submissionUrlDraft, setSubmissionUrlDraft] = useState('');
    const [submissionNoteDraft, setSubmissionNoteDraft] = useState('');
    const [submissionAdminSide, setSubmissionAdminSide] = useState<'challenger' | 'host'>('challenger');
    const [peerVoteMemberA, setPeerVoteMemberA] = useState(5);
    const [peerVoteMemberB, setPeerVoteMemberB] = useState(5);
    const [peerVoteNote, setPeerVoteNote] = useState('');
    const [peerVoteProxyMemberId, setPeerVoteProxyMemberId] = useState<string>('');
    const [confirmPeerVoteOpen, setConfirmPeerVoteOpen] = useState(false);
    const [breakdownRow, setBreakdownRow] = useState<OmsLeaderboardRow | null>(null);
    const [confirmV2ScoreOpen, setConfirmV2ScoreOpen] = useState(false);

    const loadXp = useCallback(
        async (silent = false) => {
            if (!silent) {
                setXpLoading((prev) => (queryClient.getQueryData(omsKeys.xp()) ? prev : true));
            }
            setXpError(false);
            try {
                const payload = await omsApi.getMyXp();
                setXpData(payload);
                queryClient.setQueryData(omsKeys.xp(), payload);
            } catch {
                if (!silent) {
                    setXpData(null);
                    setXpError(true);
                }
            } finally {
                setXpLoading(false);
            }
        },
        [queryClient]
    );

    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;
    const loadedSeasonKeyRef = useRef<string | null>(null);

    const loadSeason = useCallback(
        async (seasonId?: number, background = false) => {
            const existing =
                queryClient.getQueryData<OmsSeasonPayload>(omsKeys.season(seasonId)) ??
                getCachedOmsSeasonSnapshot<OmsSeasonPayload>(seasonId);
            if (existing && !background) {
                setData(existing);
                setLoading(false);
            } else if (!existing && !background) {
                setLoading(true);
            }
            if (!background) {
                setXpError(false);
            }

            try {
                const payload = await omsApi.getSeason(seasonId);
                setData(payload);
                queryClient.setQueryData(omsKeys.season(seasonId), payload);
                setCachedOmsSeasonSnapshot(seasonId, payload);
                if (payload.activeSeason?.id !== undefined) {
                    queryClient.setQueryData(omsKeys.season(payload.activeSeason.id), payload);
                    setCachedOmsSeasonSnapshot(payload.activeSeason.id, payload);
                }
                setAccessError(null);
                setLoading(false);

                if (payload.currentUser) {
                    setCachedOmsIdentity({
                        xpBalance: payload.currentUser.xpBalance,
                        isAdmin: Boolean(
                            payload.currentUser.isOmsAdmin || payload.currentUser.role === 'admin'
                        ),
                    });
                    // Only fetch XP history when the user is viewing the Workspace tab where it renders
                    if (activeTabRef.current === 'workspace') {
                        const xpState = queryClient.getQueryState(omsKeys.xp());
                        const xpFresh =
                            Boolean(xpState?.data) &&
                            Date.now() - (xpState?.dataUpdatedAt ?? 0) < 30_000;
                        if (!xpFresh || background) {
                            void loadXp(background);
                        }
                    }
                } else {
                    setXpData(null);
                    setXpLoading(false);
                }
            } catch (err: unknown) {
                const status = (err as { status?: number })?.status;
                if (status === 401 && sessionPendingRef.current) {
                    // Wait for auth session resolution before showing sign-in gate
                    return;
                }
                if (background) {
                    // Keep existing UI stable if a silent background sync fails transiently
                    return;
                }
                setData(null);
                setXpData(null);
                setXpLoading(false);
                if (status === 401) {
                    setAccessError('unauthenticated');
                    omsApi
                        .getPublicLeaderboard()
                        .then((res) => setPublicLeaderboard(res))
                        .catch(() => setPublicLeaderboard(null));
                } else if (status === 403) {
                    setAccessError('forbidden');
                    omsApi
                        .getMyInvites()
                        .then((res) => setMyPendingInvites(res.invites))
                        .catch(() => setMyPendingInvites([]));
                    omsApi
                        .getPublicLeaderboard()
                        .then((res) => setPublicLeaderboard(res))
                        .catch(() => setPublicLeaderboard(null));
                } else {
                    toast.error(err instanceof Error ? err.message : 'Failed to load OMS season');
                }
            } finally {
                if (!sessionPendingRef.current) {
                    setLoading(false);
                }
            }
        },
        [queryClient, loadXp]
    );

    const canFetchImmediately = useMemo(
        () => typeof window !== 'undefined' && getApiUrl('/api/oms/season').startsWith('/'),
        []
    );

    useEffect(() => {
        if (!sessionPending && !authSession?.user) {
            setData(null);
            setXpData(null);
            setXpLoading(false);
            setAccessError('unauthenticated');
            setLoading(false);
            loadedSeasonKeyRef.current = null;
            return;
        }
        if (sessionPending && !canFetchImmediately) return;
        const seasonKey = String(selectedSeasonId ?? 'active');
        const state = queryClient.getQueryState(omsKeys.season(selectedSeasonId));
        const isFresh = Boolean(state?.data) && Date.now() - (state?.dataUpdatedAt ?? 0) < 15_000;
        if (isFresh && state?.data) {
            setData(state.data as OmsSeasonPayload);
            setLoading(false);
            loadedSeasonKeyRef.current = seasonKey;
            return;
        }
        // Avoid firing a duplicate fetch when useSession() resolves right after the initial cookie fetch
        if (loadedSeasonKeyRef.current === seasonKey && data && !accessError) {
            return;
        }
        loadedSeasonKeyRef.current = seasonKey;
        void loadSeason(selectedSeasonId);
    }, [
        loadSeason,
        selectedSeasonId,
        sessionPending,
        canFetchImmediately,
        authSession?.user,
        authSession?.session?.token,
        queryClient,
        data,
        accessError,
    ]);

    // Lazily load XP history when switching to the Workspace tab
    useEffect(() => {
        if (activeTab !== 'workspace' || !data?.currentUser) return;
        const xpState = queryClient.getQueryState(omsKeys.xp());
        const xpFresh =
            Boolean(xpState?.data) && Date.now() - (xpState?.dataUpdatedAt ?? 0) < 60_000;
        if (!xpFresh) {
            void loadXp(Boolean(xpData));
        }
    }, [activeTab, data?.currentUser, loadXp, queryClient, xpData]);

    const syncSeason = useCallback(() => {
        void loadSeason(selectedSeasonId, true);
    }, [loadSeason, selectedSeasonId]);

    useOmsRealtimeSync(!accessError && Boolean(data), syncSeason);

    // Warm lazy tab chunks on idle after initial data arrives so tab switching is instantaneous
    useEffect(() => {
        if (!data || typeof window === 'undefined') return;
        const timer = window.setTimeout(() => {
            void import('@/components/oms/OmsXpHistory').catch(() => {});
            void import('@/components/oms/OmsSeasonTree').catch(() => {});
            void import('@/components/oms/OmsOpenSessionsPanel').catch(() => {});
            void import('@/components/oms/OmsOpenDialoguesPanel').catch(() => {});
        }, 400);
        return () => window.clearTimeout(timer);
    }, [data]);

    const currentUser = data?.currentUser ?? null;
    const isAdmin = Boolean(currentUser?.isOmsAdmin || currentUser?.role === 'admin');
    const activeSeason = data?.activeSeason ?? null;
    const isSeasonCompleted = activeSeason?.status === 'completed';
    const canViewFullSeason = Boolean(
        isAdmin || (data && (data.isSeasonMember ?? Boolean(currentUser?.memberId)))
    );

    const categoryLabelMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const c of data?.categories ?? []) map.set(c.id, c.label);
        return map;
    }, [data?.categories]);

    const memberNameById = useMemo(() => {
        const map = new Map<number, string>();
        for (const m of data?.members ?? []) map.set(m.id, m.displayName);
        return map;
    }, [data?.members]);

    const selectedBattle = useMemo(
        () => data?.battles.find((b) => b.id === selectedBattleId) ?? null,
        [data?.battles, selectedBattleId]
    );

    const topicGuardrail = useMemo(() => {
        if (!selectedBattle || !data) return null;
        return computeTopicCategoryGuardrail({
            pickerMemberId: selectedBattle.topicPickerId,
            currentBattleId: selectedBattle.id,
            battles: data.battles,
            categories: data.categories,
        });
    }, [selectedBattle, data]);

    const openBattleModal = (battle: OmsBattleInfo) => {
        setSelectedBattleId(battle.id);
        const guardrail = data
            ? computeTopicCategoryGuardrail({
                  pickerMemberId: battle.topicPickerId,
                  currentBattleId: battle.id,
                  battles: data.battles,
                  categories: data.categories,
              })
            : null;
        setTopicForm({
            topic: battle.topic ?? '',
            category:
                battle.category ??
                guardrail?.recommendedCategoryId ??
                (data?.categories[0]?.id ?? ''),
            scheduledAt: battle.scheduledAt ? battle.scheduledAt.slice(0, 16) : '',
        });
        setScheduleInput(battle.scheduledAt ? battle.scheduledAt.slice(0, 16) : '');
        setForfeitConfirmMemberId(null);
        const myExistingScore = battle.scores.find(
            (s) => s.judgeMemberId === currentUser?.memberId
        );
        setScoreForm({
            scoreA: myExistingScore ? String(myExistingScore.memberAScore) : '',
            scoreB: myExistingScore ? String(myExistingScore.memberBScore) : '',
            feedback: myExistingScore?.feedback ?? '',
        });
    };

    const myBattles = useMemo(() => {
        if (!data || !currentUser?.memberId) return [];
        return data.battles.filter(
            (b) =>
                b.memberAId === currentUser.memberId ||
                b.memberBId === currentUser.memberId
        );
    }, [data, currentUser?.memberId]);

    const myJudging = useMemo(() => {
        if (!data || !currentUser?.memberId) return [];
        return data.battles.filter(
            (b) =>
                b.isAssignedJudge ||
                b.judges.some((j) => j.judgeMemberId === currentUser.memberId)
        );
    }, [data, currentUser?.memberId]);

    const actionQueue = useMemo(() => {
        if (!data || !currentUser?.memberId || isSeasonCompleted) return [];
        const items: Array<{ battle: OmsBattleInfo; actionLabel: string }> = [];
        for (const b of data.battles) {
            if (b.status === 'completed' || b.status === 'forfeit') continue;
            const isPicker = b.topicPickerId === currentUser.memberId;
            const isJudge =
                Boolean(b.isAssignedJudge) ||
                b.judges.some((j) => j.judgeMemberId === currentUser.memberId);
            const hasScored = b.scores.some(
                (s) => s.judgeMemberId === currentUser.memberId || (b.isAssignedJudge && s.judgeMemberId === 0)
            );

            if (isPicker && (b.topicStatus === 'pending' || b.topicStatus === 'changes_requested')) {
                items.push({
                    battle: b,
                    actionLabel: b.topicStatus === 'changes_requested' ? 'Revise Topic' : 'Pick Topic',
                });
            } else if (isJudge && b.topicStatus === 'submitted') {
                items.push({ battle: b, actionLabel: 'Approve Topic' });
            } else if (isJudge && b.topicStatus === 'approved' && !hasScored) {
                items.push({ battle: b, actionLabel: 'Submit Score' });
            }
        }
        return items;
    }, [data, currentUser?.memberId, isSeasonCompleted]);

    const filteredBattles = useMemo(() => {
        const list = data?.battles ?? [];
        const q = fixtureSearch.trim().toLowerCase();
        return list.filter((b) => {
            const display = getBattleDisplayStatus(b);
            if (statusFilter !== 'all' && display.key !== statusFilter) return false;
            if (!q) return true;
            const catLabel = b.category ? categoryLabelMap.get(b.category) ?? b.category : '';
            const text = [
                b.memberA?.displayName,
                b.memberB?.displayName,
                b.topic,
                catLabel,
                ...b.judges.map((j) => j.name),
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return text.includes(q);
        });
    }, [data?.battles, statusFilter, fixtureSearch, categoryLabelMap]);

    const seasonStats = useMemo(() => {
        const battles = data?.battles ?? [];
        const completed = battles.filter(
            (b) => b.status === 'completed' || b.status === 'forfeit'
        ).length;
        const myRowIdx = (data?.leaderboard ?? []).findIndex(
            (r) => r.userId === currentUser?.id
        );
        const myRow = myRowIdx >= 0 ? data?.leaderboard[myRowIdx] : null;
        return {
            totalBattles: battles.length,
            completedBattles: completed,
            myRank: myRowIdx >= 0 ? myRowIdx + 1 : null,
            myCategoriesCount: myRow?.categoriesCovered.length ?? 0,
        };
    }, [data, currentUser?.id]);

    const seasonPhase = useMemo(() => {
        if (!activeSeason) return 0;
        if (activeSeason.status === 'completed') return 4;
        if (activeSeason.status === 'draft') return 1;
        if (seasonStats.completedBattles < seasonStats.totalBattles || seasonStats.totalBattles === 0) {
            return 3;
        }
        return 4;
    }, [activeSeason, seasonStats]);

    // ─── Handlers ─────────────────────────────────────────────────────────────
    const handleAcceptPendingInvite = async (inviteId: number) => {
        setBusy(true);
        try {
            await omsApi.acceptInvite({ inviteId });
            toast.success('Evergreeners account linked to OMS');
            setMyPendingInvites([]);
            await loadSeason(selectedSeasonId);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to accept invite');
        } finally {
            setBusy(false);
        }
    };

    const handleSubmitTopic = async () => {
        if (!selectedBattle) return;
        if (!topicForm.topic.trim() || !topicForm.category) {
            toast.error('Enter a topic and select a category');
            return;
        }
        setBusy(true);
        try {
            await omsApi.submitTopic(selectedBattle.id, {
                topic: topicForm.topic,
                category: topicForm.category,
                ...(topicForm.scheduledAt ? { scheduledAt: topicForm.scheduledAt } : {}),
            });
            toast.success('Topic submitted for judge approval');
            await loadSeason(activeSeason?.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleApproveTopic = async () => {
        if (!selectedBattle) return;
        setBusy(true);
        try {
            await omsApi.approveTopic(selectedBattle.id);
            toast.success('Topic approved');
            await loadSeason(activeSeason?.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleRequestTopicChanges = async () => {
        if (!selectedBattle) return;
        setBusy(true);
        try {
            await omsApi.requestTopicChanges(selectedBattle.id);
            toast.success('Topic revision requested');
            await loadSeason(activeSeason?.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleUpdateSchedule = async () => {
        if (!selectedBattle || !scheduleInput) {
            toast.error('Select a date and time');
            return;
        }
        setBusy(true);
        try {
            await omsApi.updateSchedule(selectedBattle.id, scheduleInput);
            toast.success(
                selectedBattle.scheduledAt ? 'Early reschedule recorded' : 'Battle date scheduled'
            );
            await loadSeason(activeSeason?.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleSubmitScore = async () => {
        if (!selectedBattle) return;
        const validation = validateJudgeScoreForm(scoreForm);
        if (!validation.ok || !validation.value) {
            toast.error(validation.error ?? 'Enter valid scores and feedback');
            return;
        }
        setBusy(true);
        try {
            const result = await omsApi.submitScore(selectedBattle.id, validation.value);
            toast.success(
                formatScoreSubmitToast(result, {
                    memberAId: selectedBattle.memberAId,
                    memberBId: selectedBattle.memberBId,
                    memberAName: selectedBattle.memberA?.displayName ?? 'Member A',
                    memberBName: selectedBattle.memberB?.displayName ?? 'Member B',
                })
            );
            await loadSeason(activeSeason?.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleForfeit = async (forfeitMemberId: number) => {
        if (!selectedBattle) return;
        setBusy(true);
        try {
            await omsApi.recordForfeit(selectedBattle.id, forfeitMemberId);
            const forfeitedName = getParticipantName(
                forfeitMemberId,
                selectedBattle.memberAId,
                selectedBattle.memberBId,
                selectedBattle.memberA?.displayName ?? 'Member A',
                selectedBattle.memberB?.displayName ?? 'Member B'
            );
            setForfeitConfirmMemberId(null);
            toast.success(`Forfeit recorded for ${forfeitedName}`);
            await loadSeason(activeSeason?.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const renderFixtureRow = (battle: OmsBattleInfo) => {
        const display = getBattleDisplayStatus(battle);
        const catLabel = battle.category ? categoryLabelMap.get(battle.category) ?? battle.category : null;
        const isSubmissionFormat = battle.battleFormat === 'submission';
        const peerVotingOpen = Boolean(
            activeSeason?.flowVersion === 2 &&
                battle.status === 'completed' &&
                battle.peerVoting?.isWindowOpen
        );
        return (
            <button
                key={battle.id}
                type="button"
                onClick={() => openBattleModal(battle)}
                className="w-full min-w-0 overflow-hidden text-left group rounded-xl border border-primary/25 bg-black hover:bg-black/70 hover:border-primary/30 transition-colors p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
                <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 min-w-0">
                        <span className="text-xs font-mono text-zinc-500 shrink-0">
                            #{battle.battleNumber ?? battle.id}
                        </span>
                        <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                            <OmsMemberAvatar
                                userId={battle.memberA?.userId}
                                displayName={battle.memberA?.displayName ?? 'Member A'}
                                avatarUrl={battle.memberA?.avatarUrl}
                                size="xs"
                            />
                            <span className="font-semibold text-white break-words leading-snug">
                                {battle.memberA?.displayName ?? 'Member A'}
                            </span>
                        </span>
                        <OmsIcon name="arrow_forward" className="text-[15px] text-primary/70 shrink-0" />
                        <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                            <OmsMemberAvatar
                                userId={battle.memberB?.userId}
                                displayName={battle.memberB?.displayName ?? 'Member B'}
                                avatarUrl={battle.memberB?.avatarUrl}
                                size="xs"
                            />
                            <span className="font-semibold text-white break-words leading-snug">
                                {battle.memberB?.displayName ?? 'Member B'}
                            </span>
                        </span>
                        {isSubmissionFormat && (
                            <Badge
                                variant="outline"
                                className="border-sky-500/35 bg-sky-500/10 text-sky-300 text-[10px] h-5 px-1.5 shrink-0"
                            >
                                Submission
                            </Badge>
                        )}
                        {peerVotingOpen && (
                            <Badge
                                variant="outline"
                                className="border-teal-500/35 bg-teal-500/10 text-teal-300 text-[10px] h-5 px-1.5 shrink-0"
                            >
                                Peer Voting Open
                            </Badge>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 min-w-0">
                        <span className="truncate max-w-full sm:max-w-md text-zinc-300">
                            {battle.topic || 'No topic submitted yet'}
                        </span>
                        {catLabel && <span className="text-zinc-500 shrink-0">· {catLabel}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
                        <span className="truncate max-w-full">
                            {activeSeason?.flowVersion === 2 ? 'Challenger' : 'Picker'}:{' '}
                            {battle.topicPicker?.displayName ?? 'TBD'}
                        </span>
                        <span className="truncate max-w-full">
                            {activeSeason?.flowVersion === 2 ? 'Judge' : 'Judges'}:{' '}
                            {activeSeason?.flowVersion === 2
                                ? battle.isAssignedJudge
                                    ? 'You (Anonymous Judge)'
                                    : battle.judgeAssigned
                                    ? 'Anonymous Judge'
                                    : 'No judge assigned'
                                : battle.judges.map((j) => j.name).join(', ') || 'TBD'}
                        </span>
                        {activeSeason?.flowVersion === 2 && battle.matchTier && (
                            <span className="text-emerald-400/90 truncate max-w-full">
                                {getMatchTierLabel(battle.matchTier)}:{' '}
                                {battle.matchedSubNicheId
                                    ? getSubNicheLabel(battle.matchedSubNicheId)
                                    : getFocusLabel(battle.matchedFocusId)}
                            </span>
                        )}
                        {battle.scheduledAt && (
                            <span className="inline-flex items-center gap-1 shrink-0">
                                <Calendar className="h-3 w-3" />
                                {new Date(battle.scheduledAt).toLocaleDateString()}
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 w-full sm:w-auto border-t border-white/5 pt-2.5 sm:border-0 sm:pt-0 min-w-0">
                    {battle.status === 'completed' && (
                        <div className="text-left sm:text-right text-xs tabular-nums min-w-0 max-w-full">
                            <div className="font-semibold text-white">
                                {battle.memberAAvgScore?.toFixed(1)} – {battle.memberBAvgScore?.toFixed(1)}
                            </div>
                            <div className={`${battle.winnerMemberId ? 'text-emerald-400' : 'text-zinc-400'} truncate max-w-[180px] sm:max-w-none`}>
                                {battle.winnerMemberId
                                    ? `${
                                          battle.winnerMemberId === battle.memberAId
                                              ? battle.memberA?.displayName
                                              : battle.memberB?.displayName
                                      } won`
                                    : 'Tie · no win bonus'}
                            </div>
                        </div>
                    )}
                    {battle.status === 'forfeit' && (
                        <div className="text-left sm:text-right text-xs min-w-0 max-w-full">
                            <div className="text-red-300 truncate max-w-[180px] sm:max-w-none">
                                {getParticipantName(
                                    battle.forfeitedByMemberId,
                                    battle.memberAId,
                                    battle.memberBId,
                                    battle.memberA?.displayName ?? 'Member A',
                                    battle.memberB?.displayName ?? 'Member B'
                                )}{' '}
                                forfeited
                            </div>
                            <div className="text-emerald-400 truncate max-w-[180px] sm:max-w-none">
                                {getParticipantName(
                                    battle.winnerMemberId,
                                    battle.memberAId,
                                    battle.memberBId,
                                    battle.memberA?.displayName ?? 'Member A',
                                    battle.memberB?.displayName ?? 'Member B'
                                )}{' '}
                                won
                            </div>
                        </div>
                    )}
                    <div className="flex items-center gap-1.5 shrink-0 ml-auto sm:ml-0">
                        <Badge variant="outline" className={`${display.badgeClass} whitespace-nowrap`}>
                            {display.label}
                        </Badge>
                        <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-zinc-300 transition-colors shrink-0" />
                    </div>
                </div>
            </button>
        );
    };

    const modalIsParticipant = Boolean(
        selectedBattle &&
            currentUser?.memberId !== null &&
            currentUser?.memberId !== undefined &&
            (currentUser.memberId === selectedBattle.memberAId ||
                currentUser.memberId === selectedBattle.memberBId)
    );
    const modalParticipantSide: 'challenger' | 'host' | null =
        selectedBattle && currentUser?.memberId != null
            ? currentUser.memberId === selectedBattle.memberAId
                ? 'challenger'
                : currentUser.memberId === selectedBattle.memberBId
                ? 'host'
                : null
            : null;
    const modalIsPicker = Boolean(
        selectedBattle && (currentUser?.memberId === selectedBattle.topicPickerId || isAdmin)
    );
    const modalIsJudge = Boolean(
        selectedBattle &&
            !modalIsParticipant &&
            (selectedBattle.isAssignedJudge ||
                selectedBattle.judges.some((j) => j.judgeMemberId === currentUser?.memberId))
    );
    const canScoreBattle =
        modalIsJudge ||
        Boolean(activeSeason?.isClosedTest && activeSeason?.flowVersion === 2 && isAdmin);
    const myBattleScore =
        selectedBattle?.scores.find((s) => s.judgeMemberId === currentUser?.memberId) ?? null;

    useEffect(() => {
        setSessionLinkDraft(selectedBattle?.sessionUrl ?? '');
        const activeSide = modalParticipantSide ?? submissionAdminSide;
        setSubmissionUrlDraft(
            activeSide === 'host'
                ? selectedBattle?.hostSubmissionUrl ?? ''
                : selectedBattle?.challengerSubmissionUrl ?? ''
        );
        setSubmissionNoteDraft(
            activeSide === 'host'
                ? selectedBattle?.hostSubmissionNote ?? ''
                : selectedBattle?.challengerSubmissionNote ?? ''
        );
        setPeerVoteMemberA(5);
        setPeerVoteMemberB(5);
        setPeerVoteNote('');
        setPeerVoteProxyMemberId('');
        setConfirmPeerVoteOpen(false);
    }, [
        selectedBattle?.id,
        selectedBattle?.sessionUrl,
        selectedBattle?.challengerSubmissionUrl,
        selectedBattle?.challengerSubmissionNote,
        selectedBattle?.hostSubmissionUrl,
        selectedBattle?.hostSubmissionNote,
        modalParticipantSide,
        submissionAdminSide,
    ]);

    const handleSaveSessionLink = async () => {
        if (!selectedBattle) return;
        const url = sessionLinkDraft.trim();
        if (!url) {
            toast.error('Please enter a valid live battle or recording link.');
            return;
        }
        setBusy(true);
        try {
            const res = await omsApi.postBattleSessionLink(selectedBattle.id, url);
            toast.success(
                res.judgeNotified
                    ? 'Link saved & anonymous judge notified! Remember to drop it in the OMS group too.'
                    : 'Link saved! Remember to drop it in the OMS group too.'
            );
            await loadSeason(activeSeason?.id, true);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to save battle link');
        } finally {
            setBusy(false);
        }
    };

    const handleChangeBattleFormat = async (nextFormat: OmsBattleFormat) => {
        if (!selectedBattle || selectedBattle.battleFormat === nextFormat) return;
        setBusy(true);
        try {
            await omsApi.updateBattleFormat(selectedBattle.id, nextFormat);
            toast.success(
                nextFormat === 'submission'
                    ? 'Battle switched to Submission mode'
                    : 'Battle switched to Live Session mode'
            );
            await loadSeason(activeSeason?.id, true);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to update battle format');
        } finally {
            setBusy(false);
        }
    };

    const handleSubmitBattleEntry = async () => {
        if (!selectedBattle) return;
        const url = submissionUrlDraft.trim();
        if (!url) {
            toast.error('Please enter a valid http(s) submission URL.');
            return;
        }
        setBusy(true);
        try {
            const res = await omsApi.submitBattleEntry(selectedBattle.id, {
                submissionUrl: url,
                note: submissionNoteDraft.trim() || undefined,
                ...(!modalParticipantSide && isAdmin ? { side: submissionAdminSide } : {}),
            });
            toast.success(
                res.judgeNotified
                    ? res.bothSubmitted
                        ? 'Submission saved! Both entries are in and your anonymous judge has been notified.'
                        : 'Submission saved and your anonymous judge has been notified privately.'
                    : 'Submission saved!'
            );
            await loadSeason(activeSeason?.id, true);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to save battle submission');
        } finally {
            setBusy(false);
        }
    };

    const handleCastPeerBattleVote = async () => {
        if (!selectedBattle) return;
        if (peerVoteMemberA + peerVoteMemberB > 10) {
            toast.error('Total peer vote split cannot exceed 10 XP.');
            return;
        }
        setBusy(true);
        try {
            const proxyId =
                activeSeason?.isClosedTest && isAdmin && peerVoteProxyMemberId
                    ? parseInt(peerVoteProxyMemberId, 10)
                    : undefined;
            await omsApi.voteBattlePeer(selectedBattle.id, {
                memberAPoints: peerVoteMemberA,
                memberBPoints: peerVoteMemberB,
                note: peerVoteNote.trim() || undefined,
                ...(proxyId && !Number.isNaN(proxyId) ? { voterMemberId: proxyId } : {}),
            });
            setConfirmPeerVoteOpen(false);
            toast.success(
                `Anonymous peer vote cast (${peerVoteMemberA} XP / ${peerVoteMemberB} XP).`
            );
            await loadSeason(activeSeason?.id, true);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to submit peer vote');
        } finally {
            setBusy(false);
        }
    };

    const handleFinalizePeerBattleVotes = async () => {
        if (!selectedBattle) return;
        setBusy(true);
        try {
            const res = await omsApi.finalizeBattleVotes(selectedBattle.id);
            toast.success(
                `Peer votes finalized (${res.votesCount} voter${res.votesCount === 1 ? '' : 's'} · +${res.memberATotalPoints} / +${res.memberBTotalPoints} XP credited).`
            );
            await loadSeason(activeSeason?.id, true);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to finalize peer votes');
        } finally {
            setBusy(false);
        }
    };

    const forfeitTargetName = selectedBattle
        ? getParticipantName(
              forfeitConfirmMemberId,
              selectedBattle.memberAId,
              selectedBattle.memberBId,
              selectedBattle.memberA?.displayName ?? 'Member A',
              selectedBattle.memberB?.displayName ?? 'Member B'
          )
        : '';

    const forfeitWinnerName = selectedBattle
        ? getParticipantName(
              forfeitConfirmMemberId === selectedBattle.memberAId
                  ? selectedBattle.memberBId
                  : selectedBattle.memberAId,
              selectedBattle.memberAId,
              selectedBattle.memberBId,
              selectedBattle.memberA?.displayName ?? 'Member A',
              selectedBattle.memberB?.displayName ?? 'Member B'
          )
        : '';

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100 overflow-x-hidden">
            <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-8 sm:py-8 lg:px-10 space-y-5 sm:space-y-6 pb-28 md:pb-16">
                <OmsNav
                    xpBalance={currentUser?.xpBalance ?? null}
                    isAdmin={isAdmin}
                    hideNav={accessError === 'forbidden' || accessError === 'unauthenticated'}
                    onOpenGuide={
                        currentUser || myPendingInvites.length > 0
                            ? () => setGuideOpen(true)
                            : undefined
                    }
                />

                {/* Season Header (hidden when unauthenticated so zero season info is exposed) */}
                {accessError !== 'unauthenticated' && Boolean(currentUser) && (
                    <header className="flex flex-col gap-4 border-b border-primary/25 pb-6 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                                <h1 className="font-serif text-2xl font-bold tracking-tight text-white sm:text-4xl">
                                    {activeSeason ? activeSeason.name : 'Season Hub'}
                                </h1>
                                {activeSeason && (
                                    <Badge
                                        variant="outline"
                                        className={
                                            activeSeason.status === 'completed'
                                                ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                                                : activeSeason.lockedAt
                                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                                : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                                        }
                                    >
                                        {activeSeason.status === 'completed'
                                            ? 'Completed'
                                            : activeSeason.lockedAt
                                            ? 'Locked & Drawn'
                                            : activeSeason.status}
                                    </Badge>
                                )}
                                {activeSeason?.isClosedTest && (
                                    <Badge
                                        variant="outline"
                                        className="border-amber-500/50 bg-amber-500/15 text-amber-300"
                                    >
                                        Closed Test
                                    </Badge>
                                )}
                            </div>
                            <p className="text-sm text-zinc-400">
                                Organized fixtures, judging assignments, XP standings, and season episodes.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            {activeSeason && canViewFullSeason && (
                                <button
                                    type="button"
                                    onClick={() => setStageModalOpen(true)}
                                    className="group inline-flex h-9 items-center gap-2.5 rounded-lg border border-white/15 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-primary/50 hover:text-white transition-colors"
                                >
                                    <span className="flex items-center gap-1" aria-hidden="true">
                                        {[1, 2, 3, 4].map((step) => (
                                            <span
                                                key={step}
                                                className={`h-1.5 w-3 rounded-full transition-colors ${
                                                    seasonPhase > step
                                                        ? 'bg-emerald-500'
                                                        : seasonPhase === step
                                                        ? 'bg-primary'
                                                        : 'bg-white/15'
                                                }`}
                                            />
                                        ))}
                                    </span>
                                    <span className="whitespace-nowrap">
                                        {seasonPhase === 1
                                            ? 'Roster'
                                            : seasonPhase === 2
                                            ? activeSeason.flowVersion === 2
                                                ? 'Niche Draw'
                                                : 'Random Draw'
                                            : seasonPhase === 3
                                            ? activeSeason.flowVersion === 2
                                                ? 'Battles & Stages'
                                                : 'Battles & Judging'
                                            : 'Finale & Awards'}
                                    </span>
                                    <OmsIcon name="unfold_more" className="text-[15px] text-zinc-500 group-hover:text-primary transition-colors" />
                                </button>
                            )}
                            {data && data.seasons.length > 0 && (
                                <Select
                                    value={String(activeSeason?.id ?? (data.seasons[0]?.id ?? ''))}
                                    onValueChange={(value) => {
                                        const id = parseInt(value, 10);
                                        if (!isNaN(id)) setSelectedSeasonId(id);
                                    }}
                                >
                                    <SelectTrigger className="w-full sm:w-auto h-9 border-primary/25 bg-black text-zinc-200 hover:bg-black/70 hover:border-primary/40" aria-label="Select season">
                                        <SelectValue placeholder="Select a season" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-black border-primary/25">
                                        {data.seasons.map((s) => (
                                            <SelectItem key={s.id} value={String(s.id)}>
                                                {s.name} ({s.status}){s.isClosedTest ? ' [Closed Test]' : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        </div>
                    </header>
                )}

                {accessError !== 'unauthenticated' && Boolean(currentUser) && activeSeason?.isClosedTest && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                        <strong className="font-semibold text-amber-300">Closed Testing Mode:</strong>{' '}
                        This season is hidden from the public leaderboard and non-tester members. Outbound emails are suppressed while testing.
                    </div>
                )}

                {/* KPI Strip (Workspace/Fixtures/Tree only) */}
                {activeSeason && canViewFullSeason && activeTab !== 'standings' && (
                    <section>
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Roster</span>
                                    <OmsIcon name="group" className="text-[16px] text-emerald-400" />
                                </div>
                                <div className="text-lg sm:text-2xl font-bold tabular-nums text-white">
                                    {data?.members.length ?? 0}
                                    {activeSeason.flowVersion !== 2 && (
                                        <span className="text-sm font-normal text-zinc-500"> / 11</span>
                                    )}
                                </div>
                                <p className="text-[11px] text-zinc-500">
                                    {activeSeason.lockedAt ? 'Locked for season' : 'Open until lock'}
                                </p>
                            </div>

                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1.5 min-w-0">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span className="truncate">Battles Progress</span>
                                    <OmsIcon name="swords" className="text-[16px] text-emerald-400 shrink-0" />
                                </div>
                                <div className="text-lg sm:text-2xl font-bold tabular-nums text-white">
                                    {seasonStats.completedBattles}
                                    <span className="text-sm font-normal text-zinc-500">
                                        {' '}
                                        / {seasonStats.totalBattles}
                                    </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                                        style={{
                                            width: `${
                                                seasonStats.totalBattles > 0
                                                    ? Math.round(
                                                          (seasonStats.completedBattles /
                                                              seasonStats.totalBattles) *
                                                              100
                                                      )
                                                    : 0
                                            }%`,
                                        }}
                                    />
                                </div>
                                <p className="text-[11px] text-zinc-500 truncate">
                                    {seasonStats.totalBattles - seasonStats.completedBattles} remaining
                                </p>
                            </div>

                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1 min-w-0 overflow-hidden">
                                <div className="flex items-center justify-between gap-1 text-xs text-zinc-500">
                                    <span className="truncate">Your XP &amp; Rank</span>
                                    <OmsIcon name="military_tech" className="text-[16px] text-emerald-400 shrink-0" />
                                </div>
                                <div className="text-lg sm:text-2xl font-bold tabular-nums text-white truncate">
                                    {currentUser ? `${currentUser.xpBalance.toLocaleString()} XP` : 'Guest'}
                                </div>
                                <p className="text-[11px] text-zinc-500 truncate">
                                    {seasonStats.myRank
                                        ? `Rank #${seasonStats.myRank} in season · carry-over`
                                        : 'Balance includes carry-over XP'}
                                </p>
                            </div>

                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1 min-w-0 overflow-hidden">
                                <div className="flex items-center justify-between gap-1 text-xs text-zinc-500">
                                    <span className="truncate">Category Diversity</span>
                                    <OmsIcon name="category" className="text-[16px] text-emerald-400 shrink-0" />
                                </div>
                                <div className="text-lg sm:text-2xl font-bold tabular-nums text-white">
                                    {seasonStats.myCategoriesCount}
                                    <span className="text-sm font-normal text-zinc-500"> / 3</span>
                                </div>
                                <p className="text-[11px] text-zinc-500 truncate">Minimum 3 headings per season</p>
                            </div>
                        </div>
                    </section>
                )}

                {loading && !data ? (
                    <EvergreenersLoader />
                ) : accessError === 'unauthenticated' ? (
                    <div className="mt-10 mx-auto max-w-md rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10">
                            <Lock className="h-6 w-6 text-primary" />
                        </div>
                        <div className="space-y-2">
                            <h1 className="text-2xl font-bold text-white">Sign in required</h1>
                            <p className="text-sm text-zinc-400">
                                Sign in with your Evergreeners account to continue.
                            </p>
                        </div>
                        <Link
                            to={`/login?redirect=${encodeURIComponent('/oms/season')}`}
                            className="inline-block"
                        >
                            <Button className="font-semibold">Sign In</Button>
                        </Link>
                    </div>
                ) : accessError === 'forbidden' ? (
                    <div className="space-y-6">
                        <div className="rounded-2xl border border-amber-500/30 bg-black p-6 sm:p-8 space-y-4">
                            <div className="flex items-center gap-3">
                                <Shield className="h-7 w-7 text-amber-400 shrink-0" />
                                <div>
                                    <h2 className="text-xl font-bold text-white">Invite-Only Circle</h2>
                                    <p className="text-sm text-zinc-400">
                                        You can track the live OMS Leaderboard below. Challenges, fixtures, and workspaces stay private to active season members.
                                    </p>
                                </div>
                            </div>
                            {myPendingInvites.length > 0 && (
                                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 p-4">
                                    <p className="text-sm font-medium text-white">
                                        You have a pending OMS invitation
                                        {myPendingInvites[0].seasonName
                                            ? ` for ${myPendingInvites[0].seasonName}`
                                            : ''}
                                        .
                                    </p>
                                    <Button
                                        disabled={busy}
                                        onClick={() => handleAcceptPendingInvite(myPendingInvites[0].id)}
                                        className="font-semibold"
                                    >
                                        Accept OMS Invite &amp; Link Account
                                    </Button>
                                </div>
                            )}
                        </div>

                        {publicLeaderboard?.started && publicLeaderboard.leaderboard.length > 0 && (
                            <OmsStandingsView
                                leaderboard={publicLeaderboard.leaderboard.map((row, idx) => ({
                                    rank: row.rank,
                                    tied: row.tied,
                                    memberId: idx + 1,
                                    userId: row.username ?? row.name,
                                    name: row.name,
                                    username: row.username,
                                    image: row.image,
                                    totalXp: row.points,
                                    seasonXp: row.seasonXp,
                                    wins: row.wins,
                                    battlesCompleted: row.battlesCompleted,
                                    judgedCount: 0,
                                    categoriesCovered: [],
                                }))}
                                flowVersion={2}
                                prizesFinalized={publicLeaderboard.prizesFinalized}
                                readOnly
                                onSelectBreakdown={() => {}}
                            />
                        )}
                    </div>
                ) : !canViewFullSeason ? (
                    <div className="space-y-5">
                        <OmsStandingsView
                            leaderboard={data?.leaderboard ?? []}
                            flowVersion={activeSeason?.flowVersion ?? 2}
                            currentUserId={currentUser?.id}
                            prizesFinalized={data?.prizesFinalized}
                            readOnly
                            onSelectBreakdown={() => {}}
                        />
                    </div>
                ) : (
                    <Tabs
                        value={activeTab}
                        onValueChange={setActiveTab}
                        className={
                            activeTab !== 'standings'
                                ? 'flex flex-col lg:flex-row lg:items-start gap-5 lg:gap-6'
                                : 'space-y-6'
                        }
                    >
                        {activeTab !== 'standings' && (
                            <aside className="w-full lg:w-60 xl:w-64 shrink-0 lg:sticky lg:top-6">
                                {/* Mobile horizontal pill strip */}
                                <TabsList className="lg:hidden bg-black border border-white/15 p-1 h-auto flex w-full overflow-x-auto justify-start gap-1 rounded-full">
                                    <TabsTrigger
                                        value="workspace"
                                        className="shrink-0 whitespace-nowrap text-xs px-3 py-1.5 gap-1.5 data-[state=active]:border-[1.5px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none rounded-full"
                                    >
                                        <OmsIcon name="space_dashboard" className="text-[15px]" />
                                        My Workspace
                                        {actionQueue.length > 0 && (
                                            <span className="ml-0.5 rounded-full border border-primary/50 px-1.5 py-0.2 text-[10px] font-bold text-primary">
                                                {actionQueue.length}
                                            </span>
                                        )}
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="fixtures"
                                        className="shrink-0 whitespace-nowrap text-xs px-3 py-1.5 gap-1.5 data-[state=active]:border-[1.5px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none rounded-full"
                                    >
                                        <OmsIcon name="swords" className="text-[15px]" />
                                        All Fixtures ({data?.battles.length ?? 0})
                                    </TabsTrigger>
                                    {activeSeason?.flowVersion === 2 && (
                                        <>
                                            <TabsTrigger
                                                value="sessions"
                                                className="shrink-0 whitespace-nowrap text-xs px-3 py-1.5 gap-1.5 data-[state=active]:border-[1.5px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none rounded-full"
                                            >
                                                <OmsIcon name="school" className="text-[15px]" />
                                                Open Sessions
                                            </TabsTrigger>
                                            <TabsTrigger
                                                value="dialogues"
                                                className="shrink-0 whitespace-nowrap text-xs px-3 py-1.5 gap-1.5 data-[state=active]:border-[1.5px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none rounded-full"
                                            >
                                                <OmsIcon name="forum" className="text-[15px]" />
                                                Open Dialogues
                                            </TabsTrigger>
                                        </>
                                    )}
                                    <TabsTrigger
                                        value="tree"
                                        className="shrink-0 whitespace-nowrap text-xs px-3 py-1.5 gap-1.5 data-[state=active]:border-[1.5px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none rounded-full"
                                    >
                                        <OmsIcon name="account_tree" className="text-[15px]" />
                                        Season Tree
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="quests"
                                        className="shrink-0 whitespace-nowrap text-xs px-3 py-1.5 gap-1.5 data-[state=active]:border-[1.5px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none rounded-full"
                                    >
                                        <OmsIcon name="flag" className="text-[15px]" />
                                        Side Quests
                                        <Lock className="h-3 w-3 text-amber-400" />
                                    </TabsTrigger>
                                </TabsList>

                                {/* Desktop vertical sidebar */}
                                <nav
                                    aria-label="Season Sections"
                                    className="hidden lg:flex flex-col gap-1 rounded-2xl border border-white/10 bg-zinc-950/70 p-2"
                                >
                                    <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                                        Season Views
                                    </div>
                                    {(
                                        [
                                            {
                                                id: 'workspace',
                                                label: 'My Workspace',
                                                icon: 'space_dashboard',
                                                badge: actionQueue.length > 0 ? actionQueue.length : null,
                                                badgeAccent: true,
                                            },
                                            {
                                                id: 'fixtures',
                                                label: 'All Fixtures',
                                                icon: 'swords',
                                                badge: data?.battles.length ?? 0,
                                                badgeAccent: false,
                                            },
                                            ...(activeSeason?.flowVersion === 2
                                                ? [
                                                      {
                                                          id: 'sessions',
                                                          label: 'Open Sessions',
                                                          icon: 'school',
                                                          badge: (data?.openSessions ?? []).length || null,
                                                          badgeAccent: false,
                                                      },
                                                      {
                                                          id: 'dialogues',
                                                          label: 'Open Dialogues',
                                                          icon: 'forum',
                                                          badge: (data?.openDialogues ?? []).length || null,
                                                          badgeAccent: false,
                                                      },
                                                  ]
                                                : []),
                                            {
                                                id: 'tree',
                                                label: 'Season Tree',
                                                icon: 'account_tree',
                                                badge: null,
                                                badgeAccent: false,
                                            },
                                            {
                                                id: 'quests',
                                                label: 'Side Quests',
                                                icon: 'flag',
                                                badge: 'Locked',
                                                badgeAccent: false,
                                            },
                                        ] as const
                                    ).map((item) => {
                                        const active = activeTab === item.id;
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => setActiveTab(item.id)}
                                                className={`w-full flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold text-left transition-all ${
                                                    active
                                                        ? 'border-primary/40 bg-primary/10 text-white shadow-sm'
                                                        : 'border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-white'
                                                }`}
                                            >
                                                <span className="inline-flex items-center gap-2.5 min-w-0">
                                                    <OmsIcon
                                                        name={item.icon}
                                                        filled={active}
                                                        className={`text-[18px] ${
                                                            active ? 'text-primary' : 'text-zinc-500'
                                                        }`}
                                                    />
                                                    <span className="truncate">{item.label}</span>
                                                </span>
                                                {item.badge !== null && (
                                                    <span
                                                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums shrink-0 ${
                                                            item.badgeAccent
                                                                ? 'border border-primary/40 bg-primary/15 text-primary'
                                                                : 'bg-white/5 text-zinc-400'
                                                        }`}
                                                    >
                                                        {item.badge}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </nav>
                            </aside>
                        )}

                        <div className="min-w-0 flex-1">
                        <TabsContent value="workspace" className="mt-0 space-y-6">
                            {activeSeason &&
                                activeSeason.flowVersion === 2 &&
                                currentUser &&
                                (data?.myNiches?.length ?? 0) === 0 && (
                                <OmsNichePickerCard
                                    seasonId={activeSeason.id}
                                    seasonName={activeSeason.name}
                                    locked={Boolean(
                                        activeSeason.lockedAt || activeSeason.status !== 'draft'
                                    )}
                                    initialChoices={data?.myNiches ?? []}
                                    focusCatalogue={data?.focusCatalogue}
                                    onSaved={(choices) => {
                                        setData((prev) => {
                                            if (!prev) return prev;
                                            const userId = prev.currentUser?.id;
                                            return {
                                                ...prev,
                                                myNiches: choices,
                                                ...(userId && prev.memberNichesByUserId
                                                    ? {
                                                          memberNichesByUserId: {
                                                              ...prev.memberNichesByUserId,
                                                              [userId]: choices,
                                                          },
                                                      }
                                                    : {}),
                                            };
                                        });
                                        const updater = (prev: OmsSeasonPayload | undefined) =>
                                            prev ? { ...prev, myNiches: choices } : prev;
                                        queryClient.setQueryData<OmsSeasonPayload>(
                                            omsKeys.season(activeSeason.id),
                                            updater
                                        );
                                        queryClient.setQueryData<OmsSeasonPayload>(
                                            omsKeys.season(undefined),
                                            (prev) =>
                                                prev && prev.activeSeason?.id === activeSeason.id
                                                    ? updater(prev)
                                                    : prev
                                        );
                                        void queryClient.invalidateQueries({
                                            queryKey: omsKeys.me(),
                                        });
                                    }}
                                />
                            )}
                            {!currentUser ? (
                                <div className="rounded-xl border border-primary/25 bg-black p-8 text-center space-y-3">
                                    <p className="text-sm text-zinc-300">
                                        Sign in to see your action queue, assigned battles, and judging duties.
                                    </p>
                                    <Link to="/login">
                                        <Button className="bg-emerald-500 text-black hover:bg-emerald-400">
                                            Sign In
                                        </Button>
                                    </Link>
                                </div>
                            ) : (
                                <>
                                    {actionQueue.length > 0 && (
                                        <section className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-3">
                                            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                                                <OmsIcon name="schedule" className="text-[17px]" />
                                                <span>Needs Your Action ({actionQueue.length})</span>
                                            </div>
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                {actionQueue.map(({ battle, actionLabel }) => (
                                                    <button
                                                        key={battle.id}
                                                        type="button"
                                                        onClick={() => openBattleModal(battle)}
                                                        className="w-full min-w-0 overflow-hidden flex items-center justify-between gap-2 rounded-lg border border-emerald-500/20 bg-black px-3.5 sm:px-4 py-3 text-left hover:border-emerald-500/50 transition-colors"
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <div className="text-sm font-medium text-white truncate">
                                                                <span className="font-mono text-xs text-zinc-500 mr-1.5">
                                                                    #{battle.battleNumber ?? battle.id}
                                                                </span>
                                                                {battle.memberA?.displayName} vs {battle.memberB?.displayName}
                                                            </div>
                                                            <div className="text-xs text-zinc-400 truncate">
                                                                {battle.topic || 'Topic not set yet'}
                                                            </div>
                                                        </div>
                                                        <Badge className="bg-emerald-500 text-black hover:bg-emerald-400 shrink-0">
                                                            {actionLabel}
                                                        </Badge>
                                                    </button>
                                                ))}
                                            </div>
                                        </section>
                                    )}

                                    <div className="grid gap-6 lg:grid-cols-2">
                                        <section className="space-y-3">
                                            <h2 className="text-base font-semibold text-white flex items-center gap-2">
                                                <OmsIcon name="swords" className="text-[17px] text-emerald-400" />
                                                Your Battles ({myBattles.length})
                                            </h2>
                                            {myBattles.length === 0 ? (
                                                <div className="rounded-xl border border-primary/25 bg-black p-6 text-sm text-zinc-500">
                                                    No battles assigned to you in this season yet.
                                                </div>
                                            ) : (
                                                <div className="space-y-2.5">{myBattles.map(renderFixtureRow)}</div>
                                            )}
                                        </section>

                                        <section className="space-y-3">
                                            <h2 className="text-base font-semibold text-white flex items-center gap-2">
                                                <OmsIcon name="gavel" className="text-[17px] text-emerald-400" />
                                                Judging Duties ({myJudging.length})
                                            </h2>
                                            {myJudging.length === 0 ? (
                                                <div className="rounded-xl border border-primary/25 bg-black p-6 text-sm text-zinc-500">
                                                    No judging assignments in this season yet.
                                                </div>
                                            ) : (
                                                <div className="space-y-2.5">{myJudging.map(renderFixtureRow)}</div>
                                            )}
                                        </section>
                                    </div>

                                    <Suspense fallback={<LazyTabFallback />}>
                                        <OmsXpHistory
                                            data={xpData}
                                            loading={xpLoading}
                                            error={xpError}
                                            onRetry={loadXp}
                                            battles={data?.battles ?? []}
                                            episodes={data?.episodes ?? []}
                                            onOpenBattle={openBattleModal}
                                        />
                                    </Suspense>
                                </>
                            )}
                        </TabsContent>

                        <TabsContent value="fixtures" className="mt-0 space-y-4">
                            <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
                                <div className="relative flex-1 sm:max-w-sm">
                                    <OmsIcon name="search" className="text-[17px] text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <Input
                                        placeholder="Filter by member, topic, or category..."
                                        value={fixtureSearch}
                                        onChange={(e) => setFixtureSearch(e.target.value)}
                                        className="pl-9 bg-black border-primary/25 h-9 text-sm"
                                    />
                                </div>
                                <div className="flex items-center gap-2 justify-between sm:justify-end">
                                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                                        <SelectTrigger
                                            aria-label="Filter fixtures by status"
                                            className="h-9 flex-1 sm:w-[175px] border-white/15 bg-black text-xs text-zinc-200"
                                        >
                                            <div className="flex items-center gap-1.5 truncate">
                                                <OmsIcon name="filter_list" className="text-[15px] text-primary shrink-0" />
                                                <SelectValue placeholder="All Statuses" />
                                            </div>
                                        </SelectTrigger>
                                        <SelectContent className="bg-zinc-950 border-primary/25">
                                            <SelectItem value="all">All Statuses</SelectItem>
                                            <SelectItem value="pending_topic">Awaiting Topic</SelectItem>
                                            <SelectItem value="topic_submitted">Needs Approval</SelectItem>
                                            <SelectItem value="topic_approved">Ready to Battle</SelectItem>
                                            <SelectItem value="completed">Completed</SelectItem>
                                            <SelectItem value="forfeit">Forfeit</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <div className="flex items-center rounded-lg border border-white/15 bg-black p-0.5 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => setFixturesView('board')}
                                            className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                                                fixturesView === 'board'
                                                    ? 'border-primary text-white bg-transparent'
                                                    : 'border-transparent text-zinc-400 hover:text-white'
                                            }`}
                                        >
                                            Board
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFixturesView('list')}
                                            className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                                                fixturesView === 'list'
                                                    ? 'border-primary text-white bg-transparent'
                                                    : 'border-transparent text-zinc-400 hover:text-white'
                                            }`}
                                        >
                                            List
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {filteredBattles.length === 0 ? (
                                <div className="rounded-xl border border-primary/25 bg-black p-10 text-center text-sm text-zinc-500">
                                    No fixtures match your filter.
                                </div>
                            ) : fixturesView === 'board' ? (
                                <OmsFixturesBoard
                                    battles={filteredBattles}
                                    currentMemberId={currentUser?.memberId ?? null}
                                    onOpenBattle={openBattleModal}
                                />
                            ) : (
                                <div className="space-y-2.5">{filteredBattles.map(renderFixtureRow)}</div>
                            )}
                        </TabsContent>

                        <TabsContent value="tree" className="mt-0 space-y-6">
                            {data && (
                                <Suspense fallback={<LazyTabFallback />}>
                                    <OmsSeasonTree
                                        data={data}
                                        onSelectBattle={(id) => setSelectedBattleId(id)}
                                    />
                                </Suspense>
                            )}
                        </TabsContent>

                        {activeSeason?.flowVersion === 2 && (
                            <>
                                <TabsContent value="sessions" className="mt-0 space-y-6">
                                    <Suspense fallback={<LazyTabFallback />}>
                                        <OmsOpenSessionsPanel
                                            seasonId={activeSeason.id}
                                            sessions={data?.openSessions ?? []}
                                            members={data?.members ?? []}
                                            currentMemberId={currentUser?.memberId ?? null}
                                            isAdmin={isAdmin}
                                            isClosedTest={Boolean(activeSeason.isClosedTest)}
                                            onRefresh={() => void loadSeason(activeSeason.id, true)}
                                        />
                                    </Suspense>
                                </TabsContent>
                                <TabsContent value="dialogues" className="mt-0 space-y-6">
                                    <Suspense fallback={<LazyTabFallback />}>
                                        <OmsOpenDialoguesPanel
                                            seasonId={activeSeason.id}
                                            dialogues={data?.openDialogues ?? []}
                                            currentMemberId={currentUser?.memberId ?? null}
                                            isAdmin={isAdmin}
                                            onRefresh={() => void loadSeason(activeSeason.id, true)}
                                        />
                                    </Suspense>
                                </TabsContent>
                            </>
                        )}

                        <TabsContent value="quests" className="mt-0 space-y-6">
                            <OmsSideQuestsPanel />
                        </TabsContent>

                        <TabsContent value="standings" className="mt-0 space-y-6">
                            {isSeasonCompleted && data?.awards && (
                                <section className="rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-zinc-950 to-emerald-500/5 p-5 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <OmsIcon name="workspace_premium" className="text-[20px] text-amber-400" />
                                            <div>
                                                <h2 className="font-semibold text-white">
                                                    {activeSeason?.name} Awards Summary
                                                </h2>
                                                <p className="text-xs text-zinc-400">
                                                    Finalized season honors based on XP standings, judging, and finale episodes.
                                                </p>
                                            </div>
                                        </div>
                                        {activeSeason?.endsAt && (
                                            <Badge
                                                variant="outline"
                                                className="border-amber-500/40 bg-amber-500/10 text-amber-300"
                                            >
                                                Completed {new Date(activeSeason.endsAt).toLocaleDateString()}
                                            </Badge>
                                        )}
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 space-y-1">
                                            <div className="flex items-center justify-between text-xs font-medium text-amber-300">
                                                <span>Champion</span>
                                                <OmsIcon name="emoji_events" className="text-[17px]" />
                                            </div>
                                            <div className="text-lg font-bold text-white truncate">
                                                {data.awards.champion?.name ?? 'TBD'}
                                            </div>
                                            {data.awards.champion && (
                                                <div className="text-xs text-amber-200/80 tabular-nums">
                                                    {data.awards.champion.totalXp.toLocaleString()} XP ·{' '}
                                                    {data.awards.champion.wins} wins
                                                </div>
                                            )}
                                        </div>

                                        <div className="rounded-lg border border-primary/30 bg-black p-4 space-y-1">
                                            <div className="flex items-center justify-between text-xs font-medium text-zinc-300">
                                                <span>Runner-up</span>
                                                <OmsIcon name="military_tech" className="text-[17px] text-zinc-300" />
                                            </div>
                                            <div className="text-lg font-bold text-white truncate">
                                                {data.awards.runnerUp?.name ?? 'TBD'}
                                            </div>
                                            {data.awards.runnerUp && (
                                                <div className="text-xs text-zinc-400 tabular-nums">
                                                    {data.awards.runnerUp.totalXp.toLocaleString()} XP ·{' '}
                                                    {data.awards.runnerUp.wins} wins
                                                </div>
                                            )}
                                        </div>

                                        <div className="rounded-lg border border-orange-500/30 bg-orange-500/5 p-4 space-y-1">
                                            <div className="flex items-center justify-between text-xs font-medium text-orange-300">
                                                <span>Third Place</span>
                                                <OmsIcon name="military_tech" className="text-[17px] text-orange-300" />
                                            </div>
                                            <div className="text-lg font-bold text-white truncate">
                                                {data.awards.thirdPlace?.name ?? 'TBD'}
                                            </div>
                                            {data.awards.thirdPlace && (
                                                <div className="text-xs text-zinc-400 tabular-nums">
                                                    {data.awards.thirdPlace.totalXp.toLocaleString()} XP ·{' '}
                                                    {data.awards.thirdPlace.wins} wins
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-1">
                                            <div className="flex items-center justify-between text-xs font-medium text-emerald-300">
                                                <span>Best Judge</span>
                                                <OmsIcon name="gavel" className="text-[17px]" />
                                            </div>
                                            <div className="text-base font-semibold text-white truncate">
                                                {activeSeason?.flowVersion === 2
                                                    ? 'Anonymous (v2)'
                                                    : data.awards.bestJudge?.name ?? 'No judge scores recorded'}
                                            </div>
                                            {activeSeason?.flowVersion === 2 ? (
                                                <div className="text-xs text-zinc-400">
                                                    Judge identities stay strictly confidential on v2 seasons.
                                                </div>
                                            ) : (
                                                data.awards.bestJudge && (
                                                    <div className="text-xs text-zinc-400 tabular-nums">
                                                        {data.awards.bestJudge.judgedCount} battles judged
                                                    </div>
                                                )
                                            )}
                                        </div>

                                        <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-4 space-y-1">
                                            <div className="flex items-center justify-between text-xs font-medium text-sky-300">
                                                <span>Best Episode</span>
                                                <Mic className="h-4 w-4" />
                                            </div>
                                            {data.awards.bestEpisode ? (
                                                <>
                                                    <div className="text-base font-semibold text-white truncate">
                                                        {data.awards.bestEpisode.title}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                                                        <span>
                                                            {memberNameById.get(
                                                                data.awards.bestEpisode.memberAId
                                                            ) ?? 'Member A'}{' '}
                                                            &amp;{' '}
                                                            {memberNameById.get(
                                                                data.awards.bestEpisode.memberBId
                                                            ) ?? 'Member B'}
                                                        </span>
                                                        <span>· {data.awards.bestEpisode.format}</span>
                                                        {data.awards.bestEpisode.recordingUrl && (
                                                            <a
                                                                href={data.awards.bestEpisode.recordingUrl}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="text-sky-400 hover:underline"
                                                            >
                                                                Watch/Listen →
                                                            </a>
                                                        )}
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="text-sm text-zinc-500">
                                                    No finale episodes recorded this season.
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </section>
                            )}

                            <OmsStandingsView
                                leaderboard={data?.leaderboard ?? []}
                                flowVersion={activeSeason?.flowVersion ?? 2}
                                currentUserId={currentUser?.id}
                                prizesFinalized={data?.prizesFinalized}
                                onSelectBreakdown={setBreakdownRow}
                            />

                            <div className="grid gap-6 lg:grid-cols-2">
                                <section className="rounded-xl border border-primary/25 bg-black p-5 space-y-3">
                                    <div className="flex items-center gap-2 font-semibold text-white">
                                        <Mic className="h-4 w-4 text-emerald-400" />
                                        <span>Finale Debates & Podcasts</span>
                                    </div>
                                    {(data?.episodes ?? []).length === 0 ? (
                                        <p className="text-sm text-zinc-500">No finale episodes recorded yet.</p>
                                    ) : (
                                        <div className="space-y-2.5">
                                            {data?.episodes.map((ep) => (
                                                <div
                                                    key={ep.id}
                                                    className="rounded-lg border border-primary/25 bg-black p-3.5 space-y-1"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-medium text-white text-sm">{ep.title}</span>
                                                        <Badge variant="outline" className="border-primary/30 text-zinc-300">
                                                            {ep.format}
                                                        </Badge>
                                                    </div>
                                                    {safeHttpUrl(ep.recordingUrl) && (
                                                        <a
                                                            href={safeHttpUrl(ep.recordingUrl)!}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-block text-xs text-emerald-400 hover:underline"
                                                        >
                                                            Open recording →
                                                        </a>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </section>

                                <section className="rounded-xl border border-primary/25 bg-black p-5 space-y-3">
                                    <div className="flex items-center gap-2 font-semibold text-white">
                                        <OmsIcon name="topic" className="text-[18px] text-emerald-400" />
                                        <span>6 Battle Topic Headings</span>
                                    </div>
                                    <p className="text-xs text-zinc-400">
                                        Every member covers at least 3 distinct headings per season.
                                    </p>
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        {(data?.categories ?? []).map((cat) => (
                                            <div
                                                key={cat.id}
                                                className="rounded-lg border border-primary/25 bg-black px-3 py-2 text-xs text-zinc-300"
                                            >
                                                {cat.label}
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            </div>
                        </TabsContent>
                        </div>
                    </Tabs>
                )}
            </div>
            {/* Season Stage Pipeline Modal */}
            <Dialog open={stageModalOpen} onOpenChange={setStageModalOpen}>
                <DialogContent className="w-[calc(100vw-1.25rem)] bg-[#050706] border-white/15 text-zinc-100 max-w-lg overflow-x-hidden p-0">
                    <div className="p-5 sm:p-6 space-y-4 border-b border-white/10">
                        <DialogHeader className="space-y-1.5 text-left">
                            <div className="flex items-center justify-between gap-3 pr-6">
                                <DialogTitle className="font-serif text-2xl font-semibold tracking-tight text-white">
                                    {activeSeason?.name ?? 'Season'}
                                </DialogTitle>
                                <span className="text-xs font-medium text-zinc-400 tabular-nums shrink-0">
                                    Stage {seasonPhase} of 4
                                </span>
                            </div>
                            <DialogDescription className="text-sm text-zinc-400 leading-relaxed">
                                {seasonPhase === 1
                                    ? 'The roster is open. Members are picking niches before the draw locks.'
                                    : seasonPhase === 2
                                    ? 'The roster is locked and the season matchups are being generated.'
                                    : seasonPhase === 3
                                    ? activeSeason?.flowVersion === 2
                                        ? 'Battles, Open Sessions, and Open Dialogues are underway.'
                                        : 'Battles and judge scoring are underway.'
                                    : 'The season is wrapping up with finale episodes and final honours.'}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="grid grid-cols-4 gap-1.5 pt-1" aria-hidden="true">
                            {[1, 2, 3, 4].map((step) => (
                                <div
                                    key={step}
                                    className={`h-1 rounded-full transition-colors ${
                                        seasonPhase > step
                                            ? 'bg-emerald-500'
                                            : seasonPhase === step
                                            ? 'bg-primary'
                                            : 'bg-white/10'
                                    }`}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="divide-y divide-white/10">
                        {(activeSeason?.flowVersion === 2
                            ? [
                                  {
                                      step: 1,
                                      label: 'Roster & Niches',
                                      desc: 'Members join the season and rank their niche priorities.',
                                      statusText: `${data?.members.length ?? 0} enrolled, ${
                                          activeSeason?.lockedAt ? 'locked' : 'open until lock'
                                      }`,
                                  },
                                  {
                                      step: 2,
                                      label: 'Niche-Matched Draw',
                                      desc: 'Challengers, hosts, and anonymous judges are paired by niche.',
                                      statusText: `${seasonStats.totalBattles} battles generated`,
                                  },
                                  {
                                      step: 3,
                                      label: 'Battles, Sessions & Dialogues',
                                      desc: 'Head-to-head clashes, 48h peer voting, solo sessions, and paired dialogues.',
                                      statusText: `${seasonStats.completedBattles}/${seasonStats.totalBattles} battles, ${
                                          (data?.openSessions ?? []).length
                                      } sessions, ${(data?.openDialogues ?? []).length} dialogues`,
                                  },
                                  {
                                      step: 4,
                                      label: 'Finale & Honours',
                                      desc: 'Judge bonuses, final standings, and swag rewards.',
                                      statusText: `${data?.episodes.length ?? 0} finale episodes recorded`,
                                  },
                              ]
                            : [
                                  {
                                      step: 1,
                                      label: 'Roster',
                                      desc: '10–11 members enrolled while the season is in draft.',
                                      statusText: `${data?.members.length ?? 0} of 11 members`,
                                  },
                                  {
                                      step: 2,
                                      label: 'Random Draw',
                                      desc: 'Opponents, judges, and challengers are paired.',
                                      statusText: `${seasonStats.totalBattles} battles generated`,
                                  },
                                  {
                                      step: 3,
                                      label: 'Battles & Judging',
                                      desc: 'Topics approved, clashes completed, and scores submitted.',
                                      statusText: `${seasonStats.completedBattles}/${seasonStats.totalBattles} battles finished`,
                                  },
                                  {
                                      step: 4,
                                      label: 'Finale & Awards',
                                      desc: 'Finale episodes, final standings, and swag prizes.',
                                      statusText: `${data?.episodes.length ?? 0} finale episodes recorded`,
                                  },
                              ]
                        ).map((item) => {
                            const done = seasonPhase > item.step;
                            const active = seasonPhase === item.step;
                            return (
                                <div
                                    key={item.step}
                                    className={`px-5 sm:px-6 py-4 transition-colors ${
                                        active
                                            ? 'bg-primary/[0.06] border-l-2 border-l-primary'
                                            : done
                                            ? 'bg-transparent'
                                            : 'opacity-50'
                                    }`}
                                >
                                    <div className="flex items-start gap-3.5">
                                        <span
                                            className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shrink-0 ${
                                                done
                                                    ? 'bg-emerald-500/20 text-emerald-400'
                                                    : active
                                                    ? 'bg-primary text-black'
                                                    : 'border border-white/15 text-zinc-500'
                                            }`}
                                        >
                                            {done ? (
                                                <OmsIcon name="check" className="text-[14px]" />
                                            ) : (
                                                item.step
                                            )}
                                        </span>
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex items-baseline justify-between gap-2">
                                                <h4
                                                    className={`text-sm font-semibold ${
                                                        active || done ? 'text-white' : 'text-zinc-300'
                                                    }`}
                                                >
                                                    {item.label}
                                                </h4>
                                                {active && (
                                                    <span className="text-[11px] font-semibold text-primary shrink-0">
                                                        Now
                                                    </span>
                                                )}
                                            </div>
                                            {(active || done) && (
                                                <p className="text-xs text-zinc-400 leading-relaxed">
                                                    {item.desc}
                                                </p>
                                            )}
                                            <div className="text-xs text-zinc-300 tabular-nums">
                                                {item.statusText}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-t border-white/10 bg-black/40">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab('tree');
                                setStageModalOpen(false);
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-primary transition-colors"
                        >
                            <OmsIcon name="account_tree" className="text-[16px]" />
                            View Season Tree
                        </button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setStageModalOpen(false)}
                            className="border-white/15 bg-transparent text-zinc-200 hover:bg-white/10"
                        >
                            Close
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

             <Dialog
                open={selectedBattle !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedBattleId(null);
                }}
            >
                <DialogContent className="w-[calc(100vw-1rem)] bg-black border-primary/25 text-zinc-100 max-w-xl max-h-[88dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
                    {selectedBattle && (
                        <>
                            <DialogHeader className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 pr-6">
                                    <Badge
                                        variant="outline"
                                        className={getBattleDisplayStatus(selectedBattle).badgeClass}
                                    >
                                        {getBattleDisplayStatus(selectedBattle).label}
                                    </Badge>
                                    {selectedBattle.category && (
                                        <Badge variant="outline" className="border-primary/30 text-zinc-300">
                                            {categoryLabelMap.get(selectedBattle.category) ??
                                                selectedBattle.category}
                                        </Badge>
                                    )}
                                </div>
                                <DialogTitle className="text-lg sm:text-xl text-white pt-1 pr-6 break-words leading-snug">
                                    {selectedBattle.memberA?.displayName ?? 'Member A'} vs{' '}
                                    {selectedBattle.memberB?.displayName ?? 'Member B'}
                                </DialogTitle>
                                <DialogDescription className="text-zinc-400">
                                    Battle #{selectedBattle.battleNumber ?? selectedBattle.id} ·{' '}
                                    {activeSeason?.flowVersion === 2 ? 'Challenger' : 'Topic Picker'}:{' '}
                                    {selectedBattle.topicPicker?.displayName ?? 'TBD'} ·{' '}
                                    {activeSeason?.flowVersion === 2 ? 'Judge' : 'Judges'}:{' '}
                                    {activeSeason?.flowVersion === 2
                                        ? selectedBattle.isAssignedJudge
                                            ? 'You (Anonymous Judge)'
                                            : selectedBattle.judgeAssigned
                                            ? 'Anonymous Judge'
                                            : 'No judge assigned'
                                        : selectedBattle.judges.map((j) => j.name).join(', ') || 'TBD'}
                                </DialogDescription>
                            </DialogHeader>

                            <div className="space-y-4 pt-2">
                                {(() => {
                                    const viewerMemberId = data?.myMembership?.id ?? null;
                                    const focusMemberId =
                                        viewerMemberId &&
                                        (selectedBattle.memberA?.id === viewerMemberId ||
                                            selectedBattle.memberB?.id === viewerMemberId)
                                            ? viewerMemberId
                                            : selectedBattle.memberA?.id ?? null;
                                    const nextBattle = focusMemberId
                                        ? (data?.battles ?? []).find(
                                              (b) =>
                                                  b.id !== selectedBattle.id &&
                                                  b.status === 'scheduled' &&
                                                  (b.memberA?.id === focusMemberId ||
                                                      b.memberB?.id === focusMemberId)
                                          ) ?? null
                                        : null;
                                    const nextOpponent = nextBattle
                                        ? nextBattle.memberA?.id === focusMemberId
                                            ? nextBattle.memberB
                                            : nextBattle.memberA
                                        : null;

                                    return (
                                        <div className="rounded-xl border border-primary/25 bg-zinc-950/70 p-3.5 space-y-3">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <OmsMemberAvatar
                                                        userId={selectedBattle.memberA?.userId}
                                                        displayName={
                                                            selectedBattle.memberA?.displayName ??
                                                            'Member A'
                                                        }
                                                        avatarUrl={selectedBattle.memberA?.avatarUrl}
                                                        size="md"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="text-[10px] uppercase tracking-wider text-amber-300/90 font-medium">
                                                            {activeSeason?.flowVersion === 2
                                                                ? 'Challenger'
                                                                : 'Member A'}
                                                        </div>
                                                        <div className="text-sm font-semibold text-white truncate">
                                                            {selectedBattle.memberA?.displayName ??
                                                                'Member A'}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center justify-center shrink-0 px-1">
                                                    <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[10px] font-medium text-primary">
                                                        <OmsIcon name="arrow_forward" className="text-[14px]" />
                                                        Faces
                                                    </span>
                                                </div>

                                                <div className="flex items-center gap-2.5 min-w-0 sm:justify-end">
                                                    <OmsMemberAvatar
                                                        userId={selectedBattle.memberB?.userId}
                                                        displayName={
                                                            selectedBattle.memberB?.displayName ??
                                                            'Member B'
                                                        }
                                                        avatarUrl={selectedBattle.memberB?.avatarUrl}
                                                        size="md"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="text-[10px] uppercase tracking-wider text-sky-300/90 font-medium">
                                                            {activeSeason?.flowVersion === 2
                                                                ? 'Host'
                                                                : 'Member B'}
                                                        </div>
                                                        <div className="text-sm font-semibold text-white truncate">
                                                            {selectedBattle.memberB?.displayName ??
                                                                'Member B'}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {nextBattle && nextOpponent && (
                                                <div className="pt-2 border-t border-primary/15 flex flex-wrap items-center justify-between gap-2">
                                                    <span className="text-[11px] text-zinc-400">
                                                        Up next after this battle:
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => openBattleModal(nextBattle)}
                                                        className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-black px-2.5 py-1 text-xs text-zinc-200 hover:border-primary/60 hover:text-white transition-colors min-w-0 max-w-full"
                                                    >
                                                        <OmsIcon name="arrow_forward" className="text-[14px] text-primary shrink-0" />
                                                        <OmsMemberAvatar
                                                            userId={nextOpponent.userId}
                                                            displayName={nextOpponent.displayName}
                                                            avatarUrl={nextOpponent.avatarUrl}
                                                            size="xs"
                                                        />
                                                        <span className="truncate font-medium">
                                                            {nextOpponent.displayName}
                                                        </span>
                                                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                                                            #{nextBattle.battleNumber ?? nextBattle.id}
                                                        </span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {selectedBattle.topic && (
                                    <div className="rounded-lg border border-primary/25 bg-black p-3 text-sm">
                                        <div className="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                                            Battle Topic
                                        </div>
                                        <div className="text-zinc-100">{selectedBattle.topic}</div>
                                    </div>
                                )}

                                {/* Battle Format Switcher: Live Session vs. Submission */}
                                {activeSeason?.flowVersion === 2 &&
                                    selectedBattle.status === 'scheduled' &&
                                    !isSeasonCompleted &&
                                    (modalIsParticipant || modalIsJudge || isAdmin) && (() => {
                                        const rec = getRecommendedBattleFormat({
                                            matchedSubNicheId: selectedBattle.matchedSubNicheId,
                                            matchedFocusId: selectedBattle.matchedFocusId,
                                            category: selectedBattle.category,
                                        });
                                        const currentFmt =
                                            selectedBattle.battleFormat ?? 'live_session';
                                        return (
                                            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-primary/20 bg-zinc-950/60 px-3.5 py-2.5">
                                                <div className="space-y-0.5 min-w-0">
                                                    <div className="text-xs font-medium text-zinc-300">
                                                        Battle Format
                                                    </div>
                                                    <div className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                                                        <OmsIcon name="bolt" className="text-[13px] text-primary shrink-0" />
                                                        <span>
                                                            Auto-suggested:{' '}
                                                            <strong className="text-zinc-200">
                                                                {rec.format === 'submission'
                                                                    ? 'Submission'
                                                                    : 'Live Session'}
                                                            </strong>{' '}
                                                            · {rec.reason}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="inline-flex rounded-md border border-primary/25 bg-black p-0.5 gap-1">
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() =>
                                                            void handleChangeBattleFormat('live_session')
                                                        }
                                                        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                                                            currentFmt === 'live_session'
                                                                ? 'border-[1.5px] border-emerald-400 bg-transparent text-emerald-300'
                                                                : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                                                        }`}
                                                    >
                                                        <Video className="h-3 w-3" />
                                                        Live Session
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() =>
                                                            void handleChangeBattleFormat('submission')
                                                        }
                                                        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                                                            currentFmt === 'submission'
                                                                ? 'border-[1.5px] border-sky-400 bg-transparent text-sky-300'
                                                                : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                                                        }`}
                                                    >
                                                        <FileText className="h-3 w-3" />
                                                        Submission
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })()}

                                {selectedBattle.battleFormat === 'submission' ? (
                                    <div className="rounded-lg border border-sky-500/25 bg-zinc-950/70 p-3.5 space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="text-[11px] uppercase tracking-wider text-sky-300 font-medium">
                                                Battle Submissions
                                            </div>
                                            <Badge
                                                variant="outline"
                                                className="border-sky-500/30 bg-sky-500/10 text-sky-300 text-[10px]"
                                            >
                                                {[
                                                    selectedBattle.challengerSubmissionUrl,
                                                    selectedBattle.hostSubmissionUrl,
                                                ].filter(Boolean).length}
                                                /2 Submitted
                                            </Badge>
                                        </div>

                                        <div className="grid gap-2.5 sm:grid-cols-2">
                                            <div className="min-w-0 overflow-hidden rounded-md border border-primary/20 bg-black p-3 space-y-1.5">
                                                <div className="flex items-center justify-between gap-2 text-xs">
                                                    <span className="font-semibold text-amber-300 truncate">
                                                        Challenger:{' '}
                                                        {selectedBattle.memberA?.displayName ?? 'Member A'}
                                                    </span>
                                                    {selectedBattle.challengerSubmittedAt && (
                                                        <span className="text-[10px] text-zinc-500 shrink-0">
                                                            {new Date(
                                                                selectedBattle.challengerSubmittedAt
                                                            ).toLocaleDateString()}
                                                        </span>
                                                    )}
                                                </div>
                                                {selectedBattle.challengerSubmissionUrl ? (
                                                    <>
                                                        <a
                                                            href={
                                                                safeHttpUrl(
                                                                    selectedBattle.challengerSubmissionUrl
                                                                ) ?? '#'
                                                            }
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="block text-xs text-emerald-400 underline break-all"
                                                        >
                                                            {selectedBattle.challengerSubmissionUrl}
                                                        </a>
                                                        {selectedBattle.challengerSubmissionNote && (
                                                            <p className="text-[11px] text-zinc-400 whitespace-pre-wrap">
                                                                {selectedBattle.challengerSubmissionNote}
                                                            </p>
                                                        )}
                                                    </>
                                                ) : (
                                                    <p className="text-xs text-zinc-500">
                                                        Awaiting submission…
                                                    </p>
                                                )}
                                            </div>

                                            <div className="min-w-0 overflow-hidden rounded-md border border-primary/20 bg-black p-3 space-y-1.5">
                                                <div className="flex items-center justify-between gap-2 text-xs">
                                                    <span className="font-semibold text-emerald-300 truncate">
                                                        Host:{' '}
                                                        {selectedBattle.memberB?.displayName ?? 'Member B'}
                                                    </span>
                                                    {selectedBattle.hostSubmittedAt && (
                                                        <span className="text-[10px] text-zinc-500 shrink-0">
                                                            {new Date(
                                                                selectedBattle.hostSubmittedAt
                                                            ).toLocaleDateString()}
                                                        </span>
                                                    )}
                                                </div>
                                                {selectedBattle.hostSubmissionUrl ? (
                                                    <>
                                                        <a
                                                            href={
                                                                safeHttpUrl(
                                                                    selectedBattle.hostSubmissionUrl
                                                                ) ?? '#'
                                                            }
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="block text-xs text-emerald-400 underline break-all"
                                                        >
                                                            {selectedBattle.hostSubmissionUrl}
                                                        </a>
                                                        {selectedBattle.hostSubmissionNote && (
                                                            <p className="text-[11px] text-zinc-400 whitespace-pre-wrap">
                                                                {selectedBattle.hostSubmissionNote}
                                                            </p>
                                                        )}
                                                    </>
                                                ) : (
                                                    <p className="text-xs text-zinc-500">
                                                        Awaiting submission…
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        {(modalIsParticipant || isAdmin) &&
                                            selectedBattle.status === 'scheduled' &&
                                            !isSeasonCompleted && (
                                                <div className="space-y-2 border-t border-white/10 pt-2.5">
                                                    {!modalParticipantSide && isAdmin && (
                                                        <div className="flex items-center gap-2 text-xs">
                                                            <span className="text-zinc-400">
                                                                Submit as:
                                                            </span>
                                                            <select
                                                                value={submissionAdminSide}
                                                                onChange={(e) =>
                                                                    setSubmissionAdminSide(
                                                                        e.target.value as
                                                                            | 'challenger'
                                                                            | 'host'
                                                                    )
                                                                }
                                                                className="h-8 rounded border border-primary/25 bg-black px-2 text-xs text-zinc-200"
                                                            >
                                                                <option value="challenger">
                                                                    Challenger (
                                                                    {selectedBattle.memberA?.displayName ??
                                                                        'Member A'}
                                                                    )
                                                                </option>
                                                                <option value="host">
                                                                    Host (
                                                                    {selectedBattle.memberB?.displayName ??
                                                                        'Member B'}
                                                                    )
                                                                </option>
                                                            </select>
                                                        </div>
                                                    )}
                                                    <Input
                                                        placeholder="Paste submission URL (GitHub, doc, video, demo https://...)"
                                                        value={submissionUrlDraft}
                                                        onChange={(e) =>
                                                            setSubmissionUrlDraft(e.target.value)
                                                        }
                                                        className="bg-black border-primary/25 h-9 text-xs"
                                                    />
                                                    <Textarea
                                                        placeholder="Optional summary or notes for the anonymous judge..."
                                                        value={submissionNoteDraft}
                                                        onChange={(e) =>
                                                            setSubmissionNoteDraft(e.target.value)
                                                        }
                                                        rows={2}
                                                        maxLength={1000}
                                                        className="bg-black border-primary/25 text-xs"
                                                    />
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <p className="text-[11px] text-zinc-400">
                                                            Your anonymous judge is notified privately when you post.
                                                        </p>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            disabled={busy}
                                                            onClick={handleSubmitBattleEntry}
                                                            className="bg-sky-500 text-black hover:bg-sky-400"
                                                        >
                                                            Save Submission
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}
                                    </div>
                                ) : (
                                    (selectedBattle.sessionUrl || modalIsParticipant || isAdmin) && (
                                        <div className="rounded-lg border border-primary/25 bg-zinc-950/70 p-3.5 space-y-2.5">
                                            <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                                                Live Session / Recording Link
                                            </div>
                                            {selectedBattle.sessionUrl && (
                                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                                    <a
                                                        href={safeHttpUrl(selectedBattle.sessionUrl) ?? '#'}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-emerald-400 underline break-all"
                                                    >
                                                        {selectedBattle.sessionUrl}
                                                    </a>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 text-[11px]"
                                                        onClick={() => {
                                                            void navigator.clipboard?.writeText(
                                                                selectedBattle.sessionUrl!
                                                            );
                                                            toast.success(
                                                                'Copied! Drop this link in the OMS group too.'
                                                            );
                                                        }}
                                                    >
                                                        Copy for Group
                                                    </Button>
                                                </div>
                                            )}
                                            {(modalIsParticipant || isAdmin) &&
                                                selectedBattle.status === 'scheduled' && (
                                                    <div className="space-y-2">
                                                        <div className="flex gap-2">
                                                            <Input
                                                                placeholder="Paste live call / recording URL (https://...)"
                                                                value={sessionLinkDraft}
                                                                onChange={(e) =>
                                                                    setSessionLinkDraft(
                                                                        e.target.value
                                                                    )
                                                                }
                                                                className="bg-black border-primary/25 h-9 text-xs"
                                                            />
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={busy}
                                                                onClick={handleSaveSessionLink}
                                                            >
                                                                Notify Judge
                                                            </Button>
                                                        </div>
                                                        <p className="text-[11px] text-zinc-400">
                                                            Your anonymous judge is emailed immediately — please drop the link in the OMS group too so anyone can join.
                                                        </p>
                                                    </div>
                                                )}
                                        </div>
                                    )
                                )}

                                {selectedBattle.status === 'completed' && (
                                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5 space-y-2">
                                        <div className="flex items-center justify-between text-sm">
                                            <span>
                                                {activeSeason?.flowVersion === 2
                                                    ? 'Score:'
                                                    : 'Average:'}{' '}
                                                <strong>{selectedBattle.memberA?.displayName}</strong>{' '}
                                                {selectedBattle.memberAAvgScore?.toFixed(1)} –{' '}
                                                {selectedBattle.memberBAvgScore?.toFixed(1)}{' '}
                                                <strong>{selectedBattle.memberB?.displayName}</strong>
                                            </span>
                                            <span className="font-semibold text-emerald-400">
                                                {selectedBattle.winnerMemberId
                                                    ? `Winner: ${
                                                          selectedBattle.winnerMemberId ===
                                                          selectedBattle.memberAId
                                                              ? selectedBattle.memberA?.displayName
                                                              : selectedBattle.memberB?.displayName
                                                      }`
                                                    : 'Tie — no win bonus'}
                                            </span>
                                        </div>
                                        <div className="text-[11px] text-zinc-500">
                                            Judge scores submitted: {selectedBattle.scores.length}/
                                            {activeSeason?.flowVersion === 2 ? 1 : 2}
                                        </div>
                                        {selectedBattle.scores.map((s) => (
                                            <div
                                                key={s.id}
                                                className="border-t border-primary/20 pt-2 text-xs text-zinc-400"
                                            >
                                                <span className="font-medium text-zinc-200">
                                                    {s.judgeName}
                                                </span>{' '}
                                                ({s.memberAScore} / {s.memberBScore}): {s.feedback}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Option 1: 10 XP Split-Budget Peer Battle Voting (48h, irreversible) */}
                                {activeSeason?.flowVersion === 2 &&
                                    selectedBattle.status === 'completed' &&
                                    selectedBattle.peerVoting &&
                                    selectedBattle.peerVoting.opensAt && (
                                        <div className="rounded-lg border border-teal-500/25 bg-teal-500/5 p-3.5 space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <div className="text-xs font-semibold text-teal-300">
                                                        Peer Battle Voting (10 XP Split Budget)
                                                    </div>
                                                    <p className="text-[11px] text-zinc-400">
                                                        Neutral members anonymously split up to 10 XP total across both participants during the 48-hour window.
                                                    </p>
                                                </div>
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        selectedBattle.peerVoting.finalizedAt
                                                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-[10px]'
                                                            : selectedBattle.peerVoting.isWindowOpen
                                                            ? 'border-teal-500/40 bg-teal-500/10 text-teal-300 text-[10px]'
                                                            : 'border-zinc-600 text-zinc-400 text-[10px]'
                                                    }
                                                >
                                                    {selectedBattle.peerVoting.finalizedAt
                                                        ? 'Finalized'
                                                        : selectedBattle.peerVoting.isWindowOpen
                                                        ? '48h Window Open'
                                                        : 'Window Closed'}
                                                </Badge>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300 tabular-nums">
                                                <span>
                                                    Votes cast:{' '}
                                                    <strong>{selectedBattle.peerVoting.votesCount}</strong>
                                                </span>
                                                {selectedBattle.peerVoting.closesAt &&
                                                    !selectedBattle.peerVoting.finalizedAt && (
                                                        <span className="text-zinc-400">
                                                            Closes:{' '}
                                                            {new Date(
                                                                selectedBattle.peerVoting.closesAt
                                                            ).toLocaleString()}
                                                        </span>
                                                    )}
                                                {selectedBattle.peerVoting.memberATotalPoints !==
                                                    null &&
                                                    selectedBattle.peerVoting.memberBTotalPoints !==
                                                        null && (
                                                        <span className="text-teal-300 font-medium">
                                                            Totals:{' '}
                                                            {selectedBattle.memberA?.displayName ??
                                                                'Challenger'}{' '}
                                                            +{selectedBattle.peerVoting.memberATotalPoints}{' '}
                                                            XP ·{' '}
                                                            {selectedBattle.memberB?.displayName ??
                                                                'Host'}{' '}
                                                            +{selectedBattle.peerVoting.memberBTotalPoints}{' '}
                                                            XP
                                                        </span>
                                                    )}
                                            </div>

                                            {selectedBattle.peerVoting.myVote && (
                                                <div className="rounded-md border border-teal-500/20 bg-black/60 px-3 py-2 text-xs text-zinc-300">
                                                    Your irreversible vote:{' '}
                                                    <strong>
                                                        {selectedBattle.memberA?.displayName ??
                                                            'Challenger'}{' '}
                                                        +{selectedBattle.peerVoting.myVote.memberAPoints} XP
                                                    </strong>{' '}
                                                    ·{' '}
                                                    <strong>
                                                        {selectedBattle.memberB?.displayName ??
                                                            'Host'}{' '}
                                                        +{selectedBattle.peerVoting.myVote.memberBPoints} XP
                                                    </strong>
                                                    {selectedBattle.peerVoting.myVote.note && (
                                                        <div className="text-[11px] text-zinc-400 mt-1">
                                                            Note: {selectedBattle.peerVoting.myVote.note}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {selectedBattle.peerVoting.isWindowOpen &&
                                                (selectedBattle.peerVoting.canVote ||
                                                    (activeSeason.isClosedTest && isAdmin)) && (
                                                    <div className="space-y-3 border-t border-white/10 pt-3">
                                                        {activeSeason.isClosedTest &&
                                                            isAdmin &&
                                                            !selectedBattle.peerVoting.canVote && (
                                                                <div className="space-y-1">
                                                                    <label className="text-[11px] text-amber-300">
                                                                        Closed Test: Vote as neutral tester
                                                                    </label>
                                                                    <select
                                                                        value={peerVoteProxyMemberId}
                                                                        onChange={(e) =>
                                                                            setPeerVoteProxyMemberId(
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-full h-8 rounded border border-amber-500/30 bg-black px-2 text-xs text-zinc-200"
                                                                    >
                                                                        <option value="">
                                                                            Select neutral tester…
                                                                        </option>
                                                                        {(data?.members ?? [])
                                                                            .filter(
                                                                                (m) =>
                                                                                    m.id !==
                                                                                        selectedBattle.memberAId &&
                                                                                    m.id !==
                                                                                        selectedBattle.memberBId
                                                                            )
                                                                            .map((m) => (
                                                                                <option
                                                                                    key={m.id}
                                                                                    value={String(m.id)}
                                                                                >
                                                                                    {m.displayName}
                                                                                </option>
                                                                            ))}
                                                                    </select>
                                                                </div>
                                                            )}

                                                        <div className="flex items-center justify-between text-xs">
                                                            <span className="text-zinc-300">
                                                                Allocated:{' '}
                                                                <strong className="text-teal-300">
                                                                    {peerVoteMemberA + peerVoteMemberB}/10 XP
                                                                </strong>
                                                            </span>
                                                            <span className="text-zinc-400">
                                                                Remaining:{' '}
                                                                {Math.max(
                                                                    0,
                                                                    10 -
                                                                        (peerVoteMemberA +
                                                                            peerVoteMemberB)
                                                                )}{' '}
                                                                XP
                                                            </span>
                                                        </div>

                                                        <div className="grid gap-3 sm:grid-cols-2">
                                                            <div className="space-y-1">
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <span className="text-amber-300 truncate">
                                                                        {selectedBattle.memberA
                                                                            ?.displayName ??
                                                                            'Challenger'}
                                                                    </span>
                                                                    <span className="font-mono font-semibold text-white">
                                                                        +{peerVoteMemberA} XP
                                                                    </span>
                                                                </div>
                                                                <input
                                                                    type="range"
                                                                    min={0}
                                                                    max={10}
                                                                    step={1}
                                                                    value={peerVoteMemberA}
                                                                    onChange={(e) => {
                                                                        const nextA = Number(
                                                                            e.target.value
                                                                        );
                                                                        setPeerVoteMemberA(nextA);
                                                                        if (
                                                                            nextA + peerVoteMemberB >
                                                                            10
                                                                        ) {
                                                                            setPeerVoteMemberB(
                                                                                10 - nextA
                                                                            );
                                                                        }
                                                                    }}
                                                                    className="w-full accent-emerald-400"
                                                                />
                                                            </div>
                                                            <div className="space-y-1">
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <span className="text-emerald-300 truncate">
                                                                        {selectedBattle.memberB
                                                                            ?.displayName ?? 'Host'}
                                                                    </span>
                                                                    <span className="font-mono font-semibold text-white">
                                                                        +{peerVoteMemberB} XP
                                                                    </span>
                                                                </div>
                                                                <input
                                                                    type="range"
                                                                    min={0}
                                                                    max={10}
                                                                    step={1}
                                                                    value={peerVoteMemberB}
                                                                    onChange={(e) => {
                                                                        const nextB = Number(
                                                                            e.target.value
                                                                        );
                                                                        setPeerVoteMemberB(nextB);
                                                                        if (
                                                                            peerVoteMemberA + nextB >
                                                                            10
                                                                        ) {
                                                                            setPeerVoteMemberA(
                                                                                10 - nextB
                                                                            );
                                                                        }
                                                                    }}
                                                                    className="w-full accent-teal-400"
                                                                />
                                                            </div>
                                                        </div>

                                                        <Input
                                                            placeholder="Optional anonymous note (max 300 chars)..."
                                                            value={peerVoteNote}
                                                            maxLength={300}
                                                            onChange={(e) =>
                                                                setPeerVoteNote(e.target.value)
                                                            }
                                                            className="bg-black border-primary/25 h-8 text-xs"
                                                        />

                                                        {!confirmPeerVoteOpen ? (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={
                                                                    busy ||
                                                                    (!selectedBattle.peerVoting
                                                                        .canVote &&
                                                                        !peerVoteProxyMemberId)
                                                                }
                                                                onClick={() =>
                                                                    setConfirmPeerVoteOpen(true)
                                                                }
                                                                className="bg-teal-500 text-black hover:bg-teal-400"
                                                            >
                                                                Cast Anonymous Peer Vote
                                                            </Button>
                                                        ) : (
                                                            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-2 text-xs text-amber-200">
                                                                <p>
                                                                    Confirm{' '}
                                                                    <strong>
                                                                        +{peerVoteMemberA} XP
                                                                    </strong>{' '}
                                                                    for{' '}
                                                                    {selectedBattle.memberA
                                                                        ?.displayName ??
                                                                        'Challenger'}{' '}
                                                                    and{' '}
                                                                    <strong>
                                                                        +{peerVoteMemberB} XP
                                                                    </strong>{' '}
                                                                    for{' '}
                                                                    {selectedBattle.memberB
                                                                        ?.displayName ?? 'Host'}
                                                                    ? Votes are anonymous and cannot be changed.
                                                                </p>
                                                                <div className="flex gap-2">
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        disabled={busy}
                                                                        onClick={
                                                                            handleCastPeerBattleVote
                                                                        }
                                                                        className="bg-teal-500 text-black hover:bg-teal-400 h-7 text-xs"
                                                                    >
                                                                        Confirm Vote
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        disabled={busy}
                                                                        onClick={() =>
                                                                            setConfirmPeerVoteOpen(
                                                                                false
                                                                            )
                                                                        }
                                                                        className="h-7 text-xs"
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                            {isAdmin && !selectedBattle.peerVoting.finalizedAt && (
                                                <div className="border-t border-white/10 pt-2.5 flex justify-end">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy}
                                                        onClick={handleFinalizePeerBattleVotes}
                                                        className="border-teal-500/40 text-teal-300 hover:bg-teal-500/10 h-8 text-xs"
                                                    >
                                                        Finalize Peer Votes &amp; Credit XP
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                {selectedBattle.status === 'forfeit' && (
                                    <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-300 space-y-1">
                                        <div className="font-semibold text-red-200">
                                            Forfeit recorded
                                        </div>
                                        <div>
                                            Forfeited by:{' '}
                                            {getParticipantName(
                                                selectedBattle.forfeitedByMemberId,
                                                selectedBattle.memberAId,
                                                selectedBattle.memberBId,
                                                selectedBattle.memberA?.displayName ?? 'Member A',
                                                selectedBattle.memberB?.displayName ?? 'Member B'
                                            )}
                                        </div>
                                        <div>
                                            Winner:{' '}
                                            {getParticipantName(
                                                selectedBattle.winnerMemberId,
                                                selectedBattle.memberAId,
                                                selectedBattle.memberBId,
                                                selectedBattle.memberA?.displayName ?? 'Member A',
                                                selectedBattle.memberB?.displayName ?? 'Member B'
                                            )}
                                        </div>
                                    </div>
                                )}

                                {isSeasonCompleted && (
                                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-center gap-2">
                                        <Lock className="h-3.5 w-3.5 shrink-0" />
                                        <span>
                                            This season is completed. Topics, scheduling, scoring, and forfeits are locked.
                                        </span>
                                    </div>
                                )}

                                {!isSeasonCompleted &&
                                    modalIsPicker &&
                                    selectedBattle.status !== 'completed' &&
                                    selectedBattle.status !== 'forfeit' &&
                                    selectedBattle.topicStatus !== 'approved' && (
                                        <div className="space-y-3 border-t border-primary/25 pt-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                                    Submit Topic &amp; Category
                                                </h3>
                                                {topicGuardrail && (
                                                    <Badge
                                                        variant="outline"
                                                        className={
                                                            topicGuardrail.level === 'met'
                                                                ? 'border-emerald-500/40 text-emerald-300 shrink-0'
                                                                : topicGuardrail.level === 'critical'
                                                                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300 shrink-0'
                                                                : 'border-primary/30 text-zinc-300 shrink-0'
                                                        }
                                                    >
                                                        {topicGuardrail.coveredCount}/
                                                        {topicGuardrail.minRequired} categories covered
                                                    </Badge>
                                                )}
                                            </div>

                                            {topicGuardrail && topicGuardrail.warningMessage && (
                                                <div
                                                    className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                                                        topicGuardrail.level === 'critical'
                                                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                                                            : 'border-sky-500/30 bg-sky-500/10 text-sky-200'
                                                    }`}
                                                >
                                                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                                    <span className="min-w-0 break-words">{topicGuardrail.warningMessage}</span>
                                                </div>
                                            )}

                                            {topicGuardrail && (
                                                <div className="space-y-1.5 min-w-0">
                                                    <div className="text-[11px] text-zinc-400">
                                                        Category coverage for{' '}
                                                        <strong className="text-zinc-200">
                                                            {selectedBattle.topicPicker?.displayName ??
                                                                'Topic Picker'}
                                                        </strong>{' '}
                                                        — click an uncovered heading (highlighted) to select:
                                                    </div>
                                                    <div className="grid gap-1.5 sm:grid-cols-2 min-w-0">
                                                        {(data?.categories ?? []).map((cat) => {
                                                            const isCovered =
                                                                topicGuardrail.coveredCategoryIds.includes(
                                                                    cat.id
                                                                );
                                                            const isSelected =
                                                                topicForm.category === cat.id;
                                                            return (
                                                                <button
                                                                    key={cat.id}
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setTopicForm((p) => ({
                                                                            ...p,
                                                                            category: cat.id,
                                                                        }))
                                                                    }
                                                                    className={`w-full min-w-0 overflow-hidden flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                                                                        isSelected
                                                                            ? 'border-emerald-400 bg-emerald-500/20 text-white'
                                                                            : !isCovered
                                                                            ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-100 hover:border-emerald-400/60'
                                                                            : 'border-primary/25 bg-black text-zinc-500 hover:border-primary/30'
                                                                    }`}
                                                                >
                                                                    <span className="truncate min-w-0 flex-1">
                                                                        {cat.label}
                                                                    </span>
                                                                    <span
                                                                        className={`shrink-0 text-[10px] font-medium ${
                                                                            isCovered
                                                                                ? 'text-zinc-500'
                                                                                : 'text-emerald-300'
                                                                        }`}
                                                                    >
                                                                        {isCovered
                                                                            ? 'Covered'
                                                                            : 'Uncovered'}
                                                                    </span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}

                                            {topicGuardrail &&
                                                topicGuardrail.categoriesNeeded > 0 &&
                                                topicForm.category &&
                                                topicGuardrail.coveredCategoryIds.includes(
                                                    topicForm.category
                                                ) && (
                                                    <p className="text-[11px] text-amber-300">
                                                        Note: you have already covered this category. Pick one of the highlighted uncovered categories to count toward the 3-category requirement.
                                                    </p>
                                                )}

                                            <Input
                                                placeholder="Enter battle topic..."
                                                value={topicForm.topic}
                                                onChange={(e) =>
                                                    setTopicForm((p) => ({ ...p, topic: e.target.value }))
                                                }
                                                className="bg-black border-primary/25"
                                            />
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                <select
                                                    value={topicForm.category}
                                                    onChange={(e) =>
                                                        setTopicForm((p) => ({ ...p, category: e.target.value }))
                                                    }
                                                    className="h-10 rounded-md border border-primary/25 bg-black px-3 text-sm text-zinc-200"
                                                >
                                                    {(data?.categories ?? []).map((cat) => {
                                                        const isCovered =
                                                            topicGuardrail?.coveredCategoryIds.includes(
                                                                cat.id
                                                            ) ?? false;
                                                        return (
                                                            <option key={cat.id} value={cat.id}>
                                                                {cat.label} (
                                                                {isCovered ? 'Covered' : 'Uncovered'})
                                                            </option>
                                                        );
                                                    })}
                                                </select>
                                                <Input
                                                    type="datetime-local"
                                                    value={topicForm.scheduledAt}
                                                    onChange={(e) =>
                                                        setTopicForm((p) => ({
                                                            ...p,
                                                            scheduledAt: e.target.value,
                                                        }))
                                                    }
                                                    className="bg-black border-primary/25 text-xs"
                                                />
                                            </div>
                                            <Button
                                                size="sm"
                                                disabled={busy}
                                                onClick={handleSubmitTopic}
                                                className="bg-emerald-500 text-black hover:bg-emerald-400"
                                            >
                                                Submit Topic
                                            </Button>
                                        </div>
                                    )}

                                {!isSeasonCompleted &&
                                    (modalIsJudge || isAdmin) &&
                                    selectedBattle.status !== 'completed' &&
                                    selectedBattle.status !== 'forfeit' && (
                                        <div className="space-y-3 border-t border-primary/25 pt-3">
                                            {selectedBattle.topicStatus === 'submitted' && (
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy}
                                                        onClick={handleApproveTopic}
                                                        className="border-sky-500/40 text-sky-300 hover:bg-sky-500/10"
                                                    >
                                                        <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                                                        Approve Topic
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy}
                                                        onClick={handleRequestTopicChanges}
                                                        className="border-orange-500/40 text-orange-300 hover:bg-orange-500/10"
                                                    >
                                                        Request Revision
                                                    </Button>
                                                </div>
                                            )}

                                            {canScoreBattle && (
                                                <div className="space-y-2.5">
                                                    {!modalIsJudge && activeSeason?.isClosedTest && isAdmin && (
                                                        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                                                            {selectedBattle.judgeAssigned
                                                                ? 'Admin Closed-Test Override — submitting score on behalf of the assigned anonymous judge.'
                                                                : 'Admin Closed-Test Override — scoring directly as admin (no 3rd judge in this cohort).'}
                                                        </div>
                                                    )}
                                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                                        {activeSeason?.flowVersion === 2
                                                            ? 'Anonymous Judge Scoring (0–100 · Winner Takes All +100 XP · Irreversible)'
                                                            : 'Judge Scoring (0–100)'}
                                                    </h3>
                                                    {activeSeason?.flowVersion === 2 && (
                                                        <p className="text-[11px] text-amber-300/90">
                                                            Scores cannot tie or be reversed once submitted. Your +30 XP judging bonus is credited in a batch with all judges at the end of the Season.
                                                        </p>
                                                    )}
                                                    {selectedBattle.scores.length > 0 && activeSeason?.flowVersion !== 2 && (
                                                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-black px-3 py-2 text-xs text-zinc-400">
                                                            <span>
                                                                Judge scores submitted:{' '}
                                                                {selectedBattle.scores.length}/2
                                                            </span>
                                                            {myBattleScore && (
                                                                <span className="text-emerald-400">
                                                                    Your score is saved
                                                                    {selectedBattle.scores.length < 2
                                                                        ? ' — waiting for the other judge'
                                                                        : ''}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                    <div className="grid gap-2 sm:grid-cols-2">
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            placeholder={`${selectedBattle.memberA?.displayName ?? 'Member A'} score`}
                                                            value={scoreForm.scoreA}
                                                            onChange={(e) =>
                                                                setScoreForm((p) => ({
                                                                    ...p,
                                                                    scoreA: e.target.value,
                                                                }))
                                                            }
                                                            className="bg-black border-primary/25"
                                                        />
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            placeholder={`${selectedBattle.memberB?.displayName ?? 'Member B'} score`}
                                                            value={scoreForm.scoreB}
                                                            onChange={(e) =>
                                                                setScoreForm((p) => ({
                                                                    ...p,
                                                                    scoreB: e.target.value,
                                                                }))
                                                            }
                                                            className="bg-black border-primary/25"
                                                        />
                                                    </div>
                                                    <Textarea
                                                        placeholder="Short feedback for both challengers (challenge the idea, not the person)..."
                                                        value={scoreForm.feedback}
                                                        onChange={(e) =>
                                                            setScoreForm((p) => ({
                                                                ...p,
                                                                feedback: e.target.value,
                                                            }))
                                                        }
                                                        className="bg-black border-primary/25 min-h-[80px]"
                                                    />
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Button
                                                            size="sm"
                                                            disabled={busy}
                                                            onClick={() => {
                                                                if (activeSeason?.flowVersion === 2) {
                                                                    setConfirmV2ScoreOpen(true);
                                                                } else {
                                                                    void handleSubmitScore();
                                                                }
                                                            }}
                                                            className="bg-emerald-500 text-black hover:bg-emerald-400"
                                                        >
                                                            <OmsIcon name="gavel" className="text-[15px] mr-1.5" />
                                                            {activeSeason?.flowVersion === 2
                                                                ? 'Submit Final Winner Score'
                                                                : myBattleScore
                                                                ? 'Update Judge Score'
                                                                : 'Save Judge Score'}
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}

                                            {(modalIsJudge || isAdmin) && (
                                                <div className="space-y-2 border-t border-primary/20 pt-2.5">
                                                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                                                        Record Forfeit
                                                    </div>
                                                    {forfeitConfirmMemberId === null ? (
                                                        <div className="space-y-1.5">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    disabled={busy}
                                                                    onClick={() =>
                                                                        setForfeitConfirmMemberId(
                                                                            selectedBattle.memberAId
                                                                        )
                                                                    }
                                                                    className="text-xs text-red-400 hover:text-red-300"
                                                                >
                                                                    Forfeit:{' '}
                                                                    {selectedBattle.memberA?.displayName ??
                                                                        'Member A'}
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    disabled={busy}
                                                                    onClick={() =>
                                                                        setForfeitConfirmMemberId(
                                                                            selectedBattle.memberBId
                                                                        )
                                                                    }
                                                                    className="text-xs text-red-400 hover:text-red-300"
                                                                >
                                                                    Forfeit:{' '}
                                                                    {selectedBattle.memberB?.displayName ??
                                                                        'Member B'}
                                                                </Button>
                                                            </div>
                                                            <p className="text-[11px] text-zinc-500">
                                                                Admin/judge override for real emergencies
                                                                (e.g. a challenger misses their rescheduled
                                                                date).
                                                            </p>
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-2 rounded-lg border border-red-500/30 bg-red-500/5 p-3">
                                                            <p className="text-xs text-red-200">
                                                                Record a forfeit for{' '}
                                                                <strong>{forfeitTargetName}</strong>?{' '}
                                                                {forfeitWinnerName} will be marked winner;
                                                                {forfeitTargetName} will receive no XP.
                                                                Only use this after a missed rescheduled
                                                                date, or as an admin/judge override for a
                                                                real emergency.
                                                            </p>
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    disabled={busy}
                                                                    onClick={() =>
                                                                        setForfeitConfirmMemberId(null)
                                                                    }
                                                                    className="border-primary/30 text-zinc-300"
                                                                >
                                                                    Cancel
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    disabled={busy}
                                                                    onClick={() =>
                                                                        handleForfeit(
                                                                            forfeitConfirmMemberId
                                                                        )
                                                                    }
                                                                    className="bg-red-500 text-black hover:bg-red-400"
                                                                >
                                                                    Confirm Forfeit
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                {!isSeasonCompleted &&
                                    (modalIsParticipant || modalIsJudge || isAdmin) &&
                                    selectedBattle.status !== 'completed' &&
                                    selectedBattle.status !== 'forfeit' && (
                                        <div className="space-y-2 border-t border-primary/25 pt-3">
                                            <div className="flex items-center justify-between text-xs text-zinc-400">
                                                <span className="font-semibold uppercase tracking-wider">
                                                    Schedule & Early Reschedule
                                                </span>
                                                <span>
                                                    Reschedules used: {selectedBattle.rescheduleCount}/1
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Input
                                                    type="datetime-local"
                                                    value={scheduleInput}
                                                    onChange={(e) => setScheduleInput(e.target.value)}
                                                    className="bg-black border-primary/25 w-auto text-xs"
                                                />
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={
                                                        busy ||
                                                        (selectedBattle.scheduledAt !== null &&
                                                            selectedBattle.rescheduleCount >= 1 &&
                                                            !isAdmin)
                                                    }
                                                    onClick={handleUpdateSchedule}
                                                    className="border-primary/30 text-zinc-200"
                                                >
                                                    <Calendar className="h-3.5 w-3.5 mr-1.5" />
                                                    {selectedBattle.scheduledAt
                                                        ? 'Request Reschedule'
                                                        : 'Set Date'}
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            <AlertDialog open={confirmV2ScoreOpen} onOpenChange={setConfirmV2ScoreOpen}>
                <AlertDialogContent className="bg-zinc-950 border-primary/25 text-zinc-100">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirm final battle result?</AlertDialogTitle>
                        <AlertDialogDescription className="text-zinc-400">
                            {selectedBattle
                                ? `${selectedBattle.memberA?.displayName ?? 'Challenger'}: ${scoreForm.scoreA || '—'} · ${selectedBattle.memberB?.displayName ?? 'Host'}: ${scoreForm.scoreB || '—'}. Winner takes all (+100 XP). This result is final and cannot be reversed.`
                                : 'This result is final and cannot be reversed.'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="border-white/15 bg-transparent text-zinc-200 hover:bg-white/10">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                setConfirmV2ScoreOpen(false);
                                void handleSubmitScore();
                            }}
                        >
                            Submit Final Result
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {breakdownRow !== null && (
                <Suspense fallback={null}>
                    <OmsEventBreakdownDialog
                        open
                        onOpenChange={(open) => {
                            if (!open) setBreakdownRow(null);
                        }}
                        row={breakdownRow}
                    />
                </Suspense>
            )}

            {(guideOpen || myPendingInvites.some((inv) => inv.seasonId !== null)) && (
                <Suspense fallback={null}>
                    <OmsV2AnnouncementModal
                        userId={authSession?.user?.id ?? currentUser?.id}
                        eligible={Boolean(myPendingInvites.some((inv) => inv.seasonId !== null))}
                        seasonId={myPendingInvites.find((inv) => inv.seasonId !== null)?.seasonId}
                        seasonName={
                            myPendingInvites.find((inv) => inv.seasonId !== null)?.seasonName ??
                            activeSeason?.name
                        }
                        isAdmin={isAdmin}
                        open={guideOpen}
                        onOpenChange={setGuideOpen}
                        onPickNiches={() => {
                            navigate(getOmsRoutePath('/oms/niches'));
                        }}
                    />
                </Suspense>
            )}
        </div>
    );
}

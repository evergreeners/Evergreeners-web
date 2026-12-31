import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { omsKeys, useOmsRealtimeSync } from '@/lib/omsQuery';
import {
    AlertTriangle,
    Award,
    Calendar,
    CheckCircle2,
    ChevronRight,
    Clock,
    Crown,
    Filter,
    Flag,
    Gavel,
    Lock,
    Mic,
    Plus,
    Search,
    Shield,
    Snowflake,
    Sparkles,
    Swords,
    Trash2,
    Trophy,
    Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    omsApi,
    type OmsAdminUserInfo,
    type OmsBattleInfo,
    type OmsInviteDto,
    type OmsLeaderboardRow,
    type OmsMyInviteDto,
    type OmsMyXpResponse,
    type OmsSeasonPayload,
} from '@/lib/omsApi';
import {
    formatScoreSubmitToast,
    getParticipantName,
    validateJudgeScoreForm,
} from '@/lib/omsBattle';
import { computeTopicCategoryGuardrail } from '@/lib/omsSeasonGuardrails';
import { useSession } from '@/lib/auth-client';
import { safeHttpUrl } from '@/lib/url';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import { OmsSeasonTree } from '@/components/oms/OmsSeasonTree';
import { OmsXpHistory } from '@/components/oms/OmsXpHistory';
import { OmsNichePickerCard } from '@/components/oms/OmsNichePickerCard';
import { OmsOpenSessionsPanel } from '@/components/oms/OmsOpenSessionsPanel';
import { OmsOpenDialoguesPanel } from '@/components/oms/OmsOpenDialoguesPanel';
import { OmsEventBreakdownDialog } from '@/components/oms/OmsEventBreakdownDialog';
import { getClientPrizeBracketForRank } from '@/data/omsRewards';
import {
    OmsV2AnnouncementModal,
    OmsV2GuideButton,
} from '@/components/oms/OmsV2AnnouncementModal';
import { getFocusLabel, getMatchTierLabel, getSubNicheLabel } from '@/lib/omsNiches';
import { setCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
    const { data: authSession, isPending: sessionPending } = useSession();
    const [selectedSeasonId, setSelectedSeasonId] = useState<number | undefined>(undefined);
    const cachedSeason = queryClient.getQueryData<OmsSeasonPayload>(omsKeys.season(selectedSeasonId));
    const cachedXp = queryClient.getQueryData<OmsMyXpResponse>(omsKeys.xp());
    const [data, setData] = useState<OmsSeasonPayload | null>(() => cachedSeason ?? null);
    const [accessError, setAccessError] = useState<'unauthenticated' | 'forbidden' | null>(null);
    const [loading, setLoading] = useState(() => !cachedSeason);
    const [busy, setBusy] = useState(false);
    const [xpData, setXpData] = useState<OmsMyXpResponse | null>(() => cachedXp ?? null);
    const [xpLoading, setXpLoading] = useState(() => !cachedXp);
    const [xpError, setXpError] = useState(false);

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

    // Admin state
    const [userQuery, setUserQuery] = useState('');
    const [searchResults, setSearchResults] = useState<
        Array<{ id: string; name: string; email: string; username: string | null }>
    >([]);
    const [newSeasonNum, setNewSeasonNum] = useState('1');
    const [confirmCompleteSeason, setConfirmCompleteSeason] = useState(false);
    const [omsAdmins, setOmsAdmins] = useState<OmsAdminUserInfo[]>([]);
    const [omsInvites, setOmsInvites] = useState<OmsInviteDto[]>([]);
    const [myPendingInvites, setMyPendingInvites] = useState<OmsMyInviteDto[]>([]);
    const [holidayEnabled, setHolidayEnabled] = useState(() => getOmsHolidayEnabled());
    const [sessionLinkDraft, setSessionLinkDraft] = useState('');
    const [breakdownRow, setBreakdownRow] = useState<OmsLeaderboardRow | null>(null);
    const [confirmV2ScoreOpen, setConfirmV2ScoreOpen] = useState(false);
    const [episodeForm, setEpisodeForm] = useState({
        memberAId: '',
        memberBId: '',
        title: '',
        format: 'podcast' as 'debate' | 'podcast',
        recordingUrl: '',
    });

    const loadXp = useCallback(async () => {
        setXpLoading(true);
        setXpError(false);
        try {
            const payload = await omsApi.getMyXp();
            setXpData(payload);
        } catch {
            setXpData(null);
            setXpError(true);
        } finally {
            setXpLoading(false);
        }
    }, []);

    const loadSeason = useCallback(async (seasonId?: number, background = false) => {
        const existing = queryClient.getQueryData<OmsSeasonPayload>(omsKeys.season(seasonId));
        if (existing && !background) {
            setData(existing);
            setLoading(false);
        } else if (!existing) {
            setLoading(true);
            setXpLoading(true);
        }
        setXpError(false);

        const xpPromise = omsApi.getMyXp();

        try {
            const payload = await omsApi.getSeason(seasonId);
            setData(payload);
            queryClient.setQueryData(omsKeys.season(seasonId), payload);
            setAccessError(null);
            setLoading(false);

            if (payload.currentUser) {
                setCachedOmsIdentity({
                    xpBalance: payload.currentUser.xpBalance,
                    isAdmin: Boolean(
                        payload.currentUser.isOmsAdmin || payload.currentUser.role === 'admin'
                    ),
                });
                void xpPromise
                    .then((xpPayload) => {
                        setXpData(xpPayload);
                        queryClient.setQueryData(omsKeys.xp(), xpPayload);
                    })
                    .catch(() => {
                        setXpData(null);
                        setXpError(true);
                    })
                    .finally(() => {
                        setXpLoading(false);
                    });
            } else {
                setXpData(null);
                setXpLoading(false);
            }
        } catch (err: any) {
            setData(null);
            setXpData(null);
            setXpLoading(false);
            if (err.status === 401) {
                setAccessError('unauthenticated');
            } else if (err.status === 403) {
                setAccessError('forbidden');
                omsApi
                    .getMyInvites()
                    .then((res) => setMyPendingInvites(res.invites))
                    .catch(() => setMyPendingInvites([]));
            } else {
                toast.error(err.message || 'Failed to load OMS season');
            }
        } finally {
            setLoading(false);
        }
    }, [queryClient]);

    useEffect(() => {
        if (sessionPending) return;
        loadSeason(selectedSeasonId);
    }, [loadSeason, selectedSeasonId, sessionPending, authSession?.session?.token]);

    const syncSeason = useCallback(() => {
        void loadSeason(selectedSeasonId, true);
    }, [loadSeason, selectedSeasonId]);

    useOmsRealtimeSync(!accessError && Boolean(data), syncSeason);

    const currentUser = data?.currentUser ?? null;
    const isAdmin = Boolean(currentUser?.isOmsAdmin || currentUser?.role === 'admin');
    const activeSeason = data?.activeSeason ?? null;
    const isSeasonCompleted = activeSeason?.status === 'completed';

    const loadOmsAdmins = useCallback(async () => {
        if (!isAdmin) {
            setOmsAdmins([]);
            setOmsInvites([]);
            return;
        }
        try {
            const [adminsRes, invitesRes] = await Promise.all([
                omsApi.getAdmins(),
                omsApi.getInvites(),
            ]);
            setOmsAdmins(adminsRes.admins);
            setOmsInvites(invitesRes.invites);
        } catch {
            // Silently ignore if not admin
        }
    }, [isAdmin]);

    useEffect(() => {
        omsApi
            .getHolidayMode()
            .then((res) => {
                setHolidayEnabled(res.holidayEnabled);
                setOmsHolidayEnabled(res.holidayEnabled);
            })
            .catch(() => {});
    }, []);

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
    const handleGrantOmsAdmin = async (userId: string) => {
        setBusy(true);
        try {
            await omsApi.addAdmin(userId);
            toast.success('OMS admin access granted');
            await loadOmsAdmins();
        } catch (err: any) {
            toast.error(err.message || 'Failed to grant OMS admin');
        } finally {
            setBusy(false);
        }
    };

    const handleRevokeOmsAdmin = async (userId: string) => {
        setBusy(true);
        try {
            await omsApi.removeAdmin(userId);
            toast.success('OMS admin access revoked');
            await loadOmsAdmins();
        } catch (err: any) {
            toast.error(err.message || 'Failed to revoke OMS admin');
        } finally {
            setBusy(false);
        }
    };

    const handleSendInvite = async (userId: string) => {
        setBusy(true);
        try {
            const seasonId =
                activeSeason && !activeSeason.lockedAt && activeSeason.status === 'draft'
                    ? activeSeason.id
                    : null;
            const res = await omsApi.createInvite({ userId, seasonId });
            if (res.emailSent) {
                toast.success(`Invite emailed to ${res.invite.email}`);
            } else {
                await navigator.clipboard?.writeText(res.inviteUrl).catch(() => {});
                toast.success('Invite created (email delivery unavailable; link copied if supported).');
            }
            await loadOmsAdmins();
        } catch (err: any) {
            toast.error(err.message || 'Failed to send invite');
        } finally {
            setBusy(false);
        }
    };

    const handleRevokeInvite = async (inviteId: number) => {
        setBusy(true);
        try {
            await omsApi.revokeInvite(inviteId);
            toast.success('Invite revoked');
            await loadOmsAdmins();
        } catch (err: any) {
            toast.error(err.message || 'Failed to revoke invite');
        } finally {
            setBusy(false);
        }
    };

    const handleAcceptPendingInvite = async (inviteId: number) => {
        setBusy(true);
        try {
            await omsApi.acceptInvite({ inviteId });
            toast.success('Evergreeners account linked to OMS');
            setMyPendingInvites([]);
            await loadSeason(selectedSeasonId);
        } catch (err: any) {
            toast.error(err.message || 'Failed to accept invite');
        } finally {
            setBusy(false);
        }
    };

    const handleToggleHoliday = async (checked: boolean) => {
        setHolidayEnabled(checked);
        setOmsHolidayEnabled(checked);
        try {
            await omsApi.setHolidayMode(checked);
            toast.success(
                checked
                    ? 'Christmas / winter effects enabled across OMS.'
                    : 'Christmas / winter effects turned off.'
            );
        } catch (err: any) {
            setHolidayEnabled(!checked);
            setOmsHolidayEnabled(!checked);
            toast.error(err?.message || 'Failed to update holiday mode');
        }
    };

    const handleSearchUsers = async () => {
        try {
            const res = await omsApi.searchUsers(userQuery);
            setSearchResults(res.users);
        } catch (err: any) {
            toast.error(err.message);
        }
    };

    const handleCreateSeason = async () => {
        const num = Number(newSeasonNum);
        if (!Number.isInteger(num) || num < 1) {
            toast.error('Enter a valid season number');
            return;
        }
        setBusy(true);
        try {
            const res = await omsApi.createSeason({ number: num, name: `Season ${num}` });
            toast.success(`Created ${res.season.name}`);
            setSelectedSeasonId(res.season.id);
            await loadSeason(res.season.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleAddMember = async (userId: string) => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.addMember(activeSeason.id, userId);
            toast.success('Member added to roster');
            await loadSeason(activeSeason.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleRemoveMember = async (userId: string) => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.removeMember(activeSeason.id, userId);
            toast.success('Member removed');
            await loadSeason(activeSeason.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleLockAndDraw = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            const res = await omsApi.lockSeason(activeSeason.id);
            toast.success(`Season locked! Generated ${res.pairingsCreated} battles.`);
            await loadSeason(activeSeason.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleCompleteSeason = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.completeSeason(activeSeason.id);
            setConfirmCompleteSeason(false);
            toast.success(`${activeSeason.name} marked as completed! Awards Summary is now live.`);
            await loadSeason(activeSeason.id);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to complete season');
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

    const handleRecordEpisode = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            const saved = await omsApi.recordEpisode(activeSeason.id, {
                memberAId: Number(episodeForm.memberAId),
                memberBId: Number(episodeForm.memberBId),
                title: episodeForm.title,
                format: episodeForm.format,
                recordingUrl: episodeForm.recordingUrl || undefined,
            });
            if (saved.deduplicated) {
                toast.info('Episode already recorded — no duplicate XP was awarded');
            } else {
                toast.success('Episode recorded and +50 XP awarded to both members');
            }
            setEpisodeForm({
                memberAId: '',
                memberBId: '',
                title: '',
                format: 'podcast',
                recordingUrl: '',
            });
            await loadSeason(activeSeason.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    const renderFixtureRow = (battle: OmsBattleInfo) => {
        const display = getBattleDisplayStatus(battle);
        const catLabel = battle.category ? categoryLabelMap.get(battle.category) ?? battle.category : null;
        return (
            <button
                key={battle.id}
                type="button"
                onClick={() => openBattleModal(battle)}
                className="w-full text-left group rounded-xl border border-primary/25 bg-black hover:bg-black/70 hover:border-primary/30 transition-colors p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
                <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono text-zinc-500">#{battle.id}</span>
                        <span className="font-semibold text-white truncate">
                            {battle.memberA?.displayName ?? 'Member A'}
                        </span>
                        <span className="text-xs text-zinc-500">vs</span>
                        <span className="font-semibold text-white truncate">
                            {battle.memberB?.displayName ?? 'Member B'}
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                        <span className="truncate max-w-md text-zinc-300">
                            {battle.topic || 'No topic submitted yet'}
                        </span>
                        {catLabel && <span className="text-zinc-500">· {catLabel}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
                        <span>
                            {activeSeason?.flowVersion === 2 ? 'Challenger' : 'Picker'}:{' '}
                            {battle.topicPicker?.displayName ?? 'TBD'}
                        </span>
                        <span>
                            {activeSeason?.flowVersion === 2 ? 'Judge' : 'Judges'}:{' '}
                            {activeSeason?.flowVersion === 2
                                ? battle.isAssignedJudge
                                    ? 'You (Anonymous Judge)'
                                    : battle.judges.length > 0 && isAdmin
                                    ? battle.judges.map((j) => j.name).join(', ')
                                    : 'Anonymous Judge'
                                : battle.judges.map((j) => j.name).join(', ') || 'TBD'}
                        </span>
                        {activeSeason?.flowVersion === 2 && battle.matchTier && (
                            <span className="text-emerald-400/90">
                                {getMatchTierLabel(battle.matchTier)}:{' '}
                                {battle.matchedSubNicheId
                                    ? getSubNicheLabel(battle.matchedSubNicheId)
                                    : getFocusLabel(battle.matchedFocusId)}
                            </span>
                        )}
                        {battle.scheduledAt && (
                            <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {new Date(battle.scheduledAt).toLocaleDateString()}
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 w-full sm:w-auto border-t border-white/5 pt-2.5 sm:border-0 sm:pt-0">
                    {battle.status === 'completed' && (
                        <div className="text-right text-xs tabular-nums">
                            <div className="font-semibold text-white">
                                {battle.memberAAvgScore?.toFixed(1)} – {battle.memberBAvgScore?.toFixed(1)}
                            </div>
                            <div className={battle.winnerMemberId ? 'text-emerald-400' : 'text-zinc-400'}>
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
                        <div className="text-right text-xs">
                            <div className="text-red-300">
                                {getParticipantName(
                                    battle.forfeitedByMemberId,
                                    battle.memberAId,
                                    battle.memberBId,
                                    battle.memberA?.displayName ?? 'Member A',
                                    battle.memberB?.displayName ?? 'Member B'
                                )}{' '}
                                forfeited
                            </div>
                            <div className="text-emerald-400">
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
                    <Badge variant="outline" className={display.badgeClass}>
                        {display.label}
                    </Badge>
                    <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-zinc-300 transition-colors" />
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
    }, [selectedBattle?.id, selectedBattle?.sessionUrl]);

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
                <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />

                {/* Season Header */}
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

                    <div className="flex flex-wrap items-center gap-2">
                        {(currentUser || myPendingInvites.length > 0) && (
                            <OmsV2GuideButton onClick={() => setGuideOpen(true)} />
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

                {activeSeason?.isClosedTest && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                        <strong className="font-semibold text-amber-300">Closed Testing Mode:</strong>{' '}
                        This season is hidden from the public leaderboard and non-tester members. Outbound emails are suppressed while testing.
                    </div>
                )}

                {/* Season Phase Stepper & KPI Strip */}
                {activeSeason && (
                    <section className="space-y-4">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-primary/25 bg-black p-2">
                            {[
                                { step: 1, label: 'Roster' },
                                { step: 2, label: 'Random Draw' },
                                { step: 3, label: 'Battles & Judging' },
                                { step: 4, label: 'Finale & Awards' },
                            ].map((item) => {
                                const done = seasonPhase > item.step;
                                const active = seasonPhase === item.step;
                                return (
                                    <div
                                        key={item.step}
                                        className={`rounded-lg px-3 py-2 text-xs flex items-center gap-2 ${
                                            active
                                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium'
                                                : done
                                                ? 'text-zinc-300 bg-black'
                                                : 'text-zinc-500'
                                        }`}
                                    >
                                        <span
                                            className={`h-5 w-5 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 ${
                                                active || done
                                                    ? 'bg-emerald-500 text-black'
                                                    : 'bg-zinc-800 text-zinc-400'
                                            }`}
                                        >
                                            {item.step}
                                        </span>
                                        <span className="truncate">{item.label}</span>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Roster</span>
                                    <Users className="h-3.5 w-3.5 text-emerald-400" />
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

                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Battles Progress</span>
                                    <Swords className="h-3.5 w-3.5 text-emerald-400" />
                                </div>
                                <div className="text-lg sm:text-2xl font-bold tabular-nums text-white">
                                    {seasonStats.completedBattles}
                                    <span className="text-sm font-normal text-zinc-500">
                                        {' '}
                                        / {seasonStats.totalBattles}
                                    </span>
                                </div>
                                <p className="text-[11px] text-zinc-500">
                                    {seasonStats.totalBattles - seasonStats.completedBattles} remaining
                                </p>
                            </div>

                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Your XP &amp; Rank</span>
                                    <Award className="h-3.5 w-3.5 text-emerald-400" />
                                </div>
                                <div className="text-lg sm:text-2xl font-bold tabular-nums text-white">
                                    {currentUser ? `${currentUser.xpBalance.toLocaleString()} XP` : 'Guest'}
                                </div>
                                <p className="text-[11px] text-zinc-500">
                                    {seasonStats.myRank
                                        ? `Rank #${seasonStats.myRank} in season · includes carry-over`
                                        : 'Balance includes carry-over XP'}
                                </p>
                            </div>

                            <div className="rounded-xl border border-primary/25 bg-black p-3 sm:p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Category Diversity</span>
                                    <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                                </div>
                                <div className="text-lg sm:text-2xl font-bold tabular-nums text-white">
                                    {seasonStats.myCategoriesCount}
                                    <span className="text-sm font-normal text-zinc-500"> / 3</span>
                                </div>
                                <p className="text-[11px] text-zinc-500">Minimum 3 headings per season</p>
                            </div>
                        </div>
                    </section>
                )}

                {loading && !data ? (
                    <EvergreenersLoader />
                ) : accessError === 'unauthenticated' ? (
                    <div className="grid gap-8 lg:grid-cols-12 items-start pt-2">
                        <div className="lg:col-span-7 space-y-6">
                            <div className="space-y-3">
                                <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-white leading-tight">
                                    A private circle for sharp arguments and honest craft.
                                </h2>
                                <p className="text-base text-zinc-300 leading-relaxed max-w-2xl">
                                    Open Minds Society is a closed learning and challenge circle hosted under Evergreeners. Members compete in judged battles across six disciplines, record end-of-season episodes, and earn carry-over OMS XP.
                                </p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {[
                                    { title: '1. Locked Roster & Draw', desc: 'Admins lock the circle and draw randomized opponents, judges, and topic pickers.' },
                                    { title: '2. Topic & Preparation', desc: 'Topic pickers propose a question across six disciplines for judge approval.' },
                                    { title: '3. Independent Judging', desc: 'Two non-participating judges score each challenger out of 100 with feedback.' },
                                    { title: '4. Finale & Swag XP', desc: 'Pairs record end-of-season episodes and redeem carry-over XP for OMS swag.' },
                                ].map((step) => (
                                    <div key={step.title} className="rounded-xl border border-primary/25 bg-black p-4 space-y-1">
                                        <div className="text-sm font-bold text-white">{step.title}</div>
                                        <p className="text-xs text-zinc-400 leading-relaxed">{step.desc}</p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="lg:col-span-5 rounded-2xl border border-primary/25 bg-black p-7 space-y-5">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center">
                                    <Lock className="h-5 w-5 text-primary" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold text-white">Member Sign In</h3>
                                    <p className="text-xs text-zinc-400">Use your existing Evergreeners account</p>
                                </div>
                            </div>
                            <p className="text-sm text-zinc-300 leading-relaxed">
                                There is no separate OMS signup. Sign in with your Evergreeners account to view your fixtures, judge assigned battles, or accept an email invitation.
                            </p>
                            <div className="flex flex-wrap items-center gap-3">
                                <Link to={`/login?redirect=${encodeURIComponent('/oms')}`}>
                                    <Button className="font-semibold">
                                        Sign In with Evergreeners
                                    </Button>
                                </Link>
                                <Link to={getOmsRoutePath('/oms')}>
                                    <Button variant="outline" className="border-primary/25 font-semibold">
                                        About OMS
                                    </Button>
                                </Link>
                            </div>
                        </div>
                    </div>
                ) : accessError === 'forbidden' ? (
                    <div className="rounded-2xl border border-amber-500/30 bg-black p-8 sm:p-10 space-y-4">
                        <div className="flex items-center gap-3">
                            <Shield className="h-7 w-7 text-amber-400 shrink-0" />
                            <div>
                                <h2 className="text-xl font-bold text-white">Invite-Only Circle</h2>
                                <p className="text-sm text-zinc-400">
                                    Your Evergreeners account is signed in, but an OMS admin must invite or assign you to a Season before you can view fixtures or swag.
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
                                    Accept OMS Invite & Link Account
                                </Button>
                            </div>
                        )}
                    </div>
                ) : (
                    <Tabs defaultValue="workspace" className="space-y-6">
                        <TabsList className="bg-black border border-primary/25 p-1 h-auto flex w-full overflow-x-auto justify-start sm:inline-flex sm:w-auto gap-1">
                            <TabsTrigger
                                value="workspace"
                                className="shrink-0 whitespace-nowrap text-xs sm:text-sm px-3 py-1.5 gap-1.5 data-[state=active]:border data-[state=active]:border-primary/60 data-[state=active]:bg-primary/10 data-[state=active]:text-white"
                            >
                                My Workspace
                                {actionQueue.length > 0 && (
                                    <span className="ml-1 rounded-full bg-primary px-1.5 py-0.2 text-[10px] font-bold text-primary-foreground">
                                        {actionQueue.length}
                                    </span>
                                )}
                            </TabsTrigger>
                            <TabsTrigger
                                value="fixtures"
                                className="shrink-0 whitespace-nowrap text-xs sm:text-sm px-3 py-1.5 data-[state=active]:border data-[state=active]:border-primary/60 data-[state=active]:bg-primary/10 data-[state=active]:text-white"
                            >
                                All Fixtures ({data?.battles.length ?? 0})
                            </TabsTrigger>
                            {activeSeason?.flowVersion === 2 && (
                                <>
                                    <TabsTrigger
                                        value="sessions"
                                        className="shrink-0 whitespace-nowrap text-xs sm:text-sm px-3 py-1.5 data-[state=active]:border data-[state=active]:border-primary/60 data-[state=active]:bg-primary/10 data-[state=active]:text-white"
                                    >
                                        Open Sessions
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="dialogues"
                                        className="shrink-0 whitespace-nowrap text-xs sm:text-sm px-3 py-1.5 data-[state=active]:border data-[state=active]:border-primary/60 data-[state=active]:bg-primary/10 data-[state=active]:text-white"
                                    >
                                        Open Dialogues
                                    </TabsTrigger>
                                </>
                            )}
                            <TabsTrigger
                                value="tree"
                                className="shrink-0 whitespace-nowrap text-xs sm:text-sm px-3 py-1.5 data-[state=active]:border data-[state=active]:border-primary/60 data-[state=active]:bg-primary/10 data-[state=active]:text-white"
                            >
                                Season Tree
                            </TabsTrigger>
                            <TabsTrigger
                                value="standings"
                                className="shrink-0 whitespace-nowrap text-xs sm:text-sm px-3 py-1.5 data-[state=active]:border data-[state=active]:border-primary/60 data-[state=active]:bg-primary/10 data-[state=active]:text-white"
                            >
                                Standings & Finale
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="workspace" className="space-y-6">
                            {activeSeason && activeSeason.flowVersion === 2 && currentUser && (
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
                                                <Clock className="h-4 w-4" />
                                                <span>Needs Your Action ({actionQueue.length})</span>
                                            </div>
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                {actionQueue.map(({ battle, actionLabel }) => (
                                                    <button
                                                        key={battle.id}
                                                        type="button"
                                                        onClick={() => openBattleModal(battle)}
                                                        className="flex items-center justify-between rounded-lg border border-emerald-500/20 bg-black px-4 py-3 text-left hover:border-emerald-500/50 transition-colors"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="text-sm font-medium text-white truncate">
                                                                {battle.memberA?.displayName} vs {battle.memberB?.displayName}
                                                            </div>
                                                            <div className="text-xs text-zinc-400 truncate">
                                                                {battle.topic || 'Topic not set yet'}
                                                            </div>
                                                        </div>
                                                        <Badge className="bg-emerald-500 text-black hover:bg-emerald-400 shrink-0 ml-2">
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
                                                <Swords className="h-4 w-4 text-emerald-400" />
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
                                                <Gavel className="h-4 w-4 text-emerald-400" />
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

                                    <OmsXpHistory
                                        data={xpData}
                                        loading={xpLoading}
                                        error={xpError}
                                        onRetry={loadXp}
                                        battles={data?.battles ?? []}
                                        episodes={data?.episodes ?? []}
                                        onOpenBattle={openBattleModal}
                                    />
                                </>
                            )}
                        </TabsContent>

                        <TabsContent value="fixtures" className="space-y-4">
                            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
                                <div className="relative flex-1 max-w-sm">
                                    <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <Input
                                        placeholder="Filter by member, topic, or category..."
                                        value={fixtureSearch}
                                        onChange={(e) => setFixtureSearch(e.target.value)}
                                        className="pl-9 bg-black border-primary/25"
                                    />
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <Filter className="h-3.5 w-3.5 text-zinc-500" />
                                    {(
                                        [
                                            ['all', 'All'],
                                            ['pending_topic', 'Awaiting Topic'],
                                            ['topic_submitted', 'Needs Approval'],
                                            ['topic_approved', 'Ready'],
                                            ['completed', 'Completed'],
                                            ['forfeit', 'Forfeit'],
                                        ] as const
                                    ).map(([val, label]) => (
                                        <Button
                                            key={val}
                                            size="sm"
                                            variant={statusFilter === val ? 'default' : 'outline'}
                                            onClick={() => setStatusFilter(val)}
                                            className={
                                                statusFilter === val
                                                    ? 'bg-emerald-500 text-black hover:bg-emerald-400 h-8 text-xs'
                                                    : 'border-primary/25 bg-black text-zinc-300 h-8 text-xs'
                                            }
                                        >
                                            {label}
                                        </Button>
                                    ))}
                                </div>
                            </div>

                            {filteredBattles.length === 0 ? (
                                <div className="rounded-xl border border-primary/25 bg-black p-10 text-center text-sm text-zinc-500">
                                    No fixtures match your filter.
                                </div>
                            ) : (
                                <div className="space-y-2.5">{filteredBattles.map(renderFixtureRow)}</div>
                            )}
                        </TabsContent>

                        <TabsContent value="tree" className="space-y-6">
                            {data && (
                                <OmsSeasonTree
                                    data={data}
                                    onSelectBattle={(id) => setSelectedBattleId(id)}
                                />
                            )}
                        </TabsContent>

                        {activeSeason?.flowVersion === 2 && (
                            <>
                                <TabsContent value="sessions" className="space-y-6">
                                    <OmsOpenSessionsPanel
                                        seasonId={activeSeason.id}
                                        sessions={data?.openSessions ?? []}
                                        members={data?.members ?? []}
                                        currentMemberId={currentUser?.memberId ?? null}
                                        isAdmin={isAdmin}
                                        isClosedTest={Boolean(activeSeason.isClosedTest)}
                                        onRefresh={() => void loadSeason(activeSeason.id, true)}
                                    />
                                </TabsContent>
                                <TabsContent value="dialogues" className="space-y-6">
                                    <OmsOpenDialoguesPanel
                                        seasonId={activeSeason.id}
                                        dialogues={data?.openDialogues ?? []}
                                        currentMemberId={currentUser?.memberId ?? null}
                                        isAdmin={isAdmin}
                                        onRefresh={() => void loadSeason(activeSeason.id, true)}
                                    />
                                </TabsContent>
                            </>
                        )}

                        <TabsContent value="standings" className="space-y-6">
                            {isSeasonCompleted && data?.awards && (
                                <section className="rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-zinc-950 to-emerald-500/5 p-5 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <Crown className="h-5 w-5 text-amber-400" />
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
                                                <Trophy className="h-4 w-4" />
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
                                                <Award className="h-4 w-4 text-zinc-300" />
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
                                                <Award className="h-4 w-4 text-orange-300" />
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
                                                <Gavel className="h-4 w-4" />
                                            </div>
                                            <div className="text-base font-semibold text-white truncate">
                                                {data.awards.bestJudge?.name ?? 'No judge scores recorded'}
                                            </div>
                                            {data.awards.bestJudge && (
                                                <div className="text-xs text-zinc-400 tabular-nums">
                                                    {data.awards.bestJudge.judgedCount} battles judged
                                                </div>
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

                            <section className="rounded-xl border border-primary/25 bg-black overflow-hidden">
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-primary/25 px-5 py-4">
                                    <div className="flex items-center gap-2">
                                        <Trophy className="h-4 w-4 text-emerald-400" />
                                        <h2 className="font-semibold text-white">XP Leaderboard</h2>
                                    </div>
                                    <span className="text-xs text-zinc-500 line-clamp-2 sm:line-clamp-none">
                                        {activeSeason?.flowVersion === 2
                                            ? 'Battles: +100 winner-takes-all · Open Session: 0–20/member (48h) · Dialogue: +100 each · Judge bonus paid at Season end'
                                            : 'Finish +40 · Win +100 · Judge +30 · Episode +50 · totals carry over'}
                                    </span>
                                </div>
                                {data?.prizesFinalized === false && (
                                    <div className="border-b border-amber-500/25 bg-amber-500/10 px-5 py-2.5 text-xs text-amber-200">
                                        <strong className="text-amber-300">Prizes yet to be finalized</strong>{' '}
                                        — rewards run by final position; tied members receive the same prize.
                                    </div>
                                )}
                                {/* Mobile Leaderboard Cards */}
                                <div className="sm:hidden divide-y divide-zinc-800/70">
                                    {(data?.leaderboard ?? []).map((row, idx) => {
                                        const rank = row.rank ?? idx + 1;
                                        return (
                                            <div key={row.userId} className="p-3.5 space-y-2.5">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="font-mono text-xs text-primary font-semibold">
                                                                #{rank}
                                                            </span>
                                                            {row.tied ? (
                                                                <span className="text-[10px] text-amber-300 font-medium">
                                                                    Tied
                                                                </span>
                                                            ) : null}
                                                            <span className="font-semibold text-white text-sm truncate">
                                                                {row.name}
                                                            </span>
                                                        </div>
                                                        <div className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                                                            {activeSeason?.flowVersion === 2
                                                                ? `Battles ${(row.battleXp ?? 0).toLocaleString()} · Session ${(row.openSessionXp ?? 0).toLocaleString()} · Dialogue ${(row.openDialogueXp ?? 0).toLocaleString()}`
                                                                : `${row.wins}W · ${row.battlesCompleted}B · ${row.judgedCount}J`}
                                                        </div>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <div className="text-sm font-bold text-emerald-400 tabular-nums">
                                                            {row.totalXp.toLocaleString()} XP
                                                        </div>
                                                        <div className="text-[10px] text-zinc-500 tabular-nums">
                                                            {(row.seasonXp ?? row.totalXp).toLocaleString()} this season
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-[11px] text-zinc-400 truncate">
                                                        {activeSeason?.flowVersion === 2
                                                            ? getClientPrizeBracketForRank(rank)
                                                            : `${row.categoriesCovered.length}/3 categories`}
                                                    </span>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 text-xs border-primary/30 shrink-0"
                                                        onClick={() => setBreakdownRow(row)}
                                                    >
                                                        Breakdown
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="hidden sm:block overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead className="border-b border-primary/25 text-xs uppercase text-zinc-500">
                                            <tr>
                                                <th className="px-5 py-3">Pos</th>
                                                <th className="px-5 py-3">Member</th>
                                                <th className="px-5 py-3">Points</th>
                                                {activeSeason?.flowVersion === 2 ? (
                                                    <>
                                                        <th className="px-5 py-3">Battles</th>
                                                        <th className="px-5 py-3">Session</th>
                                                        <th className="px-5 py-3">Dialogue</th>
                                                        <th className="px-5 py-3">Prize Tier</th>
                                                    </>
                                                ) : (
                                                    <>
                                                        <th className="px-5 py-3">Wins</th>
                                                        <th className="px-5 py-3">Battles</th>
                                                        <th className="px-5 py-3">Judged</th>
                                                        <th className="px-5 py-3">Categories</th>
                                                    </>
                                                )}
                                                <th className="px-5 py-3 text-right">Details</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-800/70">
                                            {(data?.leaderboard ?? []).map((row, idx) => {
                                                const rank = row.rank ?? idx + 1;
                                                return (
                                                    <tr key={row.userId} className="hover:bg-black">
                                                        <td className="px-5 py-3 font-mono text-zinc-300 whitespace-nowrap">
                                                            #{rank}
                                                            {row.tied ? (
                                                                <span className="ml-1.5 text-[10px] text-amber-300">
                                                                    Tied
                                                                </span>
                                                            ) : null}
                                                        </td>
                                                        <td className="px-5 py-3 font-medium text-white">
                                                            {row.name}
                                                        </td>
                                                        <td className="px-5 py-3 font-semibold text-emerald-400 tabular-nums">
                                                            <div>{row.totalXp.toLocaleString()}</div>
                                                            <div className="text-[11px] font-normal text-zinc-500">
                                                                {(row.seasonXp ?? row.totalXp).toLocaleString()} this season
                                                            </div>
                                                        </td>
                                                        {activeSeason?.flowVersion === 2 ? (
                                                            <>
                                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                                    {(row.battleXp ?? 0).toLocaleString()}
                                                                </td>
                                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                                    {(row.openSessionXp ?? 0).toLocaleString()}
                                                                </td>
                                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                                    {(row.openDialogueXp ?? 0).toLocaleString()}
                                                                </td>
                                                                <td className="px-5 py-3 text-xs text-zinc-300 whitespace-nowrap">
                                                                    {getClientPrizeBracketForRank(rank)}
                                                                </td>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                                    {row.wins}
                                                                </td>
                                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                                    {row.battlesCompleted}
                                                                </td>
                                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                                    {row.judgedCount}
                                                                </td>
                                                                <td className="px-5 py-3">
                                                                    <Badge
                                                                        variant="outline"
                                                                        className={
                                                                            row.categoriesCovered.length >= 3
                                                                                ? 'border-emerald-500/40 text-emerald-300'
                                                                                : 'border-primary/30 text-zinc-400'
                                                                        }
                                                                    >
                                                                        {row.categoriesCovered.length}/3
                                                                    </Badge>
                                                                </td>
                                                            </>
                                                        )}
                                                        <td className="px-5 py-3 text-right">
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-7 text-xs border-primary/30"
                                                                onClick={() => setBreakdownRow(row)}
                                                            >
                                                                Breakdown
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </section>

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
                                        <Sparkles className="h-4 w-4 text-emerald-400" />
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
                    </Tabs>
                )}
            </div>
             <Dialog
                open={selectedBattle !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedBattleId(null);
                }}
            >
                <DialogContent className="w-[calc(100vw-1.25rem)] bg-black border-primary/25 text-zinc-100 max-w-xl max-h-[88dvh] overflow-y-auto p-4 sm:p-6">
                    {selectedBattle && (
                        <>
                            <DialogHeader>
                                <div className="flex items-center gap-2">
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
                                <DialogTitle className="text-xl text-white pt-1">
                                    {selectedBattle.memberA?.displayName ?? 'Member A'} vs{' '}
                                    {selectedBattle.memberB?.displayName ?? 'Member B'}
                                </DialogTitle>
                                <DialogDescription className="text-zinc-400">
                                    Battle #{selectedBattle.id} ·{' '}
                                    {activeSeason?.flowVersion === 2 ? 'Challenger' : 'Topic Picker'}:{' '}
                                    {selectedBattle.topicPicker?.displayName ?? 'TBD'} ·{' '}
                                    {activeSeason?.flowVersion === 2 ? 'Judge' : 'Judges'}:{' '}
                                    {activeSeason?.flowVersion === 2
                                        ? selectedBattle.isAssignedJudge
                                            ? 'You (Anonymous Judge)'
                                            : selectedBattle.judges.length > 0 && isAdmin
                                            ? selectedBattle.judges.map((j) => j.name).join(', ')
                                            : 'Anonymous Judge'
                                        : selectedBattle.judges.map((j) => j.name).join(', ') || 'TBD'}
                                </DialogDescription>
                            </DialogHeader>

                            <div className="space-y-4 pt-2">
                                {selectedBattle.topic && (
                                    <div className="rounded-lg border border-primary/25 bg-black p-3 text-sm">
                                        <div className="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                                            Battle Topic
                                        </div>
                                        <div className="text-zinc-100">{selectedBattle.topic}</div>
                                    </div>
                                )}

                                {(selectedBattle.sessionUrl || modalIsParticipant || isAdmin) && (
                                    <div className="rounded-lg border border-primary/25 bg-zinc-950/70 p-3.5 space-y-2.5">
                                        <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                                            Live Session / Recording Link
                                        </div>
                                        {selectedBattle.sessionUrl && (
                                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                                <a
                                                    href={selectedBattle.sessionUrl}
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
                                                                setSessionLinkDraft(e.target.value)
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
                                )}

                                {selectedBattle.status === 'completed' && (
                                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5 space-y-2">
                                        <div className="flex items-center justify-between text-sm">
                                            <span>
                                                Average: <strong>{selectedBattle.memberA?.displayName}</strong>{' '}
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
                                            Judge scores submitted: {selectedBattle.scores.length}/2
                                        </div>
                                        {selectedBattle.scores.map((s) => (
                                            <div
                                                key={s.id}
                                                className="border-t border-primary/20 pt-2 text-xs text-zinc-400"
                                            >
                                                <span className="font-medium text-zinc-200">{s.judgeName}</span>{' '}
                                                ({s.memberAScore} / {s.memberBScore}): {s.feedback}
                                            </div>
                                        ))}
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
                                            <div className="flex items-center justify-between gap-2">
                                                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                                    Submit Topic & Category
                                                </h3>
                                                {topicGuardrail && (
                                                    <Badge
                                                        variant="outline"
                                                        className={
                                                            topicGuardrail.level === 'met'
                                                                ? 'border-emerald-500/40 text-emerald-300'
                                                                : topicGuardrail.level === 'critical'
                                                                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                                                                : 'border-primary/30 text-zinc-300'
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
                                                    <span>{topicGuardrail.warningMessage}</span>
                                                </div>
                                            )}

                                            {topicGuardrail && (
                                                <div className="space-y-1.5">
                                                    <div className="text-[11px] text-zinc-400">
                                                        Category coverage for{' '}
                                                        <strong className="text-zinc-200">
                                                            {selectedBattle.topicPicker?.displayName ??
                                                                'Topic Picker'}
                                                        </strong>{' '}
                                                        — click an uncovered heading (highlighted) to select:
                                                    </div>
                                                    <div className="grid gap-1.5 sm:grid-cols-2">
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
                                                                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                                                                        isSelected
                                                                            ? 'border-emerald-400 bg-emerald-500/20 text-white'
                                                                            : !isCovered
                                                                            ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-100 hover:border-emerald-400/60'
                                                                            : 'border-primary/25 bg-black text-zinc-500 hover:border-primary/30'
                                                                    }`}
                                                                >
                                                                    <span className="truncate">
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
                                                            Admin Closed-Test Override — submitting score on behalf of the assigned anonymous judge.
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
                                                            <Gavel className="h-3.5 w-3.5 mr-1.5" />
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

            <OmsEventBreakdownDialog
                open={breakdownRow !== null}
                onOpenChange={(open) => {
                    if (!open) setBreakdownRow(null);
                }}
                row={breakdownRow}
            />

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
        </div>
    );
}

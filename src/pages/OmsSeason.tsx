import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { OmsNav } from '@/components/oms/OmsNav';
import { OmsXpHistory } from '@/components/oms/OmsXpHistory';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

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
    const { data: authSession } = useSession();
    const [data, setData] = useState<OmsSeasonPayload | null>(null);
    const [accessError, setAccessError] = useState<'unauthenticated' | 'forbidden' | null>(null);
    const [selectedSeasonId, setSelectedSeasonId] = useState<number | undefined>(undefined);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [xpData, setXpData] = useState<OmsMyXpResponse | null>(null);
    const [xpLoading, setXpLoading] = useState(true);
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

    const loadSeason = useCallback(async (seasonId?: number) => {
        setLoading(true);
        setXpLoading(true);
        setXpError(false);
        try {
            const [seasonRes, xpRes] = await Promise.allSettled([
                omsApi.getSeason(seasonId),
                omsApi.getMyXp(),
            ]);

            if (seasonRes.status === 'rejected') {
                throw seasonRes.reason;
            }

            const payload = seasonRes.value;
            setData(payload);
            setAccessError(null);

            if (payload.currentUser) {
                if (xpRes.status === 'fulfilled') {
                    setXpData(xpRes.value);
                } else {
                    setXpData(null);
                    setXpError(true);
                }
            } else {
                setXpData(null);
            }
        } catch (err: any) {
            setData(null);
            setXpData(null);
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
            setXpLoading(false);
        }
    }, []);

    useEffect(() => {
        loadSeason(selectedSeasonId);
    }, [loadSeason, selectedSeasonId, authSession?.session?.token]);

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
        void loadOmsAdmins();
        omsApi
            .getHolidayMode()
            .then((res) => {
                setHolidayEnabled(res.holidayEnabled);
                setOmsHolidayEnabled(res.holidayEnabled);
            })
            .catch(() => {});
    }, [loadOmsAdmins]);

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
        return data.battles.filter((b) =>
            b.judges.some((j) => j.judgeMemberId === currentUser.memberId)
        );
    }, [data, currentUser?.memberId]);

    const actionQueue = useMemo(() => {
        if (!data || !currentUser?.memberId || isSeasonCompleted) return [];
        const items: Array<{ battle: OmsBattleInfo; actionLabel: string }> = [];
        for (const b of data.battles) {
            if (b.status === 'completed' || b.status === 'forfeit') continue;
            const isPicker = b.topicPickerId === currentUser.memberId;
            const isJudge = b.judges.some((j) => j.judgeMemberId === currentUser.memberId);
            const hasScored = b.scores.some((s) => s.judgeMemberId === currentUser.memberId);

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
                className="w-full text-left group rounded-xl border border-zinc-800/90 bg-zinc-950/70 hover:bg-zinc-900/70 hover:border-zinc-700 transition-colors p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                        <span>Picker: {battle.topicPicker?.displayName ?? 'TBD'}</span>
                        <span>Judges: {battle.judges.map((j) => j.name).join(', ') || 'TBD'}</span>
                        {battle.scheduledAt && (
                            <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {new Date(battle.scheduledAt).toLocaleDateString()}
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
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
            selectedBattle.judges.some((j) => j.judgeMemberId === currentUser?.memberId)
    );
    const myBattleScore =
        selectedBattle?.scores.find((s) => s.judgeMemberId === currentUser?.memberId) ?? null;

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
        <div className="font-oms min-h-screen bg-[#141413] text-[#F4F1EA]">
            <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 space-y-6">
                <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />

                {/* Season Header */}
                <header className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="font-serif text-3xl font-normal tracking-tight text-[#F4F1EA] sm:text-4xl">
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
                        </div>
                        <p className="text-sm text-zinc-400">
                            Organized fixtures, judging assignments, XP standings, and season episodes.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {data && data.seasons.length > 0 && (
                            <select
                                value={activeSeason?.id ?? ''}
                                onChange={(e) => setSelectedSeasonId(Number(e.target.value))}
                                aria-label="Select season"
                                className="h-9 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200"
                            >
                                {data.seasons.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} ({s.status})
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>
                </header>

                {/* Season Phase Stepper & KPI Strip */}
                {activeSeason && (
                    <section className="space-y-4">
                        <div className="grid grid-cols-4 gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-2">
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
                                                ? 'text-zinc-300 bg-zinc-900/60'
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

                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Roster</span>
                                    <Users className="h-3.5 w-3.5 text-emerald-400" />
                                </div>
                                <div className="text-2xl font-bold tabular-nums text-white">
                                    {data?.members.length ?? 0}
                                    <span className="text-sm font-normal text-zinc-500"> / 11</span>
                                </div>
                                <p className="text-[11px] text-zinc-500">
                                    {activeSeason.lockedAt ? 'Locked for season' : 'Open until lock'}
                                </p>
                            </div>

                            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Battles Progress</span>
                                    <Swords className="h-3.5 w-3.5 text-emerald-400" />
                                </div>
                                <div className="text-2xl font-bold tabular-nums text-white">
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

                            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Your XP Balance &amp; Rank</span>
                                    <Award className="h-3.5 w-3.5 text-emerald-400" />
                                </div>
                                <div className="text-2xl font-bold tabular-nums text-white">
                                    {currentUser ? `${currentUser.xpBalance.toLocaleString()} XP` : 'Guest'}
                                </div>
                                <p className="text-[11px] text-zinc-500">
                                    {seasonStats.myRank
                                        ? `Rank #${seasonStats.myRank} in season · includes carry-over`
                                        : 'Balance includes XP carried over from previous seasons'}
                                </p>
                            </div>

                            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-4 space-y-1">
                                <div className="flex items-center justify-between text-xs text-zinc-500">
                                    <span>Category Diversity</span>
                                    <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                                </div>
                                <div className="text-2xl font-bold tabular-nums text-white">
                                    {seasonStats.myCategoriesCount}
                                    <span className="text-sm font-normal text-zinc-500"> / 3</span>
                                </div>
                                <p className="text-[11px] text-zinc-500">Minimum 3 headings per season</p>
                            </div>
                        </div>
                    </section>
                )}

                {loading ? (
                    <div className="py-16 text-center text-sm text-zinc-500">Loading OMS Season...</div>
                ) : accessError === 'unauthenticated' ? (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-10 text-center space-y-4">
                        <Lock className="h-8 w-8 text-emerald-400 mx-auto" />
                        <div className="space-y-1">
                            <h2 className="text-lg font-semibold text-white">Sign in required</h2>
                            <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                Open Minds Society seasons are private to assigned circle members. Sign in with your Evergreeners account to continue.
                            </p>
                        </div>
                        <Link to="/login">
                            <Button className="bg-emerald-500 text-black hover:bg-emerald-400">
                                Sign In to Evergreeners
                            </Button>
                        </Link>
                    </div>
                ) : accessError === 'forbidden' ? (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-10 text-center space-y-4">
                        <Shield className="h-8 w-8 text-amber-400 mx-auto" />
                        <div className="space-y-1">
                            <h2 className="text-lg font-semibold text-white">OMS Access Restricted</h2>
                            <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                You are signed in to Evergreeners, but OMS is a closed circle. An admin must invite you or assign you to an OMS Season before you can view fixtures, standings, or rewards.
                            </p>
                        </div>
                        {myPendingInvites.length > 0 && (
                            <div className="pt-2 space-y-2">
                                <p className="text-xs text-emerald-300">
                                    You have a pending OMS invitation
                                    {myPendingInvites[0].seasonName
                                        ? ` for ${myPendingInvites[0].seasonName}`
                                        : ''}
                                    .
                                </p>
                                <Button
                                    disabled={busy}
                                    onClick={() => handleAcceptPendingInvite(myPendingInvites[0].id)}
                                    className="bg-emerald-500 text-black hover:bg-emerald-400"
                                >
                                    Accept OMS Invite & Link Account
                                </Button>
                            </div>
                        )}
                    </div>
                ) : (
                    <Tabs defaultValue="workspace" className="space-y-6">
                        <TabsList className="bg-zinc-900/90 border border-zinc-800 p-1 h-auto flex-wrap">
                            <TabsTrigger value="workspace" className="gap-1.5">
                                My Workspace
                                {actionQueue.length > 0 && (
                                    <span className="ml-1 rounded-full bg-emerald-500 px-1.5 py-0.2 text-[10px] font-bold text-black">
                                        {actionQueue.length}
                                    </span>
                                )}
                            </TabsTrigger>
                            <TabsTrigger value="fixtures">
                                All Fixtures ({data?.battles.length ?? 0})
                            </TabsTrigger>
                            <TabsTrigger value="standings">Standings & Finale</TabsTrigger>
                            {isAdmin && <TabsTrigger value="admin">Admin Control</TabsTrigger>}
                        </TabsList>

                        <TabsContent value="workspace" className="space-y-6">
                            {!currentUser ? (
                                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-8 text-center space-y-3">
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
                                                        className="flex items-center justify-between rounded-lg border border-emerald-500/20 bg-zinc-950/80 px-4 py-3 text-left hover:border-emerald-500/50 transition-colors"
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
                                                <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-6 text-sm text-zinc-500">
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
                                                <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-6 text-sm text-zinc-500">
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
                                        className="pl-9 bg-zinc-950 border-zinc-800"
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
                                                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 h-8 text-xs'
                                            }
                                        >
                                            {label}
                                        </Button>
                                    ))}
                                </div>
                            </div>

                            {filteredBattles.length === 0 ? (
                                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-10 text-center text-sm text-zinc-500">
                                    No fixtures match your filter.
                                </div>
                            ) : (
                                <div className="space-y-2.5">{filteredBattles.map(renderFixtureRow)}</div>
                            )}
                        </TabsContent>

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

                                        <div className="rounded-lg border border-zinc-700/80 bg-zinc-900/60 p-4 space-y-1">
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

                            <section className="rounded-xl border border-zinc-800 bg-zinc-950/70 overflow-hidden">
                                <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
                                    <div className="flex items-center gap-2">
                                        <Trophy className="h-4 w-4 text-emerald-400" />
                                        <h2 className="font-semibold text-white">XP Leaderboard</h2>
                                    </div>
                                    <span className="text-xs text-zinc-500">
                                        Finish +40 · Win +100 · Judge +30 · Episode +50 · totals carry over
                                    </span>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
                                            <tr>
                                                <th className="px-5 py-3">Rank</th>
                                                <th className="px-5 py-3">Member</th>
                                                <th className="px-5 py-3">XP Balance</th>
                                                <th className="px-5 py-3">Wins</th>
                                                <th className="px-5 py-3">Battles</th>
                                                <th className="px-5 py-3">Judged</th>
                                                <th className="px-5 py-3">Categories</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-800/70">
                                            {(data?.leaderboard ?? []).map((row, idx) => (
                                                <tr key={row.userId} className="hover:bg-zinc-900/40">
                                                    <td className="px-5 py-3 font-mono text-zinc-400">#{idx + 1}</td>
                                                    <td className="px-5 py-3 font-medium text-white">{row.name}</td>
                                                    <td className="px-5 py-3 font-semibold text-emerald-400 tabular-nums">
                                                        <div>{row.totalXp.toLocaleString()}</div>
                                                        <div className="text-[11px] font-normal text-zinc-500">
                                                            {(row.seasonXp ?? row.totalXp).toLocaleString()} this season
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3 text-zinc-300 tabular-nums">{row.wins}</td>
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
                                                                    : 'border-zinc-700 text-zinc-400'
                                                            }
                                                        >
                                                            {row.categoriesCovered.length}/3
                                                        </Badge>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </section>

                            <div className="grid gap-6 lg:grid-cols-2">
                                <section className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-5 space-y-3">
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
                                                    className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-1"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-medium text-white text-sm">{ep.title}</span>
                                                        <Badge variant="outline" className="border-zinc-700 text-zinc-300">
                                                            {ep.format}
                                                        </Badge>
                                                    </div>
                                                    {ep.recordingUrl && (
                                                        <a
                                                            href={ep.recordingUrl}
                                                            target="_blank"
                                                            rel="noreferrer"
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

                                <section className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-5 space-y-3">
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
                                                className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 px-3 py-2 text-xs text-zinc-300"
                                            >
                                                {cat.label}
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            </div>
                        </TabsContent>

                        {isAdmin && (
                            <TabsContent value="admin" className="space-y-6">
                                <div className="grid gap-6 lg:grid-cols-3">
                                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-5 space-y-3">
                                        <div className="flex items-center gap-2 font-semibold text-white">
                                            <Shield className="h-4 w-4 text-emerald-400" />
                                            <span>1. Season Setup</span>
                                        </div>
                                        <p className="text-xs text-zinc-400">
                                            Create a new season (S1, S2, S3, S4) in draft mode.
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <Input
                                                type="number"
                                                min={1}
                                                value={newSeasonNum}
                                                onChange={(e) => setNewSeasonNum(e.target.value)}
                                                className="w-24 bg-zinc-900 border-zinc-800"
                                            />
                                            <Button
                                                size="sm"
                                                disabled={busy}
                                                onClick={handleCreateSeason}
                                                className="bg-emerald-500 text-black hover:bg-emerald-400"
                                            >
                                                <Plus className="h-3.5 w-3.5 mr-1" />
                                                Create Season
                                            </Button>
                                        </div>
                                    </div>

                                    {activeSeason && (
                                        <div className="lg:col-span-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-5 space-y-4">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 font-semibold text-white">
                                                    <Users className="h-4 w-4 text-emerald-400" />
                                                    <span>2. Roster Slots ({data?.members.length ?? 0}/11)</span>
                                                </div>
                                                {!activeSeason.lockedAt && (
                                                    <Button
                                                        size="sm"
                                                        disabled={
                                                            busy ||
                                                            ((data?.members.length ?? 0) !== 11 &&
                                                                (data?.members.length ?? 0) !== 10)
                                                        }
                                                        onClick={handleLockAndDraw}
                                                        className="bg-amber-500 text-black hover:bg-amber-400"
                                                    >
                                                        <Lock className="h-3.5 w-3.5 mr-1.5" />
                                                        Lock Roster & Run Draw
                                                    </Button>
                                                )}
                                            </div>

                                            <div className="grid gap-2 sm:grid-cols-2">
                                                {Array.from({ length: 11 }, (_, idx) => {
                                                    const m = data?.members[idx];
                                                    return (
                                                        <div
                                                            key={m ? m.id : `empty-${idx}`}
                                                            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                                                                m
                                                                    ? 'border-zinc-800 bg-zinc-900/60 text-zinc-200'
                                                                    : 'border-dashed border-zinc-800/80 text-zinc-600'
                                                            }`}
                                                        >
                                                            <span className="truncate">
                                                                <span className="font-mono text-zinc-500 mr-2">
                                                                    {String(idx + 1).padStart(2, '0')}
                                                                </span>
                                                                {m
                                                                    ? `${m.displayName}${m.username ? ` (@${m.username})` : ''}`
                                                                    : 'Empty slot'}
                                                            </span>
                                                            {m && !activeSeason.lockedAt && (
                                                                <Button
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    disabled={busy}
                                                                    onClick={() => handleRemoveMember(m.userId)}
                                                                    className="h-6 w-6 text-red-400"
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {!activeSeason.lockedAt && (
                                                <div className="space-y-2 border-t border-zinc-800 pt-3">
                                                    <div className="flex gap-2">
                                                        <Input
                                                            placeholder="Search Evergreeners users by name, email, or username..."
                                                            value={userQuery}
                                                            onChange={(e) => setUserQuery(e.target.value)}
                                                            className="bg-zinc-900 border-zinc-800"
                                                        />
                                                        <Button
                                                            variant="outline"
                                                            onClick={handleSearchUsers}
                                                            className="border-zinc-800"
                                                        >
                                                            Search
                                                        </Button>
                                                    </div>
                                                    {searchResults.length > 0 && (
                                                        <div className="grid gap-1.5 max-h-48 overflow-y-auto">
                                                            {searchResults.map((u) => (
                                                                <div
                                                                    key={u.id}
                                                                    className="flex items-center justify-between rounded border border-zinc-800/70 px-3 py-1.5 text-xs"
                                                                >
                                                                    <span>
                                                                        {u.name} ({u.email})
                                                                    </span>
                                                                    <div className="flex items-center gap-1">
                                                                        <Button
                                                                            size="sm"
                                                                            variant="ghost"
                                                                            disabled={busy}
                                                                            onClick={() => handleAddMember(u.id)}
                                                                            className="h-7 text-emerald-400"
                                                                        >
                                                                            + Add
                                                                        </Button>
                                                                        <Button
                                                                            size="sm"
                                                                            variant="ghost"
                                                                            disabled={busy}
                                                                            onClick={() => handleSendInvite(u.id)}
                                                                            className="h-7 text-sky-400"
                                                                        >
                                                                            Invite
                                                                        </Button>
                                                                        <Button
                                                                            size="sm"
                                                                            variant="ghost"
                                                                            disabled={busy || omsAdmins.some((a) => a.userId === u.id)}
                                                                            onClick={() => handleGrantOmsAdmin(u.id)}
                                                                            className="h-7 text-zinc-300"
                                                                        >
                                                                            {omsAdmins.some((a) => a.userId === u.id) ? 'Admin' : '+ Admin'}
                                                                        </Button>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {activeSeason && (
                                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-5 space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 font-semibold text-white">
                                                <Mic className="h-4 w-4 text-emerald-400" />
                                                <span>3. Record Finale Episode (+50 XP each)</span>
                                            </div>
                                            {isSeasonCompleted && (
                                                <Badge
                                                    variant="outline"
                                                    className="border-zinc-700 text-zinc-400"
                                                >
                                                    Locked
                                                </Badge>
                                            )}
                                        </div>
                                        {isSeasonCompleted ? (
                                            <p className="text-xs text-zinc-500">
                                                This season is completed. Further episode recording is locked.
                                            </p>
                                        ) : (
                                            <>
                                                <div className="grid gap-2 sm:grid-cols-2">
                                                    <select
                                                        value={episodeForm.memberAId}
                                                        onChange={(e) =>
                                                            setEpisodeForm((p) => ({
                                                                ...p,
                                                                memberAId: e.target.value,
                                                            }))
                                                        }
                                                        className="h-10 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm"
                                                    >
                                                        <option value="">Select Member A</option>
                                                        {(data?.members ?? []).map((m) => (
                                                            <option key={m.id} value={m.id}>
                                                                {m.displayName}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <select
                                                        value={episodeForm.memberBId}
                                                        onChange={(e) =>
                                                            setEpisodeForm((p) => ({
                                                                ...p,
                                                                memberBId: e.target.value,
                                                            }))
                                                        }
                                                        className="h-10 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm"
                                                    >
                                                        <option value="">Select Member B</option>
                                                        {(data?.members ?? []).map((m) => (
                                                            <option key={m.id} value={m.id}>
                                                                {m.displayName}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="grid gap-2 sm:grid-cols-2">
                                                    <Input
                                                        placeholder="Episode title / shared topic"
                                                        value={episodeForm.title}
                                                        onChange={(e) =>
                                                            setEpisodeForm((p) => ({
                                                                ...p,
                                                                title: e.target.value,
                                                            }))
                                                        }
                                                        className="bg-zinc-900 border-zinc-800"
                                                    />
                                                    <select
                                                        value={episodeForm.format}
                                                        onChange={(e) =>
                                                            setEpisodeForm((p) => ({
                                                                ...p,
                                                                format: e.target.value as
                                                                    | 'debate'
                                                                    | 'podcast',
                                                            }))
                                                        }
                                                        className="h-10 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm"
                                                    >
                                                        <option value="podcast">Podcast</option>
                                                        <option value="debate">Debate</option>
                                                    </select>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    <Input
                                                        placeholder="Recording URL (optional link, http/https)"
                                                        value={episodeForm.recordingUrl}
                                                        onChange={(e) =>
                                                            setEpisodeForm((p) => ({
                                                                ...p,
                                                                recordingUrl: e.target.value,
                                                            }))
                                                        }
                                                        className="bg-zinc-900 border-zinc-800 flex-1 min-w-[220px]"
                                                    />
                                                    <Button
                                                        size="sm"
                                                        disabled={busy}
                                                        onClick={handleRecordEpisode}
                                                        className="bg-emerald-500 text-black hover:bg-emerald-400"
                                                    >
                                                        Save Episode
                                                    </Button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                )}

                                {activeSeason && (
                                    <div className="rounded-xl border border-amber-500/30 bg-zinc-950/70 p-5 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 font-semibold text-white">
                                                <Flag className="h-4 w-4 text-amber-400" />
                                                <span>4. Complete Season &amp; Publish Awards</span>
                                            </div>
                                            {isSeasonCompleted && (
                                                <Badge
                                                    variant="outline"
                                                    className="border-amber-400/40 bg-amber-400/10 text-amber-300"
                                                >
                                                    Completed
                                                    {activeSeason.endsAt
                                                        ? ` · ${new Date(activeSeason.endsAt).toLocaleDateString()}`
                                                        : ''}
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-xs text-zinc-400">
                                            Finalizing {activeSeason.name} marks its status as completed, locks further battle scoring and episode recording, and displays the Awards Summary in Standings &amp; Finale.
                                        </p>
                                        {isSeasonCompleted ? (
                                            <p className="text-xs text-emerald-400">
                                                {activeSeason.name} is finalized and locked.
                                            </p>
                                        ) : !confirmCompleteSeason ? (
                                            <Button
                                                size="sm"
                                                disabled={busy || !activeSeason.lockedAt}
                                                onClick={() => setConfirmCompleteSeason(true)}
                                                className="bg-amber-500 text-black hover:bg-amber-400"
                                            >
                                                <Crown className="h-3.5 w-3.5 mr-1.5" />
                                                Admin: Complete Season
                                            </Button>
                                        ) : (
                                            <div className="space-y-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                                                <p className="text-xs text-amber-200">
                                                    Complete <strong>{activeSeason.name}</strong> now? This will lock further scoring, forfeits, topics, and finale episodes for this season ({seasonStats.completedBattles}/{seasonStats.totalBattles} battles finished).
                                                </p>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy}
                                                        onClick={() => setConfirmCompleteSeason(false)}
                                                        className="border-zinc-700 text-zinc-300"
                                                    >
                                                        Cancel
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        disabled={busy}
                                                        onClick={handleCompleteSeason}
                                                        className="bg-amber-500 text-black hover:bg-amber-400"
                                                    >
                                                        Confirm Complete Season
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
                                    <div>
                                        <h2 className="text-sm font-semibold text-white">OMS Admins</h2>
                                        <p className="text-xs text-zinc-400">
                                            OMS admins can manage seasons, rosters, invites, rewards, and promote other Evergreeners members to OMS admin.
                                        </p>
                                    </div>
                                    <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
                                        {omsAdmins.map((admin) => (
                                            <div key={admin.userId} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                                                <div>
                                                    <span className="font-medium text-zinc-100">{admin.name}</span>
                                                    <span className="ml-2 text-zinc-500">
                                                        {admin.username ? `@${admin.username}` : admin.email}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-300">
                                                        {admin.isGlobalAdmin ? 'Global Admin' : 'OMS Admin'}
                                                    </Badge>
                                                    {!admin.isGlobalAdmin && admin.userId !== currentUser?.id && (
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            disabled={busy}
                                                            onClick={() => handleRevokeOmsAdmin(admin.userId)}
                                                            className="h-7 px-2 text-red-400 hover:text-red-300"
                                                        >
                                                            Revoke
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
                                    <div>
                                        <h2 className="text-sm font-semibold text-white">Evergreeners Member Invites</h2>
                                        <p className="text-xs text-zinc-400">
                                            Email selected Evergreeners members to link their account to OMS. Accepting links their account automatically.
                                        </p>
                                    </div>
                                    {omsInvites.length === 0 ? (
                                        <p className="text-xs text-zinc-500">No invites sent yet. Search for an Evergreeners user above and click Invite.</p>
                                    ) : (
                                        <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
                                            {omsInvites.slice(0, 20).map((inv) => (
                                                <div key={inv.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                                                    <div>
                                                        <span className="font-medium text-zinc-100">{inv.userName}</span>
                                                        <span className="ml-2 text-zinc-500">{inv.email}</span>
                                                        {inv.seasonName && (
                                                            <span className="ml-2 text-zinc-400">· {inv.seasonName}</span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-300 capitalize">
                                                            {inv.status}
                                                        </Badge>
                                                        {inv.status === 'pending' && (
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                disabled={busy}
                                                                onClick={() => handleRevokeInvite(inv.id)}
                                                                className="h-7 px-2 text-red-400 hover:text-red-300"
                                                            >
                                                                Revoke
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 flex items-center justify-between gap-4">
                                    <div className="space-y-1">
                                        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                                            <Snowflake className="h-4 w-4 text-emerald-400" />
                                            Christmas &amp; Winter Effects
                                        </h2>
                                        <p className="text-xs text-zinc-400">
                                            Show falling snow and walking snowmen in the background on OMS pages during the holiday season.
                                        </p>
                                    </div>
                                    <Switch
                                        checked={holidayEnabled}
                                        onCheckedChange={handleToggleHoliday}
                                        aria-label="Toggle Christmas and winter effects"
                                    />
                                </div>
                            </TabsContent>
                        )}
                    </Tabs>
                )}
            </div>

            <Dialog
                open={selectedBattle !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedBattleId(null);
                }}
            >
                <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 max-w-xl max-h-[90vh] overflow-y-auto">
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
                                        <Badge variant="outline" className="border-zinc-700 text-zinc-300">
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
                                    Battle #{selectedBattle.id} · Topic Picker:{' '}
                                    {selectedBattle.topicPicker?.displayName ?? 'TBD'} · Judges:{' '}
                                    {selectedBattle.judges.map((j) => j.name).join(', ') || 'TBD'}
                                </DialogDescription>
                            </DialogHeader>

                            <div className="space-y-4 pt-2">
                                {selectedBattle.topic && (
                                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 text-sm">
                                        <div className="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                                            Battle Topic
                                        </div>
                                        <div className="text-zinc-100">{selectedBattle.topic}</div>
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
                                                className="border-t border-zinc-800/70 pt-2 text-xs text-zinc-400"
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
                                        <div className="space-y-3 border-t border-zinc-800 pt-3">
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
                                                                : 'border-zinc-700 text-zinc-300'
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
                                                                            : 'border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:border-zinc-700'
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
                                                className="bg-zinc-900 border-zinc-800"
                                            />
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                <select
                                                    value={topicForm.category}
                                                    onChange={(e) =>
                                                        setTopicForm((p) => ({ ...p, category: e.target.value }))
                                                    }
                                                    className="h-10 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-200"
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
                                                    className="bg-zinc-900 border-zinc-800 text-xs"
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
                                        <div className="space-y-3 border-t border-zinc-800 pt-3">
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

                                            {modalIsJudge && (
                                                <div className="space-y-2.5">
                                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                                        Judge Scoring (0–100)
                                                    </h3>
                                                    {selectedBattle.scores.length > 0 && (
                                                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-xs text-zinc-400">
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
                                                            className="bg-zinc-900 border-zinc-800"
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
                                                            className="bg-zinc-900 border-zinc-800"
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
                                                        className="bg-zinc-900 border-zinc-800 min-h-[80px]"
                                                    />
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Button
                                                            size="sm"
                                                            disabled={busy}
                                                            onClick={handleSubmitScore}
                                                            className="bg-emerald-500 text-black hover:bg-emerald-400"
                                                        >
                                                            <Gavel className="h-3.5 w-3.5 mr-1.5" />
                                                            {myBattleScore
                                                                ? 'Update Judge Score'
                                                                : 'Save Judge Score'}
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}

                                            {(modalIsJudge || isAdmin) && (
                                                <div className="space-y-2 border-t border-zinc-800/70 pt-2.5">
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
                                                                    className="border-zinc-700 text-zinc-300"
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
                                        <div className="space-y-2 border-t border-zinc-800 pt-3">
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
                                                    className="bg-zinc-900 border-zinc-800 w-auto text-xs"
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
                                                    className="border-zinc-700 text-zinc-200"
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
        </div>
    );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { omsKeys, useOmsRealtimeSync } from '@/lib/omsQuery';
import {
    Check,
    Crown,
    Flag,
    Lock,
    Mail,
    Mic,
    Plus,
    Search,
    Shield,
    Snowflake,
    Trash2,
    UserPlus,
    Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { OmsClosedTestCard } from '@/components/oms/OmsClosedTestCard';
import { OmsPositionPrizesAdmin } from '@/components/oms/OmsPositionPrizesAdmin';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import {
    OmsV2AnnouncementModal,
} from '@/components/oms/OmsV2AnnouncementModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useSession } from '@/lib/auth-client';
import {
    omsApi,
    type OmsAdminUserInfo,
    type OmsInviteDto,
    type OmsSeasonPayload,
    type OmsV2DrawPreviewResponse,
} from '@/lib/omsApi';
import { getFocusLabel, getMatchTierLabel, getSubNicheLabel } from '@/lib/omsNiches';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';
import { getMemberInviteStatusMap } from '@/lib/omsInviteStatus';
import { buildSeasonRosterEntries, type OmsRosterEntry } from '@/lib/omsRoster';
import { setCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

function getErrorMessage(err: unknown, fallback: string): string {
    return err instanceof Error && err.message ? err.message : fallback;
}

function formatUserMeta(user: { username: string | null; email?: string }): string {
    const parts: string[] = [];
    if (user.username) parts.push(`@${user.username}`);
    if (user.email) parts.push(user.email);
    return parts.join(' · ');
}

const ADMIN_SEASON_STORAGE_KEY = 'oms_admin_selected_season_id';

function readStoredAdminSeasonId(): number | undefined {
    try {
        const raw = window.sessionStorage.getItem(ADMIN_SEASON_STORAGE_KEY);
        const parsed = Number(raw);
        return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
    } catch {
        return undefined;
    }
}

function writeStoredAdminSeasonId(seasonId: number | undefined): void {
    try {
        if (seasonId === undefined) {
            window.sessionStorage.removeItem(ADMIN_SEASON_STORAGE_KEY);
        } else {
            window.sessionStorage.setItem(ADMIN_SEASON_STORAGE_KEY, String(seasonId));
        }
    } catch {
        // Ignore storage errors in private browsing modes
    }
}

export default function OmsAdmin() {
    const navigate = useNavigate();
    const { data: authSession, isPending: sessionPending } = useSession();
    const queryClient = useQueryClient();
    const [selectedSeasonId, setSelectedSeasonIdState] = useState<number | undefined>(() =>
        typeof window !== 'undefined' ? readStoredAdminSeasonId() : undefined
    );
    const setSelectedSeasonId = useCallback((next: number | undefined) => {
        setSelectedSeasonIdState(next);
        writeStoredAdminSeasonId(next);
    }, []);
    const cachedSeason = queryClient.getQueryData<OmsSeasonPayload>(omsKeys.season(selectedSeasonId));
    const [data, setData] = useState<OmsSeasonPayload | null>(() => cachedSeason ?? null);
    const [loading, setLoading] = useState(() => !cachedSeason);
    const [accessError, setAccessError] = useState<'unauthenticated' | 'forbidden' | null>(null);
    const [busy, setBusy] = useState(false);

    const [userQuery, setUserQuery] = useState('');
    const [allUsers, setAllUsers] = useState<
        Array<{ id: string; name: string; email?: string; username: string | null; image?: string | null }>
    >([]);
    const [searchingUsers, setSearchingUsers] = useState(false);
    const [rosterModalOpen, setRosterModalOpen] = useState(false);
    const [rosterModalQuery, setRosterModalQuery] = useState('');
    const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);
    const [confirmDeleteDraftOpen, setConfirmDeleteDraftOpen] = useState(false);
    const [selectedInviteUserIds, setSelectedInviteUserIds] = useState<string[]>([]);
    const [confirmBulkInviteOpen, setConfirmBulkInviteOpen] = useState(false);
    const [pendingAction, setPendingAction] = useState<{
        type: 'roster' | 'invite' | 'admin';
        user: { id: string; name: string; email?: string; username: string | null };
    } | null>(null);
    const [newSeasonNum, setNewSeasonNum] = useState('1');
    const [newSeasonFlowVersion, setNewSeasonFlowVersion] = useState<1 | 2>(2);
    const [newSeasonClosedTest, setNewSeasonClosedTest] = useState(false);
    const [guideOpen, setGuideOpen] = useState(false);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewAllowOverrides, setPreviewAllowOverrides] = useState(false);
    const [drawPreview, setDrawPreview] = useState<OmsV2DrawPreviewResponse | null>(null);
    const [confirmCompleteSeason, setConfirmCompleteSeason] = useState(false);
    const [omsAdmins, setOmsAdmins] = useState<OmsAdminUserInfo[]>([]);
    const [omsInvites, setOmsInvites] = useState<OmsInviteDto[]>([]);
    const [holidayEnabled, setHolidayEnabled] = useState(() => getOmsHolidayEnabled());
    const [episodeForm, setEpisodeForm] = useState({
        memberAId: '',
        memberBId: '',
        title: '',
        format: 'podcast' as 'debate' | 'podcast',
        recordingUrl: '',
    });

    const loadAll = useCallback(async (seasonId?: number, background = false) => {
        const existing = queryClient.getQueryData<OmsSeasonPayload>(omsKeys.season(seasonId));
        if (existing && !background) {
            setData(existing);
            setLoading(false);
        } else if (!existing) {
            setLoading(true);
        }
        try {
            const [seasonResult, adminsRes, invitesRes] = await Promise.all([
                omsApi.getSeason(seasonId).then(
                    (value) => ({ ok: true as const, value }),
                    (error: unknown) => ({ ok: false as const, error })
                ),
                omsApi.getAdmins().catch(() => null),
                omsApi.getInvites().catch(() => null),
            ]);

            if (!seasonResult.ok) {
                throw seasonResult.error;
            }
            const payload = seasonResult.value;
            setData(payload);
            queryClient.setQueryData(omsKeys.season(seasonId), payload);
            if (
                seasonId !== undefined &&
                payload.seasons.length > 0 &&
                !payload.seasons.some((s) => s.id === seasonId)
            ) {
                setSelectedSeasonId(undefined);
            }
            const adminFlag = Boolean(
                payload.currentUser?.isOmsAdmin || payload.currentUser?.role === 'admin'
            );
            if (!adminFlag) {
                setAccessError('forbidden');
                return;
            }
            setCachedOmsIdentity({
                xpBalance: payload.currentUser?.xpBalance ?? null,
                isAdmin: adminFlag,
            });
            setAccessError(null);
            if (adminsRes) {
                setOmsAdmins(adminsRes.admins);
                queryClient.setQueryData(omsKeys.admins(), adminsRes);
            }
            if (invitesRes) {
                setOmsInvites(invitesRes.invites);
                queryClient.setQueryData(omsKeys.invites(), invitesRes);
            }
            // Fetch holiday mode and full user directory on initial/explicit load only (not background SSE syncs)
            if (!background) {
                void omsApi
                    .getHolidayMode()
                    .then((res) => {
                        setHolidayEnabled(res.holidayEnabled);
                        setOmsHolidayEnabled(res.holidayEnabled);
                    })
                    .catch(() => {});
                void omsApi
                    .searchUsers('')
                    .then((res) => {
                        setAllUsers(res.users);
                    })
                    .catch(() => {});
            }
        } catch (err: unknown) {
            const status = (err as { status?: number })?.status;
            if (status === 401) {
                setAccessError('unauthenticated');
            } else if (status === 403) {
                setAccessError('forbidden');
            } else {
                toast.error(getErrorMessage(err, 'Failed to load OMS Admin'));
            }
        } finally {
            setLoading(false);
        }
    }, [queryClient, setSelectedSeasonId]);

    useEffect(() => {
        if (sessionPending) return;
        void loadAll(selectedSeasonId);
    }, [loadAll, selectedSeasonId, sessionPending, authSession?.session?.token]);

    const syncAdmin = useCallback(() => {
        void loadAll(selectedSeasonId, true);
    }, [loadAll, selectedSeasonId]);

    useOmsRealtimeSync(!accessError && Boolean(data), syncAdmin);

    // Keep the full Evergreeners user directory fresh when modal opens or query changes
    const refreshUsersDirectory = useCallback(async () => {
        setSearchingUsers(true);
        try {
            const res = await omsApi.searchUsers('');
            setAllUsers(res.users);
        } catch {
            // keep previously loaded directory
        } finally {
            setSearchingUsers(false);
        }
    }, []);

    useEffect(() => {
        if (rosterModalOpen && accessError === null && !loading) {
            void refreshUsersDirectory();
        }
    }, [rosterModalOpen, accessError, loading, refreshUsersDirectory]);

    useEffect(() => {
        const q = userQuery.trim();
        if (q.length < 2 || allUsers.length > 0 || accessError !== null) return;
        const timer = window.setTimeout(() => {
            setSearchingUsers(true);
            omsApi
                .searchUsers(q)
                .then((res) => {
                    if (res.users.length > 0) setAllUsers(res.users);
                })
                .catch(() => {})
                .finally(() => setSearchingUsers(false));
        }, 250);
        return () => window.clearTimeout(timer);
    }, [userQuery, allUsers.length, accessError]);

    const currentUser = data?.currentUser ?? null;
    const isAdmin = Boolean(currentUser?.isOmsAdmin || currentUser?.role === 'admin');
    const activeSeason = data?.activeSeason ?? null;
    const isSeasonCompleted = activeSeason?.status === 'completed';

    const rosterUserIds = useMemo(
        () => new Set((data?.members ?? []).map((m) => m.userId)),
        [data?.members]
    );

    const inviteStatusByUserId = useMemo(
        () => getMemberInviteStatusMap(omsInvites),
        [omsInvites]
    );

    const seasonRoster = useMemo(() => {
        if (!activeSeason) {
            return {
                entries: [] as OmsRosterEntry[],
                counts: {
                    total: 0,
                    enrolled: 0,
                    ready: 0,
                    needsNiches: 0,
                    pending: 0,
                    expired: 0,
                    acceptedNotEnrolled: 0,
                    revoked: 0,
                },
            };
        }
        return buildSeasonRosterEntries({
            seasonId: activeSeason.id,
            flowVersion: activeSeason.flowVersion,
            members: data?.members ?? [],
            invites: omsInvites,
            memberNichesByUserId: data?.memberNichesByUserId,
        });
    }, [activeSeason, data?.members, data?.memberNichesByUserId, omsInvites]);

    const selectedInviteSet = useMemo(
        () => new Set(selectedInviteUserIds),
        [selectedInviteUserIds]
    );

    const filterDirectory = useCallback(
        (query: string) => {
            const q = query.trim().toLowerCase();
            if (!q) return allUsers;
            return allUsers.filter((u) => {
                const haystack = `${u.name} ${u.username ?? ''} ${u.email ?? ''}`.toLowerCase();
                return haystack.includes(q);
            });
        },
        [allUsers]
    );

    const searchResults = useMemo(() => filterDirectory(userQuery), [filterDirectory, userQuery]);
    const modalUsers = useMemo(
        () => filterDirectory(rosterModalQuery),
        [filterDirectory, rosterModalQuery]
    );

    const eligibleSearchUsers = useMemo(
        () => searchResults.filter((u) => (inviteStatusByUserId.get(u.id) ?? 'none') === 'none'),
        [searchResults, inviteStatusByUserId]
    );

    const selectedInviteUsers = useMemo(
        () =>
            allUsers.filter(
                (u) =>
                    selectedInviteSet.has(u.id) &&
                    (inviteStatusByUserId.get(u.id) ?? 'none') === 'none'
            ),
        [allUsers, selectedInviteSet, inviteStatusByUserId]
    );

    const allVisibleEligibleSelected =
        eligibleSearchUsers.length > 0 &&
        eligibleSearchUsers.every((u) => selectedInviteSet.has(u.id));

    useEffect(() => {
        setSelectedInviteUserIds((prev) => {
            if (prev.length === 0) return prev;
            const validIds = new Set(allUsers.map((u) => u.id));
            const next = prev.filter(
                (id) => validIds.has(id) && (inviteStatusByUserId.get(id) ?? 'none') === 'none'
            );
            return next.length === prev.length ? prev : next;
        });
    }, [allUsers, inviteStatusByUserId]);

    const toggleInviteSelection = (userId: string) => {
        if ((inviteStatusByUserId.get(userId) ?? 'none') !== 'none') return;
        setSelectedInviteUserIds((prev) =>
            prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
        );
    };

    const handleToggleSelectAllVisible = () => {
        const visibleIds = eligibleSearchUsers.map((u) => u.id);
        if (visibleIds.length === 0) return;
        if (allVisibleEligibleSelected) {
            const visibleSet = new Set(visibleIds);
            setSelectedInviteUserIds((prev) => prev.filter((id) => !visibleSet.has(id)));
        } else {
            setSelectedInviteUserIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
        }
    };

    const handlePurgeMockData = async () => {
        setBusy(true);
        try {
            const res = await omsApi.purgeMockData({ resetAllSeasons: true });
            setConfirmPurgeOpen(false);
            setSelectedSeasonId(undefined);
            toast.success(
                `Purged ${res.purgedUsers} mock user(s) and reset ${res.purgedSeasons} season(s). Swags preserved.`
            );
            await loadAll(undefined);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Failed to purge mock data';
            toast.error(msg);
        } finally {
            setBusy(false);
        }
    };

    const handleConfirmPendingAction = async () => {
        if (!pendingAction) return;
        const { type, user } = pendingAction;
        setPendingAction(null);
        if (type === 'roster') {
            await handleAddMember(user.id);
        } else if (type === 'invite') {
            await handleSendInvite(user.id);
        } else if (type === 'admin') {
            await handleGrantOmsAdmin(user.id);
        }
    };

    const handleCreateSeason = async () => {
        const num = Number(newSeasonNum);
        if (!Number.isInteger(num) || num < 1) {
            toast.error('Season number must be a positive integer');
            return;
        }
        setBusy(true);
        try {
            const res = await omsApi.createSeason({
                number: num,
                name: `Season ${num}`,
                flowVersion: newSeasonFlowVersion,
                isClosedTest: newSeasonClosedTest,
            });
            toast.success(
                `Created ${res.season.name} (${newSeasonFlowVersion === 2 ? 'v2 Niche-Matched' : 'v1 Legacy'}${newSeasonClosedTest ? ' · Closed Test' : ''})`
            );
            setSelectedSeasonId(res.season.id);
            await loadAll(res.season.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to create season'));
        } finally {
            setBusy(false);
        }
    };

    const handleUpgradeSeasonToV2 = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.updateSeason(activeSeason.id, { flowVersion: 2 });
            toast.success(`${activeSeason.name} switched to OMS v2 (Niche-Matched 3-Stage Flow)`);
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to switch season to v2'));
        } finally {
            setBusy(false);
        }
    };

    const handleToggleClosedTest = async (enabled: boolean) => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.updateSeason(activeSeason.id, { isClosedTest: enabled });
            toast.success(
                enabled
                    ? `${activeSeason.name} is now in Closed Testing Mode.`
                    : `${activeSeason.name} switched to Live Mode.`
            );
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to update Closed Testing Mode'));
        } finally {
            setBusy(false);
        }
    };

    const handleAutofillClosedTestNiches = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            const res = await omsApi.autofillClosedTestNiches(activeSeason.id);
            toast.success(
                res.filledCount > 0
                    ? `Auto-filled test niches for ${res.filledCount} member${res.filledCount === 1 ? '' : 's'}.`
                    : 'All seated members already have niches.'
            );
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to auto-fill test niches'));
        } finally {
            setBusy(false);
        }
    };

    const handleSeedTestUsers = async () => {
        setBusy(true);
        try {
            const res = await omsApi.seedTestUsers(activeSeason?.id ?? null);
            toast.success(
                `Test users ready: ${res.createdCount} created, ${res.enrolledCount} added to ${activeSeason?.name ?? 'roster'}.`
            );
            await loadAll(activeSeason?.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to seed test users'));
        } finally {
            setBusy(false);
        }
    };

    const handleDeleteTestUsers = async () => {
        setBusy(true);
        try {
            const res = await omsApi.deleteTestUsers();
            toast.success(
                res.deletedCount > 0
                    ? `Deleted ${res.deletedCount} seeded test user${res.deletedCount === 1 ? '' : 's'}.`
                    : 'No seeded test users found.'
            );
            await loadAll(activeSeason?.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to delete test users'));
        } finally {
            setBusy(false);
        }
    };

    const handleResetClosedTest = async (opts: {
        keepRoster: boolean;
        keepNiches: boolean;
        exitClosedTest: boolean;
    }) => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.resetClosedTest(activeSeason.id, opts);
            toast.success(
                opts.exitClosedTest
                    ? `${activeSeason.name} test data wiped — season is now a clean Live Draft!`
                    : `${activeSeason.name} closed test reset to clean Draft.`
            );
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to reset closed test'));
        } finally {
            setBusy(false);
        }
    };

    const handleClearClosedTest = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            const res = await omsApi.clearClosedTest(activeSeason.id);
            setSelectedSeasonId(undefined);
            await queryClient.invalidateQueries({ queryKey: omsKeys.all });
            toast.success(
                `Cleared ${res.clearedSeasonName} and removed ${res.deletedInvitesCount} test invite${res.deletedInvitesCount === 1 ? '' : 's'}.`
            );
            await loadAll(undefined);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to clear closed testing environment'));
        } finally {
            setBusy(false);
        }
    };

    const handleDeleteDraftSeason = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            const res = await omsApi.deleteDraftSeason(activeSeason.id);
            setConfirmDeleteDraftOpen(false);
            const nextSeasonId = res.fallbackSeasonId ?? undefined;
            setSelectedSeasonId(nextSeasonId);
            await queryClient.invalidateQueries({ queryKey: omsKeys.all });
            if (res.fallbackSeasonName) {
                const movedParts: string[] = [];
                if ((res.movedMembersCount ?? 0) > 0) {
                    movedParts.push(
                        `${res.movedMembersCount} member${res.movedMembersCount === 1 ? '' : 's'}`
                    );
                }
                if ((res.reassignedInvitesCount ?? 0) > 0) {
                    movedParts.push(
                        `${res.reassignedInvitesCount} invite${res.reassignedInvitesCount === 1 ? '' : 's'}`
                    );
                }
                toast.success(
                    movedParts.length > 0
                        ? `Deleted ${res.deletedSeasonName} and moved ${movedParts.join(' & ')} to ${res.fallbackSeasonName}.`
                        : `Deleted draft ${res.deletedSeasonName}. Switched to ${res.fallbackSeasonName}.`
                );
            } else {
                toast.success(
                    `Deleted draft ${res.deletedSeasonName} and removed ${res.deletedInvitesCount} linked invite${res.deletedInvitesCount === 1 ? '' : 's'}.`
                );
            }
            await loadAll(nextSeasonId);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to delete draft season'));
        } finally {
            setBusy(false);
        }
    };

    const runDrawPreview = async (allowManualOverrides: boolean) => {
        if (!activeSeason) return;
        setPreviewLoading(true);
        try {
            const res = await omsApi.previewV2Draw(activeSeason.id, { allowManualOverrides });
            setDrawPreview(res);
            setPreviewOpen(true);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to preview niche draw'));
        } finally {
            setPreviewLoading(false);
        }
    };

    const handleAddMember = async (userId: string) => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.addMember(activeSeason.id, userId);
            toast.success('Member added to roster');
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to add member'));
        } finally {
            setBusy(false);
        }
    };

    const handleRemoveMember = async (userId: string) => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.removeMember(activeSeason.id, userId);
            toast.success('Member removed from roster');
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to remove member'));
        } finally {
            setBusy(false);
        }
    };

    const handleLockAndDraw = async (allowManualOverrides?: boolean) => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            const res = await omsApi.lockSeason(
                activeSeason.id,
                allowManualOverrides !== undefined ? { allowManualOverrides } : undefined
            );
            setPreviewOpen(false);
            toast.success(`Roster locked & ${res.pairingsCreated} battle fixtures drawn`);
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to lock & draw season'));
        } finally {
            setBusy(false);
        }
    };

    const handleCompleteSeason = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            await omsApi.completeSeason(activeSeason.id);
            toast.success(`${activeSeason.name} completed & awards finalized`);
            setConfirmCompleteSeason(false);
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to complete season'));
        } finally {
            setBusy(false);
        }
    };

    const handleRecordEpisode = async () => {
        if (!activeSeason) return;
        if (!episodeForm.memberAId || !episodeForm.memberBId || !episodeForm.title.trim()) {
            toast.error('Select both members and enter an episode title');
            return;
        }
        setBusy(true);
        try {
            await omsApi.recordEpisode(activeSeason.id, {
                memberAId: Number(episodeForm.memberAId),
                memberBId: Number(episodeForm.memberBId),
                title: episodeForm.title.trim(),
                format: episodeForm.format,
                recordingUrl: episodeForm.recordingUrl.trim() || undefined,
            });
            toast.success('Finale episode recorded (+50 XP each)');
            setEpisodeForm({
                memberAId: '',
                memberBId: '',
                title: '',
                format: 'podcast',
                recordingUrl: '',
            });
            await loadAll(activeSeason.id);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to record episode'));
        } finally {
            setBusy(false);
        }
    };

    const handleGrantOmsAdmin = async (userId: string) => {
        setBusy(true);
        try {
            await omsApi.addAdmin(userId);
            toast.success('OMS admin access granted');
            await loadAll(selectedSeasonId);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to grant OMS admin'));
        } finally {
            setBusy(false);
        }
    };

    const handleRevokeOmsAdmin = async (userId: string) => {
        setBusy(true);
        try {
            await omsApi.removeAdmin(userId);
            toast.success('OMS admin access revoked');
            await loadAll(selectedSeasonId);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to revoke OMS admin'));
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
            if (res.emailSuppressed) {
                await navigator.clipboard?.writeText(res.inviteUrl).catch(() => {});
                toast.success(
                    'Invite created — email suppressed in Closed Testing Mode (link copied).'
                );
            } else if (res.emailSent) {
                toast.success(`Invite emailed to ${res.invite.email}`);
            } else {
                await navigator.clipboard?.writeText(res.inviteUrl).catch(() => {});
                toast.success('Invite created (email delivery unavailable; link copied).');
            }
            setSelectedInviteUserIds((prev) => prev.filter((id) => id !== userId));
            await loadAll(selectedSeasonId);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to send invite'));
        } finally {
            setBusy(false);
        }
    };

    const handleSendBulkInvites = async () => {
        const userIds = selectedInviteUsers.map((u) => u.id);
        if (userIds.length === 0) return;
        setBusy(true);
        try {
            const seasonId =
                activeSeason && !activeSeason.lockedAt && activeSeason.status === 'draft'
                    ? activeSeason.id
                    : null;

            let totalSent = 0;
            let totalEmailFailed = 0;
            let totalEmailSuppressed = 0;
            let totalSkipped = 0;
            const CHUNK_SIZE = 50;

            for (let i = 0; i < userIds.length; i += CHUNK_SIZE) {
                const chunk = userIds.slice(i, i + CHUNK_SIZE);
                const res = await omsApi.createBulkInvites({ userIds: chunk, seasonId });
                totalSent += res.sent.length;
                totalEmailSuppressed += res.sent.filter((item) => item.emailSuppressed).length;
                totalEmailFailed += res.sent.filter(
                    (item) => !item.emailSent && !item.emailSuppressed
                ).length;
                totalSkipped += res.skipped.length;
            }

            setConfirmBulkInviteOpen(false);
            setSelectedInviteUserIds([]);

            if (totalSent > 0) {
                const details: string[] = [];
                if (totalEmailSuppressed > 0) {
                    details.push(`${totalEmailSuppressed} email(s) suppressed in Closed Testing`);
                }
                if (totalEmailFailed > 0) {
                    details.push(`${totalEmailFailed} email(s) failed to deliver`);
                }
                if (totalSkipped > 0) {
                    details.push(`${totalSkipped} skipped`);
                }
                toast.success(
                    `Sent ${totalSent} OMS invite${totalSent === 1 ? '' : 's'}${
                        details.length > 0 ? ` (${details.join(', ')})` : ''
                    }.`
                );
            } else if (totalSkipped > 0) {
                toast.info(`No new invites sent (${totalSkipped} already invited or ineligible).`);
            }

            await loadAll(selectedSeasonId);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to send bulk invites'));
        } finally {
            setBusy(false);
        }
    };

    const handleRevokeInvite = async (inviteId: number) => {
        setBusy(true);
        try {
            await omsApi.revokeInvite(inviteId);
            toast.success('Invite revoked');
            await loadAll(selectedSeasonId);
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, 'Failed to revoke invite'));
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
                    ? 'Christmas & winter effects enabled across OMS.'
                    : 'Christmas & winter effects turned off.'
            );
        } catch (err: unknown) {
            setHolidayEnabled(!checked);
            setOmsHolidayEnabled(!checked);
            toast.error(getErrorMessage(err, 'Failed to update holiday mode'));
        }
    };

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100 overflow-x-hidden">
            <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-8 sm:py-8 lg:px-10 space-y-6 sm:space-y-8 pb-28 md:pb-16">
                <OmsNav
                    xpBalance={currentUser?.xpBalance ?? null}
                    isAdmin={isAdmin}
                    onOpenGuide={isAdmin ? () => setGuideOpen(true) : undefined}
                />

                <header className="flex flex-col gap-4 border-b border-primary/25 pb-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                            OMS Admin
                        </h1>
                        <p className="text-sm font-medium text-zinc-400">
                            Manage seasons, rosters, Evergreeners member invites, OMS admins, and seasonal effects.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        {data && data.seasons.length > 0 && (
                            <select
                                aria-label="Select Season"
                                value={activeSeason?.id ?? ''}
                                onChange={(e) => setSelectedSeasonId(Number(e.target.value))}
                                className="h-10 w-full sm:w-auto rounded-lg border border-primary/25 bg-black px-3.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                                {data.seasons.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} ({s.status}){s.isClosedTest ? ' [Closed Test]' : ''}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>
                </header>

                {activeSeason?.isClosedTest && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                            <strong className="font-semibold text-amber-300">Closed Testing Mode:</strong>{' '}
                            {activeSeason.name} is hidden from the public leaderboard and non-tester members, outbound emails are suppressed, and you can reset cleanly anytime below.
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleSeedTestUsers()}
                                className="h-8 border-emerald-500/40 bg-black/60 text-emerald-300 hover:bg-emerald-500/15 hover:text-emerald-200 text-xs"
                            >
                                <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                                Seed 4 Test Users
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleDeleteTestUsers()}
                                className="h-8 border-red-500/40 bg-black/60 text-red-300 hover:bg-red-500/15 hover:text-red-200 text-xs"
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                                Delete Test Users
                            </Button>
                        </div>
                    </div>
                )}

                {loading ? (
                    <EvergreenersLoader label="Loading OMS Admin" />
                ) : accessError === 'unauthenticated' ? (
                    <div className="rounded-2xl border border-primary/25 bg-black p-10 text-center space-y-4">
                        <Lock className="h-8 w-8 text-emerald-400 mx-auto" />
                        <div className="space-y-1.5">
                            <h2 className="text-xl font-bold text-white">Sign in required</h2>
                            <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                Sign in with an OMS admin Evergreeners account to access admin controls.
                            </p>
                        </div>
                        <Link to={`/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms/admin'))}`}>
                            <Button className="font-semibold">
                                Sign In to Evergreeners
                            </Button>
                        </Link>
                    </div>
                ) : accessError === 'forbidden' ? (
                    <div className="rounded-2xl border border-amber-500/30 bg-black p-10 text-center space-y-3">
                        <Shield className="h-8 w-8 text-amber-400 mx-auto" />
                        <div className="space-y-1.5">
                            <h2 className="text-xl font-bold text-white">Admin Access Required</h2>
                            <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                Only OMS admins can view or manage this dashboard.
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-8">
                        {/* Row 1: Season Setup + Roster */}
                        <div className="grid gap-6 lg:grid-cols-3">
                            <section className="min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 space-y-4">
                                <div className="flex items-center gap-2.5">
                                    <Shield className="h-4 w-4 text-emerald-400" />
                                    <h2 className="text-base font-bold text-white">Create Season</h2>
                                </div>
                                <p className="text-sm text-zinc-400">
                                    Start a new season in draft mode. Only one season can be active at a time.
                                </p>
                                {(() => {
                                    const openSeason = (data?.seasons ?? []).find(
                                        (s) => s.status !== 'completed'
                                    );
                                    if (!openSeason) return null;
                                    return (
                                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                                            <strong className="font-semibold text-amber-100">
                                                {openSeason.name}
                                            </strong>{' '}
                                            ({openSeason.status}) is currently open. Complete or delete it before creating another season.
                                        </div>
                                    );
                                })()}
                                <div className="space-y-3">
                                    <select
                                        aria-label="Season Flow Version"
                                        value={String(newSeasonFlowVersion)}
                                        onChange={(e) =>
                                            setNewSeasonFlowVersion(Number(e.target.value) === 1 ? 1 : 2)
                                        }
                                        className="h-10 w-full rounded-lg border border-primary/25 bg-black px-3 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    >
                                        <option value="2">OMS v2 · Niche-Matched 3-Stage (Recommended)</option>
                                        <option value="1">OMS v1 · Legacy 10–11 Random Draw</option>
                                    </select>
                                    <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer select-none">
                                        <Checkbox
                                            checked={newSeasonClosedTest}
                                            onCheckedChange={(checked) =>
                                                setNewSeasonClosedTest(checked === true)
                                            }
                                            className="mt-0.5"
                                        />
                                        <span>
                                            Start in <strong className="text-amber-300">Closed Testing Mode</strong>{' '}
                                            (hidden from public, emails suppressed, resettable)
                                        </span>
                                    </label>
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <Input
                                            type="number"
                                            min={1}
                                            value={newSeasonNum}
                                            onChange={(e) => setNewSeasonNum(e.target.value)}
                                            className="w-24 h-10 bg-black border-primary/25 font-medium"
                                        />
                                        <Button
                                            disabled={
                                                busy ||
                                                Boolean(
                                                    (data?.seasons ?? []).some(
                                                        (s) => s.status !== 'completed'
                                                    )
                                                )
                                            }
                                            onClick={handleCreateSeason}
                                            className="h-10 font-semibold"
                                        >
                                            <Plus className="h-4 w-4 mr-1.5" />
                                            Create Season
                                        </Button>
                                    </div>
                                </div>
                            </section>

                            {activeSeason ? (
                                <section className="lg:col-span-2 min-w-0 overflow-hidden rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 space-y-5">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                                            <Users className="h-4 w-4 text-emerald-400 shrink-0" />
                                            <h2 className="text-base font-bold text-white">
                                                {activeSeason.name} Roster (
                                                {activeSeason.flowVersion === 2
                                                    ? `${seasonRoster.counts.enrolled} enrolled${
                                                          seasonRoster.counts.pending > 0
                                                              ? ` · ${seasonRoster.counts.pending} pending`
                                                              : ''
                                                      }${
                                                          seasonRoster.counts.acceptedNotEnrolled > 0
                                                              ? ` · ${seasonRoster.counts.acceptedNotEnrolled} accepted`
                                                              : ''
                                                      }`
                                                    : `${data?.members.length ?? 0}/11`}
                                                )
                                            </h2>
                                            <Badge
                                                variant="outline"
                                                className={
                                                    activeSeason.flowVersion === 2
                                                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs'
                                                        : 'border-zinc-600 text-zinc-400 text-xs'
                                                }
                                            >
                                                {activeSeason.flowVersion === 2
                                                    ? 'v2 Niche-Matched'
                                                    : 'v1 Legacy'}
                                            </Badge>
                                        </div>
                                        {!activeSeason.lockedAt ? (
                                            <div className="flex flex-wrap items-center gap-2">
                                                {activeSeason.status === 'draft' && (
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy}
                                                        onClick={() => setConfirmDeleteDraftOpen(true)}
                                                        className="h-9 border-red-500/40 text-red-300 hover:bg-red-500/10 font-semibold"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                                                        Delete Draft
                                                    </Button>
                                                )}
                                                {activeSeason.flowVersion !== 2 && (
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy}
                                                        onClick={handleUpgradeSeasonToV2}
                                                        className="h-9 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 font-semibold"
                                                    >
                                                        Switch to v2 Flow
                                                    </Button>
                                                )}
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={busy}
                                                    onClick={() => {
                                                        setRosterModalQuery('');
                                                        setRosterModalOpen(true);
                                                    }}
                                                    className="h-9 border-primary/25 bg-black text-white hover:bg-white/10 font-semibold"
                                                >
                                                    <UserPlus className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
                                                    Add Members ({allUsers.length})
                                                </Button>
                                                {activeSeason.flowVersion === 2 ? (
                                                    <Button
                                                        disabled={
                                                            busy ||
                                                            previewLoading ||
                                                            (data?.members.length ?? 0) < 2
                                                        }
                                                        onClick={() => {
                                                            setPreviewAllowOverrides(false);
                                                            void runDrawPreview(false);
                                                        }}
                                                        className="h-9 bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                                                    >
                                                        <Lock className="h-3.5 w-3.5 mr-1.5" />
                                                        {previewLoading
                                                            ? 'Generating...'
                                                            : 'Preview & Lock v2 Draw'}
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        disabled={
                                                            busy ||
                                                            ((data?.members.length ?? 0) !== 11 &&
                                                                (data?.members.length ?? 0) !== 10)
                                                        }
                                                        onClick={() => void handleLockAndDraw()}
                                                        className="h-9 bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                                                    >
                                                        <Lock className="h-3.5 w-3.5 mr-1.5" />
                                                        Lock Roster &amp; Run Draw
                                                    </Button>
                                                )}
                                            </div>
                                        ) : (
                                            <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                                                Roster Locked
                                            </Badge>
                                        )}
                                    </div>

                                    {seasonRoster.entries.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                            {activeSeason.flowVersion === 2 && seasonRoster.counts.ready > 0 && (
                                                <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
                                                    Ready: {seasonRoster.counts.ready}
                                                </Badge>
                                            )}
                                            {activeSeason.flowVersion === 2 && seasonRoster.counts.needsNiches > 0 && (
                                                <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-300">
                                                    Needs Niches: {seasonRoster.counts.needsNiches}
                                                </Badge>
                                            )}
                                            {seasonRoster.counts.pending > 0 && (
                                                <Badge variant="outline" className="border-sky-500/40 bg-sky-500/10 text-sky-300">
                                                    Invite Pending: {seasonRoster.counts.pending}
                                                </Badge>
                                            )}
                                            {seasonRoster.counts.acceptedNotEnrolled > 0 && (
                                                <Badge variant="outline" className="border-violet-500/40 bg-violet-500/10 text-violet-300">
                                                    Accepted (Not Enrolled): {seasonRoster.counts.acceptedNotEnrolled}
                                                </Badge>
                                            )}
                                            {seasonRoster.counts.expired > 0 && (
                                                <Badge variant="outline" className="border-orange-500/40 bg-orange-500/10 text-orange-300">
                                                    Expired: {seasonRoster.counts.expired}
                                                </Badge>
                                            )}
                                            {seasonRoster.counts.revoked > 0 && (
                                                <Badge variant="outline" className="border-red-500/30 bg-red-500/10 text-red-300">
                                                    Revoked: {seasonRoster.counts.revoked}
                                                </Badge>
                                            )}
                                        </div>
                                    )}

                                    {activeSeason.flowVersion === 2 ? (
                                        seasonRoster.entries.length === 0 ? (
                                            <p className="text-sm text-zinc-500">
                                                No members enrolled or invited yet. Click &ldquo;Add Members&rdquo; or send invites below to build a dynamic roster of any size.
                                            </p>
                                        ) : (
                                            <div className="grid gap-2.5 sm:grid-cols-2">
                                                {seasonRoster.entries.map((entry, idx) => {
                                                    const isEnrolled =
                                                        entry.situation === 'ready' ||
                                                        entry.situation === 'needs_niches' ||
                                                        entry.situation === 'enrolled';
                                                    const invitedDateLabel = entry.invitedAt
                                                        ? new Date(entry.invitedAt).toLocaleDateString()
                                                        : null;
                                                    const expiredDateLabel = entry.expiresAt
                                                        ? new Date(entry.expiresAt).toLocaleDateString()
                                                        : null;
                                                    const badgeConfig =
                                                        entry.situation === 'ready'
                                                            ? {
                                                                  label: 'Ready',
                                                                  cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
                                                                  detail: `${entry.nichesCount} niche${entry.nichesCount === 1 ? '' : 's'}${entry.primarySubNicheId ? ` · #1 ${getSubNicheLabel(entry.primarySubNicheId)}` : ''}`,
                                                                  detailCls: 'text-emerald-400',
                                                                  cardCls: 'border-primary/25 bg-black',
                                                              }
                                                            : entry.situation === 'needs_niches'
                                                            ? {
                                                                  label: 'Needs Niches',
                                                                  cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
                                                                  detail: "Enrolled · hasn't picked niches yet",
                                                                  detailCls: 'text-amber-400',
                                                                  cardCls: 'border-amber-500/30 bg-black',
                                                              }
                                                            : entry.situation === 'invite_pending'
                                                            ? {
                                                                  label: 'Invite Pending',
                                                                  cls: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
                                                                  detail: `${invitedDateLabel ? `Invited ${invitedDateLabel} · ` : ''}awaiting acceptance`,
                                                                  detailCls: 'text-sky-300/90',
                                                                  cardCls: 'border-dashed border-sky-500/35 bg-sky-500/[0.03]',
                                                              }
                                                            : entry.situation === 'accepted_not_enrolled'
                                                            ? {
                                                                  label: 'Accepted',
                                                                  cls: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
                                                                  detail: 'Accepted invite · not yet in roster',
                                                                  detailCls: 'text-violet-300/90',
                                                                  cardCls: 'border-dashed border-violet-500/35 bg-violet-500/[0.03]',
                                                              }
                                                            : entry.situation === 'invite_expired'
                                                            ? {
                                                                  label: 'Invite Expired',
                                                                  cls: 'border-orange-500/40 bg-orange-500/10 text-orange-300',
                                                                  detail: `${expiredDateLabel ? `Expired ${expiredDateLabel} · ` : ''}resend invite`,
                                                                  detailCls: 'text-orange-300/90',
                                                                  cardCls: 'border-dashed border-orange-500/35 bg-orange-500/[0.03]',
                                                              }
                                                            : {
                                                                  label: 'Revoked',
                                                                  cls: 'border-red-500/30 bg-red-500/10 text-red-300',
                                                                  detail: 'Invite revoked',
                                                                  detailCls: 'text-zinc-500',
                                                                  cardCls: 'border-dashed border-white/15 bg-black opacity-80',
                                                              };
                                                    const actionUser = {
                                                        id: entry.userId,
                                                        name: entry.displayName,
                                                        email: entry.email ?? undefined,
                                                        username: entry.username,
                                                    };
                                                    return (
                                                        <div
                                                            key={`${isEnrolled ? 'm' : 'i'}-${entry.userId}`}
                                                            className={`min-w-0 overflow-hidden flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm text-zinc-100 font-medium ${badgeConfig.cardCls}`}
                                                        >
                                                            <div className="min-w-0 flex-1 space-y-0.5">
                                                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                                                    <span className="truncate">
                                                                        <span className="text-zinc-500 mr-2 font-semibold">
                                                                            {idx + 1}.
                                                                        </span>
                                                                        {entry.displayName}
                                                                        {entry.username
                                                                            ? ` (@${entry.username})`
                                                                            : entry.email
                                                                            ? ` (${entry.email})`
                                                                            : ''}
                                                                    </span>
                                                                    <Badge
                                                                        variant="outline"
                                                                        className={`text-[10px] px-1.5 py-0 shrink-0 ${badgeConfig.cls}`}
                                                                    >
                                                                        {badgeConfig.label}
                                                                    </Badge>
                                                                </div>
                                                                <span
                                                                    className={`block truncate text-[11px] font-medium ${badgeConfig.detailCls}`}
                                                                >
                                                                    {badgeConfig.detail}
                                                                </span>
                                                            </div>
                                                            {!activeSeason.lockedAt && (
                                                                <div className="flex items-center gap-1 shrink-0">
                                                                    {isEnrolled ? (
                                                                        <Button
                                                                            size="icon"
                                                                            variant="ghost"
                                                                            disabled={busy}
                                                                            aria-label={`Remove ${entry.displayName} from roster`}
                                                                            onClick={() => handleRemoveMember(entry.userId)}
                                                                            className="h-7 w-7 text-red-400 hover:text-red-300 shrink-0"
                                                                        >
                                                                            <Trash2 className="h-3.5 w-3.5" />
                                                                        </Button>
                                                                    ) : entry.situation === 'invite_pending' ? (
                                                                        <>
                                                                            <Button
                                                                                size="sm"
                                                                                variant="ghost"
                                                                                disabled={busy}
                                                                                onClick={() =>
                                                                                    setPendingAction({
                                                                                        type: 'roster',
                                                                                        user: actionUser,
                                                                                    })
                                                                                }
                                                                                className="h-7 px-2 text-[11px] text-primary font-semibold"
                                                                            >
                                                                                + Roster
                                                                            </Button>
                                                                            {entry.inviteId && (
                                                                                <Button
                                                                                    size="sm"
                                                                                    variant="ghost"
                                                                                    disabled={busy}
                                                                                    onClick={() =>
                                                                                        handleRevokeInvite(entry.inviteId!)
                                                                                    }
                                                                                    className="h-7 px-2 text-[11px] text-red-400 hover:text-red-300 font-semibold"
                                                                                >
                                                                                    Revoke
                                                                                </Button>
                                                                            )}
                                                                        </>
                                                                    ) : entry.situation === 'accepted_not_enrolled' ? (
                                                                        <Button
                                                                            size="sm"
                                                                            variant="ghost"
                                                                            disabled={busy}
                                                                            onClick={() =>
                                                                                setPendingAction({
                                                                                    type: 'roster',
                                                                                    user: actionUser,
                                                                                })
                                                                            }
                                                                            className="h-7 px-2 text-[11px] text-primary font-semibold"
                                                                        >
                                                                            + Roster
                                                                        </Button>
                                                                    ) : (
                                                                        <Button
                                                                            size="sm"
                                                                            variant="ghost"
                                                                            disabled={busy}
                                                                            onClick={() =>
                                                                                setPendingAction({
                                                                                    type: 'invite',
                                                                                    user: actionUser,
                                                                                })
                                                                            }
                                                                            className="h-7 px-2 text-[11px] text-sky-300 hover:text-sky-200 font-semibold"
                                                                        >
                                                                            Re-invite
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )
                                    ) : (
                                        <div className="space-y-4">
                                            <div className="grid gap-2.5 sm:grid-cols-2">
                                                {Array.from({ length: 11 }, (_, idx) => {
                                                    const m = data?.members[idx];
                                                    return (
                                                        <div
                                                            key={m ? m.id : `empty-${idx}`}
                                                            className={`min-w-0 overflow-hidden flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${
                                                                m
                                                                    ? 'border-primary/25 bg-black text-zinc-100 font-medium'
                                                                    : 'border-dashed border-primary/20 text-zinc-600'
                                                            }`}
                                                        >
                                                            <span className="truncate min-w-0 flex-1">
                                                                <span className="text-zinc-500 mr-2 font-semibold">
                                                                    {idx + 1}.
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
                                                                    className="h-7 w-7 text-red-400 hover:text-red-300 shrink-0"
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            {seasonRoster.entries.some(
                                                (e) => e.situation !== 'enrolled'
                                            ) && (
                                                <div className="space-y-2 border-t border-white/10 pt-3">
                                                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                                        Invited (Not Yet Enrolled)
                                                    </div>
                                                    <div className="grid gap-2 sm:grid-cols-2">
                                                        {seasonRoster.entries
                                                            .filter((e) => e.situation !== 'enrolled')
                                                            .map((entry) => {
                                                                const actionUser = {
                                                                    id: entry.userId,
                                                                    name: entry.displayName,
                                                                    email: entry.email ?? undefined,
                                                                    username: entry.username,
                                                                };
                                                                const label =
                                                                    entry.situation === 'invite_pending'
                                                                        ? 'Invite Pending'
                                                                        : entry.situation === 'accepted_not_enrolled'
                                                                        ? 'Accepted'
                                                                        : entry.situation === 'invite_expired'
                                                                        ? 'Expired'
                                                                        : 'Revoked';
                                                                return (
                                                                    <div
                                                                        key={`v1-inv-${entry.userId}`}
                                                                        className="min-w-0 flex items-center justify-between gap-2 rounded-xl border border-dashed border-sky-500/30 bg-sky-500/[0.03] px-3.5 py-2 text-xs"
                                                                    >
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="truncate font-semibold text-white">
                                                                                {entry.displayName}
                                                                            </div>
                                                                            <div className="text-[11px] text-zinc-400">
                                                                                {label}
                                                                            </div>
                                                                        </div>
                                                                        {!activeSeason.lockedAt && (
                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                {entry.situation === 'invite_pending' ||
                                                                                entry.situation === 'accepted_not_enrolled' ? (
                                                                                    <Button
                                                                                        size="sm"
                                                                                        variant="ghost"
                                                                                        disabled={busy}
                                                                                        onClick={() =>
                                                                                            setPendingAction({
                                                                                                type: 'roster',
                                                                                                user: actionUser,
                                                                                            })
                                                                                        }
                                                                                        className="h-7 px-2 text-[11px] text-primary font-semibold"
                                                                                    >
                                                                                        + Roster
                                                                                    </Button>
                                                                                ) : (
                                                                                    <Button
                                                                                        size="sm"
                                                                                        variant="ghost"
                                                                                        disabled={busy}
                                                                                        onClick={() =>
                                                                                            setPendingAction({
                                                                                                type: 'invite',
                                                                                                user: actionUser,
                                                                                            })
                                                                                        }
                                                                                        className="h-7 px-2 text-[11px] text-sky-300 font-semibold"
                                                                                    >
                                                                                        Re-invite
                                                                                    </Button>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </section>
                            ) : (
                                <section className="lg:col-span-2 min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="space-y-1">
                                        <h2 className="text-base font-bold text-white">No Active Season Yet</h2>
                                        <p className="text-sm text-zinc-400">
                                            Create Season 1 on the left to unlock the 11-slot roster and randomized battle draw. You can already search, invite, or promote Evergreeners members below.
                                        </p>
                                    </div>
                                </section>
                            )}
                        </div>

                        {activeSeason && (
                            <OmsClosedTestCard
                                season={activeSeason}
                                members={data?.members ?? []}
                                memberNichesByUserId={data?.memberNichesByUserId ?? {}}
                                battles={data?.battles ?? []}
                                openSessions={data?.openSessions ?? []}
                                openDialogues={data?.openDialogues ?? []}
                                busy={busy}
                                onToggleClosedTest={handleToggleClosedTest}
                                onAutofillNiches={handleAutofillClosedTestNiches}
                                onResetTest={handleResetClosedTest}
                                onClearTest={handleClearClosedTest}
                            />
                        )}

                        {/* Always-visible Evergreeners Member Directory */}
                        <section className="min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="space-y-1">
                                    <h2 className="text-base font-bold text-white">
                                        Evergreeners Members ({searchResults.length} of {allUsers.length})
                                    </h2>
                                    <p className="text-sm text-zinc-400">
                                        All Evergreeners accounts are loaded below. Filter by name, username, or email to add to the season roster, invite, or promote to admin.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {data && data.seasons.length > 0 && (
                                        <label className="flex items-center gap-2 text-xs text-zinc-400">
                                            <span className="font-medium whitespace-nowrap">
                                                Target Season:
                                            </span>
                                            <select
                                                aria-label="Target Season for Invites and Roster"
                                                value={activeSeason?.id ?? ''}
                                                onChange={(e) => setSelectedSeasonId(Number(e.target.value))}
                                                className="h-8 rounded-lg border border-primary/30 bg-black px-2.5 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            >
                                                {data.seasons.map((s) => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.name} ({s.status})
                                                        {s.isClosedTest ? ' [Closed Test]' : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    )}
                                    {activeSeason &&
                                        (activeSeason.lockedAt !== null ||
                                            activeSeason.status !== 'draft') && (
                                            <Badge
                                                variant="outline"
                                                className="border-amber-500/40 bg-amber-500/10 text-amber-300 text-[11px]"
                                            >
                                                Locked — invites won&apos;t attach to a season
                                            </Badge>
                                        )}
                                    {searchingUsers && (
                                        <span className="text-xs font-medium text-zinc-400">Refreshing...</span>
                                    )}
                                </div>
                            </div>
                            <Input
                                placeholder="Start typing a name, @username, or email..."
                                value={userQuery}
                                onChange={(e) => setUserQuery(e.target.value)}
                                className="h-11 bg-black border-primary/25 text-sm"
                            />
                            {searchResults.length > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-white/[0.02] px-3.5 py-2.5 text-xs">
                                    <label className="flex items-center gap-2.5 text-zinc-300 cursor-pointer select-none">
                                        <Checkbox
                                            checked={allVisibleEligibleSelected}
                                            disabled={busy || eligibleSearchUsers.length === 0}
                                            onCheckedChange={handleToggleSelectAllVisible}
                                            aria-label="Select all uninvited members"
                                        />
                                        <span className="font-medium">
                                            {eligibleSearchUsers.length === 0
                                                ? 'All visible members are already invited'
                                                : allVisibleEligibleSelected
                                                ? `Deselect visible uninvited (${eligibleSearchUsers.length})`
                                                : `Select all uninvited (${eligibleSearchUsers.length})`}
                                        </span>
                                    </label>
                                    {selectedInviteUsers.length > 0 && (
                                        <div className="flex items-center gap-2">
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                disabled={busy}
                                                onClick={() => setSelectedInviteUserIds([])}
                                                className="h-7 px-2 text-zinc-400 hover:text-white text-xs"
                                            >
                                                Clear ({selectedInviteUsers.length})
                                            </Button>
                                            <Button
                                                size="sm"
                                                disabled={busy}
                                                onClick={() => setConfirmBulkInviteOpen(true)}
                                                className="h-8 bg-sky-500 text-black hover:bg-sky-400 font-semibold text-xs"
                                            >
                                                <Mail className="h-3.5 w-3.5 mr-1.5" />
                                                Send Invites ({selectedInviteUsers.length})
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                            {searchResults.length === 0 ? (
                                <p className="text-sm text-zinc-500">
                                    {searchingUsers
                                        ? 'Loading Evergreeners accounts...'
                                        : 'No matching Evergreeners accounts found.'}
                                </p>
                            ) : (
                                <div className="grid gap-2 max-h-[420px] overflow-y-auto pr-1">
                                    {searchResults.map((u) => {
                                        const isInRoster = rosterUserIds.has(u.id);
                                        const inviteStatus = inviteStatusByUserId.get(u.id) ?? 'none';
                                        const isAlreadyInvited = inviteStatus !== 'none';
                                        const isSelectedForInvite =
                                            !isAlreadyInvited && selectedInviteSet.has(u.id);
                                        const metaText = formatUserMeta(u);
                                        return (
                                            <div
                                                key={u.id}
                                                className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border px-3 sm:px-4 py-3 text-sm transition-colors ${
                                                    isSelectedForInvite
                                                        ? 'border-sky-500/50 bg-sky-500/5'
                                                        : 'border-primary/20 bg-black'
                                                }`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <Checkbox
                                                        checked={isSelectedForInvite}
                                                        disabled={busy || isAlreadyInvited}
                                                        onCheckedChange={() => toggleInviteSelection(u.id)}
                                                        aria-label={
                                                            isAlreadyInvited
                                                                ? `${u.name} is already invited to OMS`
                                                                : `Select ${u.name} for OMS invite`
                                                        }
                                                    />
                                                    <div className="min-w-0">
                                                        <span className="font-semibold text-white">{u.name}</span>
                                                        {metaText && (
                                                            <span className="block sm:inline sm:ml-2 text-xs text-zinc-400 break-all sm:break-normal">
                                                                {metaText}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {activeSeason && !activeSeason.lockedAt && (
                                                        isInRoster ? (
                                                            <Badge
                                                                variant="outline"
                                                                className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs"
                                                            >
                                                                <Check className="h-3 w-3 mr-1" />
                                                                In Roster
                                                            </Badge>
                                                        ) : (
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                disabled={busy}
                                                                onClick={() => setPendingAction({ type: 'roster', user: u })}
                                                                className="h-8 text-primary font-semibold"
                                                            >
                                                                + Roster
                                                            </Button>
                                                        )
                                                    )}
                                                    {inviteStatus === 'accepted' ? (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs"
                                                        >
                                                            <Check className="h-3 w-3 mr-1" />
                                                            Already Invited · Accepted
                                                        </Badge>
                                                    ) : inviteStatus === 'pending' ? (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-sky-500/40 bg-sky-500/10 text-sky-300 text-xs"
                                                        >
                                                            <Mail className="h-3 w-3 mr-1" />
                                                            Already Invited
                                                        </Badge>
                                                    ) : (
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            disabled={busy}
                                                            onClick={() => setPendingAction({ type: 'invite', user: u })}
                                                            className="h-8 text-sky-400 font-semibold"
                                                        >
                                                            <Mail className="h-3.5 w-3.5 mr-1" />
                                                            Invite
                                                        </Button>
                                                    )}
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        disabled={busy || omsAdmins.some((a) => a.userId === u.id)}
                                                        onClick={() => setPendingAction({ type: 'admin', user: u })}
                                                        className="h-8 text-zinc-200 font-semibold"
                                                    >
                                                        {omsAdmins.some((a) => a.userId === u.id)
                                                            ? 'Admin'
                                                            : '+ Admin'}
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>

                        {/* Row 2: OMS Admins + Email Invites */}
                        <div className="grid gap-6 lg:grid-cols-2">
                            <section className="min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 space-y-4">
                                <div>
                                    <h2 className="text-base font-bold text-white">OMS Admins</h2>
                                    <p className="text-sm text-zinc-400 mt-0.5">
                                        Admins can manage seasons, invite members, approve swag, and promote other admins.
                                    </p>
                                </div>
                                <div className="divide-y divide-white/10 rounded-xl border border-primary/20 bg-black">
                                    {omsAdmins.map((admin) => (
                                        <div
                                            key={admin.userId}
                                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                                        >
                                            <div className="min-w-0">
                                                <span className="font-semibold text-white">{admin.name}</span>
                                                <span className="block sm:inline sm:ml-2 text-xs text-zinc-400 break-all sm:break-normal">
                                                    {admin.username ? `@${admin.username}` : admin.email}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Badge variant="outline" className="border-primary/25 text-zinc-300">
                                                    {admin.isGlobalAdmin ? 'Global Admin' : 'OMS Admin'}
                                                </Badge>
                                                {!admin.isGlobalAdmin && admin.userId !== currentUser?.id && (
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        disabled={busy}
                                                        onClick={() => handleRevokeOmsAdmin(admin.userId)}
                                                        className="h-7 px-2 text-red-400 hover:text-red-300 font-semibold"
                                                    >
                                                        Revoke
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </section>

                            <section className="min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 space-y-4">
                                <div>
                                    <h2 className="text-base font-bold text-white">Evergreeners Email Invites</h2>
                                    <p className="text-sm text-zinc-400 mt-0.5">
                                        Select one or more members above to email account-linking OMS invites.
                                    </p>
                                </div>
                                {omsInvites.length === 0 ? (
                                    <p className="text-sm text-zinc-500">No invites sent yet.</p>
                                ) : (
                                    <div className="divide-y divide-white/10 rounded-xl border border-primary/20 bg-black max-h-64 overflow-y-auto">
                                        {omsInvites.map((inv) => (
                                            <div
                                                key={inv.id}
                                                className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                                            >
                                                <div className="min-w-0">
                                                    <div className="font-semibold text-white truncate">
                                                        {inv.userName}
                                                    </div>
                                                    <div className="text-xs text-zinc-400 truncate">
                                                        {inv.email}
                                                        {inv.seasonName ? ` · ${inv.seasonName}` : ''}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <Badge variant="outline" className="border-primary/25 text-zinc-300 capitalize">
                                                        {inv.status}
                                                    </Badge>
                                                    {inv.status === 'pending' && (
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            disabled={busy}
                                                            onClick={() => handleRevokeInvite(inv.id)}
                                                            className="h-7 px-2 text-red-400 hover:text-red-300 font-semibold"
                                                        >
                                                            Revoke
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </div>

                        {/* Row 3: Finale Episodes + Complete Season + Christmas Toggle */}
                        <div className="grid gap-6 lg:grid-cols-2">
                            {activeSeason && (
                                <section className="min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 space-y-4">
                                    <div className="flex items-center gap-2.5">
                                        <Mic className="h-4 w-4 text-emerald-400" />
                                        <h2 className="text-base font-bold text-white">Record Finale Episode</h2>
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <select
                                            value={episodeForm.memberAId}
                                            disabled={isSeasonCompleted}
                                            onChange={(e) =>
                                                setEpisodeForm((p) => ({ ...p, memberAId: e.target.value }))
                                            }
                                            className="h-10 rounded-lg border border-primary/25 bg-black px-3 text-sm font-medium text-white"
                                        >
                                            <option value="">Member A</option>
                                            {(data?.members ?? []).map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.displayName}
                                                </option>
                                            ))}
                                        </select>
                                        <select
                                            value={episodeForm.memberBId}
                                            disabled={isSeasonCompleted}
                                            onChange={(e) =>
                                                setEpisodeForm((p) => ({ ...p, memberBId: e.target.value }))
                                            }
                                            className="h-10 rounded-lg border border-primary/25 bg-black px-3 text-sm font-medium text-white"
                                        >
                                            <option value="">Member B</option>
                                            {(data?.members ?? []).map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.displayName}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-3">
                                        <Input
                                            placeholder="Episode topic"
                                            disabled={isSeasonCompleted}
                                            value={episodeForm.title}
                                            onChange={(e) =>
                                                setEpisodeForm((p) => ({ ...p, title: e.target.value }))
                                            }
                                            className="sm:col-span-2 h-10 bg-black border-primary/25"
                                        />
                                        <select
                                            value={episodeForm.format}
                                            disabled={isSeasonCompleted}
                                            onChange={(e) =>
                                                setEpisodeForm((p) => ({
                                                    ...p,
                                                    format: e.target.value as 'debate' | 'podcast',
                                                }))
                                            }
                                            className="h-10 rounded-lg border border-primary/25 bg-black px-3 text-sm font-medium text-white"
                                        >
                                            <option value="podcast">Podcast</option>
                                            <option value="debate">Debate</option>
                                        </select>
                                    </div>
                                    <div className="flex flex-wrap gap-2.5">
                                        <Input
                                            placeholder="Recording URL (optional)"
                                            disabled={isSeasonCompleted}
                                            value={episodeForm.recordingUrl}
                                            onChange={(e) =>
                                                setEpisodeForm((p) => ({ ...p, recordingUrl: e.target.value }))
                                            }
                                            className="flex-1 min-w-[200px] h-10 bg-black border-primary/25"
                                        />
                                        <Button
                                            disabled={busy || isSeasonCompleted}
                                            onClick={handleRecordEpisode}
                                            className="h-10 font-semibold"
                                        >
                                            Save Episode
                                        </Button>
                                    </div>
                                </section>
                            )}

                            <OmsPositionPrizesAdmin />

                            <div className="min-w-0 space-y-6">
                                {activeSeason && (
                                    <section className="rounded-2xl border border-amber-500/30 bg-black p-4 sm:p-6 space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2.5">
                                                <Flag className="h-4 w-4 text-amber-400" />
                                                <h2 className="text-base font-bold text-white">
                                                    Complete Season &amp; Awards
                                                </h2>
                                            </div>
                                            {isSeasonCompleted && (
                                                <Badge className="border-amber-400/40 bg-amber-400/15 text-amber-300">
                                                    Completed
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-sm text-zinc-400">
                                            Locks further scoring and episodes and publishes final awards.
                                        </p>
                                        {isSeasonCompleted ? (
                                            <p className="text-sm font-medium text-emerald-400">
                                                {activeSeason.name} is finalized.
                                            </p>
                                        ) : !confirmCompleteSeason ? (
                                            <Button
                                                disabled={busy || !activeSeason.lockedAt}
                                                onClick={() => setConfirmCompleteSeason(true)}
                                                className="h-10 bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                                            >
                                                <Crown className="h-4 w-4 mr-1.5" />
                                                Complete {activeSeason.name}
                                            </Button>
                                        ) : (
                                            <div className="flex flex-wrap items-center gap-2.5">
                                                <Button
                                                    variant="outline"
                                                    disabled={busy}
                                                    onClick={() => setConfirmCompleteSeason(false)}
                                                    className="h-9 border-primary/25"
                                                >
                                                    Cancel
                                                </Button>
                                                <Button
                                                    disabled={busy}
                                                    onClick={handleCompleteSeason}
                                                    className="h-9 bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                                                >
                                                    Confirm Complete Season
                                                </Button>
                                            </div>
                                        )}
                                    </section>
                                )}

                                <section className="rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 flex items-center justify-between gap-4">
                                    <div className="space-y-1 min-w-0">
                                        <h2 className="text-base font-bold text-white flex items-center gap-2">
                                            <Snowflake className="h-4 w-4 text-emerald-400" />
                                            Christmas &amp; Winter Effects
                                        </h2>
                                        <p className="text-sm text-zinc-400">
                                            Show the snowmen, pine trees, and Christmas lights in the background across OMS.
                                        </p>
                                    </div>
                                    <Switch
                                        checked={holidayEnabled}
                                        onCheckedChange={handleToggleHoliday}
                                        aria-label="Toggle Christmas and winter effects"
                                    />
                                </section>

                                <section className="rounded-2xl border border-red-500/30 bg-black p-4 sm:p-6 space-y-3">
                                    <div className="space-y-1">
                                        <h2 className="text-base font-bold text-white flex items-center gap-2">
                                            <Trash2 className="h-4 w-4 text-red-400 shrink-0" />
                                            Purge Mock Data &amp; Reset OMS
                                        </h2>
                                        <p className="text-sm text-zinc-400">
                                            Removes all mocked members, their XP, and test seasons so you can manually create Season 1, add real Evergreeners members, and lock it. All swags and real accounts are preserved.
                                        </p>
                                    </div>
                                    <Button
                                        variant="outline"
                                        disabled={busy}
                                        onClick={() => setConfirmPurgeOpen(true)}
                                        className="w-full sm:w-auto h-auto min-h-10 py-2 px-3 whitespace-normal text-center border-red-500/40 text-red-300 hover:bg-red-500/10 hover:text-red-200 font-semibold"
                                    >
                                        <Trash2 className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                        <span>Purge Mock Members &amp; Reset Seasons</span>
                                    </Button>
                                </section>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Add Members to Season Roster Modal (loads ALL Evergreeners members) */}
            <Dialog open={rosterModalOpen} onOpenChange={setRosterModalOpen}>
                <DialogContent className="w-[calc(100vw-1.25rem)] max-h-[88dvh] overflow-y-auto bg-black border-primary/25 text-zinc-100 sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-white">
                            Add Members to {activeSeason?.name ?? 'Season'} ({data?.members.length ?? 0}/11)
                        </DialogTitle>
                        <DialogDescription className="text-zinc-400">
                            Showing {modalUsers.length} of {allUsers.length} Evergreeners members. Add 10 or 11 members, then lock the roster to run the draw.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                        <div className="relative">
                            <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                            <Input
                                placeholder="Filter all Evergreeners members by name, @username, or email..."
                                value={rosterModalQuery}
                                onChange={(e) => setRosterModalQuery(e.target.value)}
                                className="pl-9 bg-black border-primary/25 text-sm"
                            />
                        </div>
                        <div className="grid gap-2 max-h-[55vh] overflow-y-auto pr-1">
                            {modalUsers.length === 0 ? (
                                <p className="text-sm text-zinc-500 py-6 text-center">
                                    {searchingUsers
                                        ? 'Loading all Evergreeners members...'
                                        : 'No matching Evergreeners members found.'}
                                </p>
                            ) : (
                                modalUsers.map((u) => {
                                    const isInRoster = rosterUserIds.has(u.id);
                                    return (
                                        <div
                                            key={u.id}
                                            className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-black px-3.5 py-2.5 text-sm"
                                        >
                                            <div className="min-w-0">
                                                <div className="font-semibold text-white truncate">
                                                    {u.name}
                                                </div>
                                                <div className="text-xs text-zinc-400 truncate">
                                                    {formatUserMeta(u)}
                                                </div>
                                            </div>
                                            {isInRoster ? (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={busy}
                                                    onClick={() => handleRemoveMember(u.id)}
                                                    className="h-8 border-red-500/30 text-red-300 hover:bg-red-500/10 shrink-0"
                                                >
                                                    Remove
                                                </Button>
                                            ) : (
                                                <Button
                                                    size="sm"
                                                    disabled={busy}
                                                    onClick={() => handleAddMember(u.id)}
                                                    className="h-8 bg-emerald-500 text-black hover:bg-emerald-400 font-semibold shrink-0"
                                                >
                                                    + Add
                                                </Button>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            variant="outline"
                            onClick={() => setRosterModalOpen(false)}
                            className="border-primary/25"
                        >
                            Done
                        </Button>
                        {activeSeason && !activeSeason.lockedAt && (
                            <Button
                                disabled={
                                    busy ||
                                    ((data?.members.length ?? 0) !== 11 &&
                                        (data?.members.length ?? 0) !== 10)
                                }
                                onClick={async () => {
                                    setRosterModalOpen(false);
                                    await handleLockAndDraw();
                                }}
                                className="bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                            >
                                <Lock className="h-3.5 w-3.5 mr-1.5" />
                                Lock Roster &amp; Run Draw
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Confirm Delete Draft Season Dialog */}
            <Dialog open={confirmDeleteDraftOpen} onOpenChange={setConfirmDeleteDraftOpen}>
                <DialogContent className="w-[calc(100vw-1.25rem)] max-h-[88dvh] overflow-y-auto bg-black border-red-500/30 text-zinc-100">
                    <DialogHeader>
                        <DialogTitle className="text-white">
                            Delete draft {activeSeason?.name ?? 'season'}?
                        </DialogTitle>
                        <DialogDescription className="text-zinc-400">
                            This permanently deletes {activeSeason?.name ?? 'this draft season'}. If an earlier season exists, its members, saved niches, and linked invites are automatically moved to the most recent remaining season. Only unlocked draft seasons can be deleted.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => setConfirmDeleteDraftOpen(false)}
                            className="border-primary/25"
                        >
                            Cancel
                        </Button>
                        <Button
                            disabled={busy}
                            onClick={() => void handleDeleteDraftSeason()}
                            className="bg-red-500 text-white hover:bg-red-400 font-semibold"
                        >
                            {busy ? 'Deleting...' : `Delete ${activeSeason?.name ?? 'Draft'}`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Confirm Purge Mock Data & Reset Seasons Dialog */}
            <Dialog open={confirmPurgeOpen} onOpenChange={setConfirmPurgeOpen}>
                <DialogContent className="w-[calc(100vw-1.25rem)] max-h-[88dvh] overflow-y-auto bg-black border-red-500/30 text-zinc-100">
                    <DialogHeader>
                        <DialogTitle className="text-white">
                            Purge Mock Members &amp; Reset OMS Seasons?
                        </DialogTitle>
                        <DialogDescription className="text-zinc-400">
                            This will remove all seeded mock users, their XP entries, and existing OMS seasons/battles so you can start cleanly from Season 1 and add real members manually. Swag items on /oms/rewards, OMS admins, and real Evergreeners user accounts will NOT be affected.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => setConfirmPurgeOpen(false)}
                            className="border-primary/25"
                        >
                            Cancel
                        </Button>
                        <Button
                            disabled={busy}
                            onClick={handlePurgeMockData}
                            className="bg-red-500 text-white hover:bg-red-400 font-semibold"
                        >
                            {busy ? 'Purging...' : 'Confirm Purge & Reset'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Confirm Bulk OMS Invites Dialog */}
            <Dialog open={confirmBulkInviteOpen} onOpenChange={setConfirmBulkInviteOpen}>
                <DialogContent className="w-[calc(100vw-1.25rem)] max-h-[88dvh] overflow-y-auto bg-black border-primary/25 text-zinc-100">
                    <DialogHeader>
                        <DialogTitle className="text-white">
                            Send {selectedInviteUsers.length} OMS Email Invite
                            {selectedInviteUsers.length === 1 ? '' : 's'}?
                        </DialogTitle>
                        <DialogDescription className="text-zinc-400">
                            {activeSeason && !activeSeason.lockedAt && activeSeason.status === 'draft'
                                ? `Each selected member will receive an OMS invite email linked to ${activeSeason.name}.`
                                : 'Each selected member will receive an OMS account-linking invite email.'}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-52 overflow-y-auto rounded-xl border border-primary/20 divide-y divide-white/10">
                        {selectedInviteUsers.slice(0, 20).map((u) => {
                            const meta = formatUserMeta(u);
                            return (
                                <div key={u.id} className="px-3.5 py-2 text-sm flex items-center justify-between gap-2">
                                    <span className="font-medium text-white truncate">{u.name}</span>
                                    {meta && <span className="text-xs text-zinc-400 truncate">{meta}</span>}
                                </div>
                            );
                        })}
                        {selectedInviteUsers.length > 20 && (
                            <div className="px-3.5 py-2 text-xs text-zinc-400">
                                +{selectedInviteUsers.length - 20} more selected member(s)
                            </div>
                        )}
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => setConfirmBulkInviteOpen(false)}
                            className="border-primary/25"
                        >
                            Cancel
                        </Button>
                        <Button
                            disabled={busy || selectedInviteUsers.length === 0}
                            onClick={handleSendBulkInvites}
                            className="bg-sky-500 text-black hover:bg-sky-400 font-semibold"
                        >
                            {busy ? 'Sending...' : `Send ${selectedInviteUsers.length} Invite${selectedInviteUsers.length === 1 ? '' : 's'}`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* OMS v2 Flash Card Modal (manual open only on Admin; auto-opens on season invites) */}
            <OmsV2AnnouncementModal
                userId={currentUser?.id}
                eligible={false}
                seasonId={activeSeason?.id}
                seasonName={activeSeason?.name}
                isAdmin={isAdmin}
                open={guideOpen}
                onOpenChange={setGuideOpen}
                onPickNiches={() => navigate(getOmsRoutePath('/oms/niches'))}
            />

            {/* OMS v2 Draw Preview Dialog */}
            <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
                <DialogContent className="w-[calc(100vw-1.25rem)] max-h-[88dvh] overflow-y-auto bg-black border-amber-500/30 text-zinc-100 sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="text-white">
                            {activeSeason?.name ?? 'Season'} — v2 Niche Draw Preview
                        </DialogTitle>
                        <DialogDescription className="text-zinc-400">
                            Review mutual niche match tiers, per-member Challenger/Host/Judge counts, and warnings before locking the season.
                        </DialogDescription>
                    </DialogHeader>

                    {drawPreview && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                {[
                                    { label: 'Total Battles', value: drawPreview.stats.totalBattles },
                                    { label: 'Sub-Niche Matches', value: drawPreview.stats.subNicheMatches },
                                    { label: 'Focus Matches', value: drawPreview.stats.focusMatches },
                                    { label: 'Manual Overrides', value: drawPreview.stats.manualOverrides },
                                ].map((stat) => (
                                    <div
                                        key={stat.label}
                                        className="rounded-xl border border-primary/20 bg-white/[0.02] p-3"
                                    >
                                        <div className="text-[11px] text-zinc-400">{stat.label}</div>
                                        <div className="text-xl font-bold text-white tabular-nums">
                                            {stat.value}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {drawPreview.warnings.length > 0 && (
                                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2">
                                    <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                                        Warnings ({drawPreview.warnings.length})
                                    </div>
                                    <ul className="space-y-1 text-xs text-amber-100 list-disc pl-4">
                                        {drawPreview.warnings.map((w, i) => (
                                            <li key={`${w.code}-${i}`}>{w.message}</li>
                                        ))}
                                    </ul>
                                    <label className="flex items-center gap-2 pt-1 text-xs text-amber-200 cursor-pointer">
                                        <Checkbox
                                            checked={previewAllowOverrides}
                                            disabled={previewLoading || busy}
                                            onCheckedChange={(checked) => {
                                                const next = Boolean(checked);
                                                setPreviewAllowOverrides(next);
                                                void runDrawPreview(next);
                                            }}
                                        />
                                        <span>Allow manual overrides for unmatched / lone-wolf members</span>
                                    </label>
                                </div>
                            )}

                            <div className="space-y-2">
                                <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                                    Member Balance (Target: 4 Challenger · 4 Host)
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2 max-h-48 overflow-y-auto pr-1">
                                    {drawPreview.memberSummaries.map((s) => (
                                        <div
                                            key={s.memberId}
                                            className="flex items-center justify-between rounded-lg border border-primary/20 px-3 py-2 text-xs"
                                        >
                                            <span className="font-semibold text-white truncate">
                                                {s.displayName}
                                            </span>
                                            <span className="text-zinc-300 tabular-nums shrink-0">
                                                C:{s.challengerCount} · H:{s.hostCount}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {drawPreview.battles.length > 0 && (
                                <div className="space-y-2">
                                    <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                                        Fixtures ({drawPreview.battles.length})
                                    </div>
                                    <div className="divide-y divide-white/10 rounded-xl border border-primary/20 max-h-56 overflow-y-auto">
                                        {drawPreview.battles.map((b, idx) => (
                                            <div
                                                key={`${b.challengerMemberId}-${b.hostMemberId}-${b.legNumber}-${idx}`}
                                                className="px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                                            >
                                                <div>
                                                    <span className="font-mono text-zinc-500 mr-1.5">
                                                        #{idx + 1}
                                                    </span>
                                                    <span className="font-semibold text-amber-300">
                                                        {b.challengerName}
                                                    </span>
                                                    <span className="text-zinc-500 mx-1.5">challenges</span>
                                                    <span className="font-semibold text-emerald-300">
                                                        {b.hostName}
                                                    </span>
                                                    {b.legNumber > 1 && (
                                                        <span className="ml-1.5 text-zinc-500">
                                                            (Leg {b.legNumber})
                                                        </span>
                                                    )}
                                                    <div className="text-[11px] text-zinc-400 mt-0.5">
                                                        Judge:{' '}
                                                        {b.judgeAssigned
                                                            ? 'Anonymous (assigned)'
                                                            : 'Admin judge needed'}{' '}
                                                        ·{' '}
                                                        {b.matchedSubNicheId
                                                            ? getSubNicheLabel(b.matchedSubNicheId)
                                                            : getFocusLabel(b.matchedFocusId)}
                                                    </div>
                                                </div>
                                                <Badge
                                                    variant="outline"
                                                    className="border-white/15 text-[10px] text-zinc-300"
                                                >
                                                    {getMatchTierLabel(b.matchTier)}
                                                </Badge>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <DialogFooter className="gap-2">
                        <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => setPreviewOpen(false)}
                            className="border-primary/25"
                        >
                            Close
                        </Button>
                        <Button
                            disabled={
                                busy ||
                                !drawPreview ||
                                drawPreview.battles.length === 0 ||
                                (!previewAllowOverrides &&
                                    drawPreview.warnings.some(
                                        (w) => w.code === 'lone_wolf' || w.code === 'missing_niches'
                                    ))
                            }
                            onClick={() => void handleLockAndDraw(previewAllowOverrides)}
                            className="bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                        >
                            <Lock className="h-3.5 w-3.5 mr-1.5" />
                            Confirm Lock &amp; Generate Battles
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={pendingAction !== null}
                onOpenChange={(open) => {
                    if (!open) setPendingAction(null);
                }}
            >
                <DialogContent className="w-[calc(100vw-1.25rem)] max-h-[88dvh] overflow-y-auto bg-black border-primary/25 text-zinc-100">
                    <DialogHeader>
                        <DialogTitle className="text-white">
                            {pendingAction?.type === 'admin'
                                ? 'Confirm OMS Admin Access'
                                : pendingAction?.type === 'roster'
                                ? 'Confirm Roster Addition'
                                : 'Confirm OMS Email Invite'}
                        </DialogTitle>
                        <DialogDescription className="text-zinc-400">
                            {pendingAction
                                ? (() => {
                                      const label = formatUserMeta(pendingAction.user)
                                          ? `${pendingAction.user.name} (${formatUserMeta(pendingAction.user)})`
                                          : pendingAction.user.name;
                                      if (pendingAction.type === 'admin') {
                                          return `Grant OMS Admin privileges to ${label}? They will be able to manage seasons, rosters, invites, and rewards.`;
                                      }
                                      if (pendingAction.type === 'roster') {
                                          return `Add ${label} to ${activeSeason?.name ?? 'this season'}'s roster?`;
                                      }
                                      if (
                                          activeSeason &&
                                          !activeSeason.lockedAt &&
                                          activeSeason.status === 'draft'
                                      ) {
                                          return `Send an OMS invitation email to ${label} for ${activeSeason.name}${
                                              activeSeason.isClosedTest
                                                  ? ' (Closed Testing — email suppressed, link copied)'
                                                  : ''
                                          }?`;
                                      }
                                      return `Send a general OMS invitation email to ${label} (not tied to a draft season)?`;
                                  })()
                                : ''}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            variant="outline"
                            onClick={() => setPendingAction(null)}
                            className="border-primary/25"
                        >
                            Cancel
                        </Button>
                        <Button
                            disabled={busy}
                            onClick={handleConfirmPendingAction}
                            className="font-semibold"
                        >
                            Confirm
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

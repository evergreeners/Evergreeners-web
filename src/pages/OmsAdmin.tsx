import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Crown,
    Flag,
    Lock,
    Mail,
    Mic,
    Plus,
    Shield,
    Snowflake,
    Trash2,
    Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useSession } from '@/lib/auth-client';
import {
    omsApi,
    type OmsAdminUserInfo,
    type OmsInviteDto,
    type OmsSeasonPayload,
} from '@/lib/omsApi';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';
import { setCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

export default function OmsAdmin() {
    const { data: authSession } = useSession();
    const [data, setData] = useState<OmsSeasonPayload | null>(null);
    const [selectedSeasonId, setSelectedSeasonId] = useState<number | undefined>(undefined);
    const [loading, setLoading] = useState(true);
    const [accessError, setAccessError] = useState<'unauthenticated' | 'forbidden' | null>(null);
    const [busy, setBusy] = useState(false);

    const [userQuery, setUserQuery] = useState('');
    const [searchResults, setSearchResults] = useState<
        Array<{ id: string; name: string; email: string; username: string | null }>
    >([]);
    const [newSeasonNum, setNewSeasonNum] = useState('1');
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

    const loadAll = useCallback(async (seasonId?: number) => {
        setLoading(true);
        try {
            const payload = await omsApi.getSeason(seasonId);
            setData(payload);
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
            const [adminsRes, invitesRes, holidayRes] = await Promise.all([
                omsApi.getAdmins(),
                omsApi.getInvites(),
                omsApi.getHolidayMode().catch(() => ({ holidayEnabled: getOmsHolidayEnabled() })),
            ]);
            setOmsAdmins(adminsRes.admins);
            setOmsInvites(invitesRes.invites);
            setHolidayEnabled(holidayRes.holidayEnabled);
            setOmsHolidayEnabled(holidayRes.holidayEnabled);
        } catch (err: any) {
            if (err?.status === 401) {
                setAccessError('unauthenticated');
            } else if (err?.status === 403) {
                setAccessError('forbidden');
            } else {
                toast.error(err?.message || 'Failed to load OMS Admin');
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAll(selectedSeasonId);
    }, [loadAll, selectedSeasonId, authSession?.session?.token]);

    const currentUser = data?.currentUser ?? null;
    const isAdmin = Boolean(currentUser?.isOmsAdmin || currentUser?.role === 'admin');
    const activeSeason = data?.activeSeason ?? null;
    const isSeasonCompleted = activeSeason?.status === 'completed';

    const handleSearchUsers = async () => {
        setBusy(true);
        try {
            const res = await omsApi.searchUsers(userQuery);
            setSearchResults(res.users);
        } catch (err: any) {
            toast.error(err?.message || 'User search failed');
        } finally {
            setBusy(false);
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
            const res = await omsApi.createSeason({ number: num, name: `Season ${num}` });
            toast.success(`Created ${res.season.name}`);
            setSelectedSeasonId(res.season.id);
            await loadAll(res.season.id);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to create season');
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
            await loadAll(activeSeason.id);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to add member');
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
        } catch (err: any) {
            toast.error(err?.message || 'Failed to remove member');
        } finally {
            setBusy(false);
        }
    };

    const handleLockAndDraw = async () => {
        if (!activeSeason) return;
        setBusy(true);
        try {
            const res = await omsApi.lockSeason(activeSeason.id);
            toast.success(`Roster locked & ${res.pairingsCreated} battle fixtures drawn`);
            await loadAll(activeSeason.id);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to lock & draw season');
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
        } catch (err: any) {
            toast.error(err?.message || 'Failed to complete season');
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
        } catch (err: any) {
            toast.error(err?.message || 'Failed to record episode');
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
        } catch (err: any) {
            toast.error(err?.message || 'Failed to grant OMS admin');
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
        } catch (err: any) {
            toast.error(err?.message || 'Failed to revoke OMS admin');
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
                toast.success('Invite created (email delivery unavailable; link copied).');
            }
            await loadAll(selectedSeasonId);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to send invite');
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
        } catch (err: any) {
            toast.error(err?.message || 'Failed to revoke invite');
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
        } catch (err: any) {
            setHolidayEnabled(!checked);
            setOmsHolidayEnabled(!checked);
            toast.error(err?.message || 'Failed to update holiday mode');
        }
    };

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100">
            <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 space-y-8 pb-24">
                <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />

                <header className="flex flex-col gap-4 border-b border-white/15 pb-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                        <h1 className="text-3xl font-bold tracking-tight text-white">
                            OMS Admin
                        </h1>
                        <p className="text-sm font-medium text-zinc-400">
                            Manage seasons, rosters, Evergreeners member invites, OMS admins, and seasonal effects.
                        </p>
                    </div>

                    {data && data.seasons.length > 0 && (
                        <select
                            aria-label="Select Season"
                            value={activeSeason?.id ?? ''}
                            onChange={(e) => setSelectedSeasonId(Number(e.target.value))}
                            className="h-10 rounded-lg border border-white/15 bg-[#0D0D0D] px-3.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                            {data.seasons.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name} ({s.status})
                                </option>
                            ))}
                        </select>
                    )}
                </header>

                {loading ? (
                    <EvergreenersLoader label="Loading OMS Admin" />
                ) : accessError === 'unauthenticated' ? (
                    <div className="rounded-2xl border border-white/15 bg-[#0D0D0D] p-10 text-center space-y-4">
                        <Lock className="h-8 w-8 text-emerald-400 mx-auto" />
                        <div className="space-y-1.5">
                            <h2 className="text-xl font-bold text-white">Sign in required</h2>
                            <p className="text-sm text-zinc-400 max-w-md mx-auto">
                                Sign in with an OMS admin Evergreeners account to access admin controls.
                            </p>
                        </div>
                        <Link to={`/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms/admin'))}`}>
                            <Button className="bg-emerald-500 text-black hover:bg-emerald-400 font-semibold">
                                Sign In to Evergreeners
                            </Button>
                        </Link>
                    </div>
                ) : accessError === 'forbidden' ? (
                    <div className="rounded-2xl border border-amber-500/30 bg-[#0D0D0D] p-10 text-center space-y-3">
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
                            <section className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-4">
                                <div className="flex items-center gap-2.5">
                                    <Shield className="h-4 w-4 text-emerald-400" />
                                    <h2 className="text-base font-bold text-white">Create Season</h2>
                                </div>
                                <p className="text-sm text-zinc-400">
                                    Start a new season (Season 1, 2, 3, or 4) in draft mode.
                                </p>
                                <div className="flex items-center gap-2.5">
                                    <Input
                                        type="number"
                                        min={1}
                                        value={newSeasonNum}
                                        onChange={(e) => setNewSeasonNum(e.target.value)}
                                        className="w-24 h-10 bg-black border-white/15 font-medium"
                                    />
                                    <Button
                                        disabled={busy}
                                        onClick={handleCreateSeason}
                                        className="h-10 bg-emerald-500 text-black hover:bg-emerald-400 font-semibold"
                                    >
                                        <Plus className="h-4 w-4 mr-1.5" />
                                        Create Season
                                    </Button>
                                </div>
                            </section>

                            {activeSeason ? (
                                <section className="lg:col-span-2 rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-5">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <Users className="h-4 w-4 text-emerald-400" />
                                            <h2 className="text-base font-bold text-white">
                                                {activeSeason.name} Roster ({data?.members.length ?? 0}/11)
                                            </h2>
                                        </div>
                                        {!activeSeason.lockedAt ? (
                                            <Button
                                                disabled={
                                                    busy ||
                                                    ((data?.members.length ?? 0) !== 11 &&
                                                        (data?.members.length ?? 0) !== 10)
                                                }
                                                onClick={handleLockAndDraw}
                                                className="h-9 bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                                            >
                                                <Lock className="h-3.5 w-3.5 mr-1.5" />
                                                Lock Roster &amp; Run Draw
                                            </Button>
                                        ) : (
                                            <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                                                Roster Locked
                                            </Badge>
                                        )}
                                    </div>

                                    <div className="grid gap-2.5 sm:grid-cols-2">
                                        {Array.from({ length: 11 }, (_, idx) => {
                                            const m = data?.members[idx];
                                            return (
                                                <div
                                                    key={m ? m.id : `empty-${idx}`}
                                                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                                                        m
                                                            ? 'border-white/15 bg-[#121212] text-zinc-100 font-medium'
                                                            : 'border-dashed border-white/10 text-zinc-600'
                                                    }`}
                                                >
                                                    <span className="truncate">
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
                                                            className="h-7 w-7 text-red-400 hover:text-red-300"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </section>
                            ) : (
                                <section className="lg:col-span-2 rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 flex items-center justify-between gap-4">
                                    <div className="space-y-1">
                                        <h2 className="text-base font-bold text-white">No Active Season Yet</h2>
                                        <p className="text-sm text-zinc-400">
                                            Create Season 1 on the left to unlock the 11-slot roster and randomized battle draw. You can already search, invite, or promote Evergreeners members below.
                                        </p>
                                    </div>
                                </section>
                            )}
                        </div>

                        {/* Always-visible Evergreeners Member Search */}
                        <section className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-4">
                            <div className="space-y-1">
                                <h2 className="text-base font-bold text-white">
                                    Search Evergreeners Members
                                </h2>
                                <p className="text-sm text-zinc-400">
                                    Find existing Evergreeners accounts to add to a draft season roster, send an email invite, or grant OMS admin access.
                                </p>
                            </div>
                            <div className="flex gap-2.5">
                                <Input
                                    placeholder="Search Evergreeners members by name, email, or username..."
                                    value={userQuery}
                                    onChange={(e) => setUserQuery(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') void handleSearchUsers();
                                    }}
                                    className="h-10 bg-black border-white/15"
                                />
                                <Button
                                    variant="outline"
                                    onClick={handleSearchUsers}
                                    disabled={busy}
                                    className="h-10 border-white/15 font-semibold"
                                >
                                    Search
                                </Button>
                            </div>
                            {searchResults.length > 0 && (
                                <div className="grid gap-2 max-h-60 overflow-y-auto">
                                    {searchResults.map((u) => (
                                        <div
                                            key={u.id}
                                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121212] px-3.5 py-2.5 text-sm"
                                        >
                                            <div>
                                                <span className="font-semibold text-white">{u.name}</span>
                                                <span className="ml-2 text-xs text-zinc-400">{u.email}</span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                {activeSeason && !activeSeason.lockedAt && (
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        disabled={busy}
                                                        onClick={() => handleAddMember(u.id)}
                                                        className="h-8 text-emerald-400 font-semibold"
                                                    >
                                                        + Roster
                                                    </Button>
                                                )}
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    disabled={busy}
                                                    onClick={() => handleSendInvite(u.id)}
                                                    className="h-8 text-sky-400 font-semibold"
                                                >
                                                    <Mail className="h-3.5 w-3.5 mr-1" />
                                                    Invite
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    disabled={busy || omsAdmins.some((a) => a.userId === u.id)}
                                                    onClick={() => handleGrantOmsAdmin(u.id)}
                                                    className="h-8 text-zinc-200 font-semibold"
                                                >
                                                    {omsAdmins.some((a) => a.userId === u.id)
                                                        ? 'Admin'
                                                        : '+ Admin'}
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Row 2: OMS Admins + Email Invites */}
                        <div className="grid gap-6 lg:grid-cols-2">
                            <section className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-4">
                                <div>
                                    <h2 className="text-base font-bold text-white">OMS Admins</h2>
                                    <p className="text-sm text-zinc-400 mt-0.5">
                                        Admins can manage seasons, invite members, approve swag, and promote other admins.
                                    </p>
                                </div>
                                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#121212]">
                                    {omsAdmins.map((admin) => (
                                        <div
                                            key={admin.userId}
                                            className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                                        >
                                            <div>
                                                <span className="font-semibold text-white">{admin.name}</span>
                                                <span className="ml-2 text-xs text-zinc-400">
                                                    {admin.username ? `@${admin.username}` : admin.email}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Badge variant="outline" className="border-white/15 text-zinc-300">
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

                            <section className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-4">
                                <div>
                                    <h2 className="text-base font-bold text-white">Evergreeners Email Invites</h2>
                                    <p className="text-sm text-zinc-400 mt-0.5">
                                        Search a user above and click Invite to email them an account-linking invite.
                                    </p>
                                </div>
                                {omsInvites.length === 0 ? (
                                    <p className="text-sm text-zinc-500">No invites sent yet.</p>
                                ) : (
                                    <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#121212] max-h-64 overflow-y-auto">
                                        {omsInvites.slice(0, 25).map((inv) => (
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
                                                    <Badge variant="outline" className="border-white/15 text-zinc-300 capitalize">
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
                                <section className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-4">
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
                                            className="h-10 rounded-lg border border-white/15 bg-black px-3 text-sm font-medium text-white"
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
                                            className="h-10 rounded-lg border border-white/15 bg-black px-3 text-sm font-medium text-white"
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
                                            className="sm:col-span-2 h-10 bg-black border-white/15"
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
                                            className="h-10 rounded-lg border border-white/15 bg-black px-3 text-sm font-medium text-white"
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
                                            className="flex-1 min-w-[200px] h-10 bg-black border-white/15"
                                        />
                                        <Button
                                            disabled={busy || isSeasonCompleted}
                                            onClick={handleRecordEpisode}
                                            className="h-10 bg-emerald-500 text-black hover:bg-emerald-400 font-semibold"
                                        >
                                            Save Episode
                                        </Button>
                                    </div>
                                </section>
                            )}

                            <div className="space-y-6">
                                {activeSeason && (
                                    <section className="rounded-2xl border border-amber-500/30 bg-[#0B0B0B] p-6 space-y-3">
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
                                                    className="h-9 border-white/15"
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

                                <section className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 flex items-center justify-between gap-4">
                                    <div className="space-y-1">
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
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

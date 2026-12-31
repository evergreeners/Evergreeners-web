import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Compass, Download, IdCard, Loader2, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import { OmsNichePickerCard } from '@/components/oms/OmsNichePickerCard';
import {
    OmsV2AnnouncementModal,
    OmsV2GuideButton,
} from '@/components/oms/OmsV2AnnouncementModal';
import {
    exportOmsBadgePng,
    getInitials,
    OmsMemberPassBadge,
    type OmsBadgeUser,
} from '@/components/oms/OmsMemberPassBadge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSession } from '@/lib/auth-client';
import { omsApi, type OmsNichesPayload, type OmsSeasonPayload } from '@/lib/omsApi';
import { omsKeys, useOmsRealtimeSync } from '@/lib/omsQuery';
import { getFocusLabel, getSubNicheLabel } from '@/lib/omsNiches';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

export default function OmsProfile() {
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = searchParams.get('tab') === 'niches' ? 'niches' : 'pass';
    const setActiveTab = (tab: string) => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                if (tab === 'pass') {
                    next.delete('tab');
                } else {
                    next.set('tab', tab);
                }
                return next;
            },
            { replace: true }
        );
    };

    const queryClient = useQueryClient();
    const { data: session, isPending } = useSession();
    const [downloading, setDownloading] = useState(false);
    const [downloaded, setDownloaded] = useState(false);
    const [acceptingInvite, setAcceptingInvite] = useState(false);
    const [guideOpen, setGuideOpen] = useState(false);
    const [selectedSeasonId, setSelectedSeasonId] = useState<number | undefined>(undefined);
    const badgeFrontRef = useRef<HTMLDivElement | null>(null);

    const user = session?.user as OmsBadgeUser | undefined;

    const meQuery = useQuery({
        queryKey: omsKeys.me(),
        queryFn: () => omsApi.getMe(),
        enabled: Boolean(user),
        staleTime: 60_000,
        refetchOnWindowFocus: false,
    });

    const nichesQuery = useQuery({
        queryKey: omsKeys.niches(selectedSeasonId),
        queryFn: () => omsApi.getNiches(selectedSeasonId),
        enabled: Boolean(user && meQuery.data?.hasAccess && activeTab === 'niches'),
        staleTime: 60_000,
        refetchOnWindowFocus: false,
    });

    useOmsRealtimeSync(Boolean(meQuery.data?.hasAccess));

    const handleAcceptPendingInvite = async (inviteId: number) => {
        setAcceptingInvite(true);
        try {
            await omsApi.acceptInvite({ inviteId });
            toast.success('OMS invite accepted!');
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: omsKeys.me() }),
                queryClient.invalidateQueries({ queryKey: omsKeys.season() }),
            ]);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Unable to accept invite.');
        } finally {
            setAcceptingInvite(false);
        }
    };

    const handleDownloadBadge = async () => {
        setDownloading(true);
        const ok = await exportOmsBadgePng(badgeFrontRef.current, user);
        setDownloading(false);
        if (ok) {
            setDownloaded(true);
            setTimeout(() => setDownloaded(false), 2200);
        }
    };

    const handleNichesSaved = (choices: NonNullable<OmsNichesPayload['myNiches']>) => {
        const activeSeason = nichesQuery.data?.activeSeason ?? null;
        const nichesUpdater = (prev: OmsNichesPayload | undefined) =>
            prev ? { ...prev, myNiches: choices } : prev;
        const seasonUpdater = (prev: OmsSeasonPayload | undefined) => {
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
        };
        queryClient.setQueryData<OmsNichesPayload>(omsKeys.niches(selectedSeasonId), nichesUpdater);
        queryClient.setQueryData<OmsNichesPayload>(omsKeys.niches(undefined), (prev) =>
            prev && (!activeSeason || prev.activeSeason?.id === activeSeason.id)
                ? nichesUpdater(prev)
                : prev
        );
        queryClient.setQueryData<OmsSeasonPayload>(omsKeys.season(selectedSeasonId), seasonUpdater);
        queryClient.setQueryData<OmsSeasonPayload>(omsKeys.season(undefined), (prev) =>
            prev && (!activeSeason || prev.activeSeason?.id === activeSeason.id)
                ? seasonUpdater(prev)
                : prev
        );
        if (activeSeason?.id !== undefined) {
            queryClient.setQueryData<OmsNichesPayload>(omsKeys.niches(activeSeason.id), nichesUpdater);
            queryClient.setQueryData<OmsSeasonPayload>(omsKeys.season(activeSeason.id), seasonUpdater);
        }
        void queryClient.invalidateQueries({ queryKey: omsKeys.me() });
    };

    const me = meQuery.data;
    const pendingInvites = me?.pendingInvites ?? [];
    const pendingSeasonInvite = pendingInvites.find((inv) => inv.seasonId !== null) ?? null;
    const nichesData = nichesQuery.data;
    const activeNicheSeason = nichesData?.activeSeason ?? null;
    const isNicheSeasonLocked = Boolean(
        activeNicheSeason?.lockedAt || activeNicheSeason?.status !== 'draft'
    );

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100 overflow-x-hidden">
            <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-8 sm:py-8 lg:px-10 pb-28 md:pb-16 space-y-5 sm:space-y-6">
                <OmsNav
                    xpBalance={me?.xpBalance}
                    isAdmin={me?.isAdmin}
                    hideNav={Boolean(user && me && !me.hasAccess)}
                />

                {isPending || (user && meQuery.isLoading) ? (
                    <EvergreenersLoader className="py-24" />
                ) : !user ? (
                    <div className="mt-10 mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <ShieldAlert className="h-9 w-9 text-primary mx-auto" />
                        <div className="space-y-2">
                            <h1 className="text-2xl font-bold text-white">Sign in required</h1>
                            <p className="text-sm text-zinc-400">
                                Sign in with your Evergreeners account to view your Open Minds Society ID badge and niches.
                            </p>
                        </div>
                        <Link
                            to={`/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms/profile'))}`}
                            className="inline-block"
                        >
                            <Button className="font-semibold">Sign In to Evergreeners</Button>
                        </Link>
                    </div>
                ) : meQuery.isError ? (
                    <div className="mt-10 mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <ShieldAlert className="h-9 w-9 text-primary mx-auto" />
                        <div className="space-y-2">
                            <h1 className="text-2xl font-bold text-white">Unable to verify OMS pass</h1>
                            <p className="text-sm text-zinc-400">
                                {(meQuery.error as Error)?.message || 'Could not reach the OMS server. Please try again.'}
                            </p>
                        </div>
                        <Button onClick={() => meQuery.refetch()} className="font-semibold">
                            <RefreshCw className="h-4 w-4 mr-1.5" />
                            Retry
                        </Button>
                    </div>
                ) : !me?.hasAccess ? (
                    <div className="mt-10 mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <Lock className="h-9 w-9 text-primary mx-auto" />
                        <div className="space-y-2">
                            <h1 className="text-2xl font-bold text-white">Invite-Only Circle</h1>
                            <p className="text-sm text-zinc-400">
                                You are signed in to Evergreeners, but Open Minds Society is invite-only. An OMS admin must invite you from the Admin dashboard before you can access your pass.
                            </p>
                        </div>
                        {pendingInvites.length > 0 && (
                            <div className="pt-2 space-y-3">
                                <p className="text-xs font-medium text-emerald-400">
                                    You have a pending OMS invitation
                                    {pendingInvites[0].seasonName
                                        ? ` for ${pendingInvites[0].seasonName}`
                                        : ''}
                                    .
                                </p>
                                <Button
                                    onClick={() => handleAcceptPendingInvite(pendingInvites[0].id)}
                                    disabled={acceptingInvite}
                                    className="font-semibold"
                                >
                                    {acceptingInvite ? 'Linking Account...' : 'Accept OMS Invite & Claim Pass'}
                                </Button>
                            </div>
                        )}
                    </div>
                ) : (
                    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
                        <TabsList className="bg-black border border-white/15 p-1 h-auto inline-flex gap-1 rounded-full">
                            <TabsTrigger
                                value="pass"
                                className="rounded-full text-xs sm:text-sm px-3.5 py-1.5 gap-1.5 border-[1.5px] border-transparent text-zinc-400 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none"
                            >
                                <IdCard className="h-3.5 w-3.5" />
                                ID Pass
                            </TabsTrigger>
                            <TabsTrigger
                                value="niches"
                                className="rounded-full text-xs sm:text-sm px-3.5 py-1.5 gap-1.5 border-[1.5px] border-transparent text-zinc-400 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none"
                            >
                                <Compass className="h-3.5 w-3.5" />
                                My Niches
                                {me.myNiches && me.myNiches.length > 0 && (
                                    <span className="ml-0.5 rounded-full border border-primary/40 px-1.5 py-0.2 text-[10px] font-bold text-primary">
                                        {me.myNiches.length}
                                    </span>
                                )}
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="pass" className="mt-0">
                            <div className="grid gap-8 lg:grid-cols-12 items-start">
                                <div className="order-2 lg:order-1 lg:col-span-5 min-w-0 pt-2 lg:pt-8 space-y-6">
                                    <div className="space-y-2">
                                        <p className="text-xs font-bold uppercase tracking-widest text-primary">
                                            Member Profile
                                        </p>
                                        <h1 className="font-serif text-2xl sm:text-5xl font-semibold tracking-tight text-white leading-tight">
                                            Your OMS ID Pass
                                        </h1>
                                        <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                                            Drag your lanyard badge to swing it, tap to flip for the QR code and house rules, or download a copy anytime.
                                        </p>
                                    </div>

                                    <div className="rounded-2xl border border-primary/25 bg-black p-5 space-y-4">
                                        <div className="flex items-center gap-4">
                                            {user.image ? (
                                                <img
                                                    src={user.image}
                                                    alt={user.name || 'Member'}
                                                    className="h-14 w-14 rounded-full border-2 border-primary/70 object-cover shrink-0"
                                                />
                                            ) : (
                                                <div className="h-14 w-14 rounded-full border-2 border-primary/70 bg-primary/15 flex items-center justify-center text-base font-bold text-primary shrink-0">
                                                    {getInitials(user.name)}
                                                </div>
                                            )}
                                            <div className="min-w-0">
                                                <div className="text-lg font-bold text-white truncate">
                                                    {user.name}
                                                </div>
                                                <div className="text-xs text-zinc-400 truncate">
                                                    {user.username ? `@${user.username} · ` : ''}
                                                    {user.email}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-sm">
                                            <div>
                                                <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                                                    OMS XP Balance
                                                </div>
                                                <div className="text-lg font-bold text-primary tabular-nums">
                                                    {me.xpBalance.toLocaleString()} XP
                                                </div>
                                            </div>
                                            <div>
                                                <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                                                    Status
                                                </div>
                                                <div className="text-sm font-semibold text-white">
                                                    {me.isAdmin ? 'Admin · Circle Member' : 'Verified Member'}
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="rounded-2xl border border-primary/25 bg-black p-5 space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 text-sm font-semibold text-white">
                                                <Compass className="h-4 w-4 text-primary shrink-0" />
                                                <span>Saved Niche Priorities</span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setActiveTab('niches')}
                                                className="text-xs font-semibold text-primary hover:text-white transition-colors"
                                            >
                                                Manage Niches →
                                            </button>
                                        </div>
                                        {me.myNiches && me.myNiches.length > 0 ? (
                                            <div className="flex flex-wrap gap-1.5">
                                                {[...me.myNiches]
                                                    .sort((a, b) => a.priority - b.priority)
                                                    .slice(0, 6)
                                                    .map((choice) => (
                                                        <span
                                                            key={`${choice.focusId}:${choice.subNicheId}`}
                                                            title={getFocusLabel(choice.focusId)}
                                                            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-200"
                                                        >
                                                            <span className="font-mono text-primary">
                                                                #{choice.priority}
                                                            </span>
                                                            <span>{getSubNicheLabel(choice.subNicheId)}</span>
                                                        </span>
                                                    ))}
                                                {me.myNiches.length > 6 && (
                                                    <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-400">
                                                        +{me.myNiches.length - 6} more
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            <p className="text-xs text-zinc-400">
                                                No niches saved yet. Open the My Niches tab to pick your Focus &amp; Sub-Niche priorities.
                                            </p>
                                        )}
                                    </div>

                                    <motion.button
                                        type="button"
                                        onClick={handleDownloadBadge}
                                        disabled={downloading}
                                        whileHover={{ y: -1 }}
                                        whileTap={{ scale: 0.985 }}
                                        className="group relative w-full overflow-hidden rounded-2xl border border-primary/40 bg-gradient-to-b from-primary/20 via-primary/10 to-black p-4 text-left transition-all hover:border-primary/80 hover:shadow-[0_0_28px_-6px_rgba(34,197,94,0.45)] disabled:opacity-60"
                                    >
                                        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
                                        <div className="flex items-center justify-between gap-4">
                                            <div className="flex items-center gap-3.5 min-w-0">
                                                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-primary/40 bg-primary text-black shadow-sm transition-transform group-hover:scale-105">
                                                    {downloading ? (
                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                    ) : downloaded ? (
                                                        <Check className="h-4 w-4" />
                                                    ) : (
                                                        <Download className="h-4 w-4" />
                                                    )}
                                                </span>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-bold text-white tracking-tight">
                                                        {downloading
                                                            ? 'Rendering ID Pass...'
                                                            : downloaded
                                                            ? 'ID Pass Saved'
                                                            : 'Download OMS ID Pass'}
                                                    </div>
                                                    <div className="text-xs text-zinc-400 flex items-center gap-2 flex-wrap">
                                                        <span>High-resolution PNG · Front badge</span>
                                                        <span className="text-[9px] font-semibold uppercase tracking-wider text-primary whitespace-nowrap">PNG · 3x</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </motion.button>
                                </div>

                                <div className="order-1 lg:order-2 lg:col-span-7 w-full min-w-0">
                                    <OmsMemberPassBadge
                                        user={user}
                                        badgeFrontRef={badgeFrontRef}
                                    />
                                    <div className="mt-4 flex justify-end">
                                        <OmsV2GuideButton onClick={() => setGuideOpen(true)} />
                                    </div>
                                </div>
                            </div>
                        </TabsContent>

                        <TabsContent value="niches" className="mt-0 space-y-5">
                            <header className="flex flex-col gap-4 border-b border-primary/25 pb-5 sm:flex-row sm:items-center sm:justify-between">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <Compass className="h-5 w-5 text-primary shrink-0" />
                                        <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-white">
                                            Focus &amp; Sub-Niche Priorities
                                        </h1>
                                    </div>
                                    <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl">
                                        Choose the areas you want to compete in and rank them in priority order. Your picks guide the OMS v2 niche-matched draw.
                                    </p>
                                </div>

                                {nichesData && nichesData.seasons.length > 1 && activeNicheSeason && (
                                    <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400 shrink-0">
                                        Season
                                        <select
                                            aria-label="Select OMS season"
                                            value={activeNicheSeason.id}
                                            onChange={(e) => setSelectedSeasonId(Number(e.target.value))}
                                            className="h-9 rounded-lg border border-primary/25 bg-black px-3 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                        >
                                            {nichesData.seasons.map((season) => (
                                                <option key={season.id} value={season.id}>
                                                    {season.name} ({season.status}
                                                    {season.isClosedTest ? ' · Closed Test' : ''})
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                            </header>

                            {nichesQuery.isLoading ? (
                                <EvergreenersLoader label="Loading your niches..." />
                            ) : nichesQuery.isError ? (
                                <div className="rounded-2xl border border-primary/25 bg-black p-8 text-center space-y-4">
                                    <p className="text-sm text-zinc-400">
                                        {(nichesQuery.error as Error)?.message || 'Unable to load your niches.'}
                                    </p>
                                    <Button onClick={() => nichesQuery.refetch()} size="sm">
                                        <RefreshCw className="h-4 w-4 mr-1.5" />
                                        Retry
                                    </Button>
                                </div>
                            ) : activeNicheSeason ? (
                                <OmsNichePickerCard
                                    seasonId={activeNicheSeason.id}
                                    seasonName={activeNicheSeason.name}
                                    locked={isNicheSeasonLocked}
                                    initialChoices={nichesData?.myNiches ?? me.myNiches ?? []}
                                    focusCatalogue={nichesData?.focusCatalogue}
                                    onSaved={handleNichesSaved}
                                />
                            ) : (
                                <div className="rounded-2xl border border-primary/25 bg-black p-8 text-center text-sm text-zinc-400">
                                    No active OMS season found yet. Your saved niches will appear here once a season is created.
                                </div>
                            )}
                        </TabsContent>
                    </Tabs>
                )}
            </div>

            <OmsV2AnnouncementModal
                userId={user?.id}
                eligible={Boolean(pendingSeasonInvite)}
                seasonId={pendingSeasonInvite?.seasonId}
                seasonName={pendingSeasonInvite?.seasonName}
                isAdmin={Boolean(me?.isAdmin)}
                open={guideOpen}
                onOpenChange={setGuideOpen}
                onPickNiches={() => setActiveTab('niches')}
            />
        </div>
    );
}

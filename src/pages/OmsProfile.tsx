import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Compass, Download, Loader2, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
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
import { useSession } from '@/lib/auth-client';
import { omsApi } from '@/lib/omsApi';
import { omsKeys, useOmsRealtimeSync } from '@/lib/omsQuery';
import { getFocusLabel, getSubNicheLabel } from '@/lib/omsNiches';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

export default function OmsProfile() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { data: session, isPending } = useSession();
    const [downloading, setDownloading] = useState(false);
    const [downloaded, setDownloaded] = useState(false);
    const [acceptingInvite, setAcceptingInvite] = useState(false);
    const [guideOpen, setGuideOpen] = useState(false);
    const badgeFrontRef = useRef<HTMLDivElement | null>(null);

    const user = session?.user as OmsBadgeUser | undefined;

    const meQuery = useQuery({
        queryKey: omsKeys.me(),
        queryFn: () => omsApi.getMe(),
        enabled: Boolean(user),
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
                queryClient.invalidateQueries({ queryKey: ['oms-me'] }),
                queryClient.invalidateQueries({ queryKey: ['oms-season'] }),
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

    const me = meQuery.data;
    const pendingInvites = me?.pendingInvites ?? [];
    const pendingSeasonInvite = pendingInvites.find((inv) => inv.seasonId !== null) ?? null;

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100 overflow-x-hidden">
            <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-8 sm:py-8 lg:px-10 pb-28 md:pb-16">
                <OmsNav xpBalance={me?.xpBalance} isAdmin={me?.isAdmin} />

                {isPending || (user && meQuery.isLoading) ? (
                    <EvergreenersLoader className="py-24" />
                ) : !user ? (
                    <div className="mt-10 mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <ShieldAlert className="h-9 w-9 text-primary mx-auto" />
                        <div className="space-y-2">
                            <h1 className="text-2xl font-bold text-white">Sign in required</h1>
                            <p className="text-sm text-zinc-400">
                                Sign in with your Evergreeners account to view your Open Minds Society ID badge.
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
                    <div className="grid gap-8 lg:grid-cols-12 items-start">
                        <div className="order-2 lg:order-1 lg:col-span-5 min-w-0 pt-2 lg:pt-12 space-y-6">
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
                                            className="h-14 w-14 rounded-full border-2 border-primary/70 object-cover"
                                        />
                                    ) : (
                                        <div className="h-14 w-14 rounded-full border-2 border-primary/70 bg-primary/15 flex items-center justify-center text-base font-bold text-primary">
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
                                    <Link
                                        to={getOmsRoutePath('/oms/niches')}
                                        className="text-xs font-semibold text-primary hover:text-white transition-colors"
                                    >
                                        Edit
                                    </Link>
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
                                        No niches saved yet. Pick your Focus &amp; Sub-Niche priorities so they carry across seasons.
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
                onPickNiches={() => navigate(getOmsRoutePath('/oms/niches'))}
            />
        </div>
    );
}

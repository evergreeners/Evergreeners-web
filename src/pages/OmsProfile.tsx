import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Download, Loader2, ShieldAlert } from 'lucide-react';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import {
    exportOmsBadgePng,
    getInitials,
    OmsMemberPassBadge,
    type OmsBadgeUser,
} from '@/components/oms/OmsMemberPassBadge';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi } from '@/lib/omsApi';
import { getCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

export default function OmsProfile() {
    const { data: session, isPending } = useSession();
    const [downloading, setDownloading] = useState(false);
    const [downloaded, setDownloaded] = useState(false);
    const badgeFrontRef = useRef<HTMLDivElement | null>(null);

    const user = session?.user as OmsBadgeUser | undefined;

    const overviewQuery = useQuery({
        queryKey: ['oms-season-overview-profile'],
        queryFn: () => omsApi.getSeasonOverview(),
        enabled: Boolean(user),
    });

    const handleDownloadBadge = async () => {
        setDownloading(true);
        const ok = await exportOmsBadgePng(badgeFrontRef.current, user);
        setDownloading(false);
        if (ok) {
            setDownloaded(true);
            setTimeout(() => setDownloaded(false), 2200);
        }
    };

    const viewer = overviewQuery.data?.viewer;
    const effectiveXp =
        typeof viewer?.xpBalance === 'number'
            ? viewer.xpBalance
            : getCachedOmsIdentity().xpBalance;

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100">
            <div className="mx-auto w-full max-w-[1440px] px-4 pt-6 sm:px-8 lg:px-10 pb-28 md:pb-16">
                <OmsNav xpBalance={viewer?.xpBalance} isAdmin={viewer?.isAdmin} />

                {isPending ? (
                    <EvergreenersLoader className="py-24" />
                ) : !user ? (
                    <div className="mt-10 mx-auto max-w-xl rounded-2xl border border-white/15 bg-[#0B0B0B] p-8 sm:p-10 text-center space-y-5">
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
                ) : (
                    <div className="grid gap-8 lg:grid-cols-12 items-start">
                        <div className="order-2 lg:order-1 lg:col-span-5 pt-2 lg:pt-12 space-y-6">
                            <div className="space-y-2">
                                <p className="text-xs font-bold uppercase tracking-widest text-primary">
                                    Member Profile
                                </p>
                                <h1 className="font-serif text-3xl sm:text-5xl font-semibold tracking-tight text-white leading-tight">
                                    Your OMS ID Pass
                                </h1>
                                <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                                    Drag your lanyard badge to swing it, tap to flip for the QR code and house rules, or download a copy anytime.
                                </p>
                            </div>

                            <div className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-5 space-y-4">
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
                                            {typeof effectiveXp === 'number'
                                                ? `${effectiveXp.toLocaleString()} XP`
                                                : '—'}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                                            Status
                                        </div>
                                        <div className="text-sm font-semibold text-white">
                                            {viewer?.isAdmin ? 'Admin · Circle Member' : 'Verified Member'}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <motion.button
                                type="button"
                                onClick={handleDownloadBadge}
                                disabled={downloading}
                                whileHover={{ y: -1 }}
                                whileTap={{ scale: 0.985 }}
                                className="group relative w-full overflow-hidden rounded-2xl border border-primary/40 bg-gradient-to-b from-primary/20 via-primary/10 to-[#090b0a] p-4 text-left transition-all hover:border-primary/80 hover:shadow-[0_0_28px_-6px_rgba(34,197,94,0.45)] disabled:opacity-60"
                            >
                                <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-3.5">
                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-primary/40 bg-primary text-black shadow-sm transition-transform group-hover:scale-105">
                                            {downloading ? (
                                                <Loader2 className="h-5 w-5 animate-spin" />
                                            ) : downloaded ? (
                                                <Check className="h-5 w-5" />
                                            ) : (
                                                <Download className="h-5 w-5" />
                                            )}
                                        </span>
                                        <div>
                                            <div className="text-sm font-bold text-white tracking-tight">
                                                {downloading
                                                    ? 'Rendering ID Pass...'
                                                    : downloaded
                                                    ? 'ID Pass Saved'
                                                    : 'Download OMS ID Pass'}
                                            </div>
                                            <div className="text-xs text-zinc-400">
                                                High-resolution PNG · Front badge
                                            </div>
                                        </div>
                                    </div>
                                    <span className="rounded-full border border-white/10 bg-black/50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                                        PNG · 3x
                                    </span>
                                </div>
                            </motion.button>
                        </div>

                        <div className="order-1 lg:order-2 lg:col-span-7 w-full">
                            <OmsMemberPassBadge
                                user={user}
                                badgeFrontRef={badgeFrontRef}
                            />
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

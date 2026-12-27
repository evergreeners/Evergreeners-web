import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Gift, ShieldAlert, Swords } from 'lucide-react';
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
import { getOmsRoutePath } from '@/lib/omsSubdomain';

export default function OmsProfile() {
    const { data: session, isPending } = useSession();
    const [downloading, setDownloading] = useState(false);
    const badgeFrontRef = useRef<HTMLDivElement | null>(null);

    const user = session?.user as OmsBadgeUser | undefined;

    const overviewQuery = useQuery({
        queryKey: ['oms-season-overview-profile'],
        queryFn: () => omsApi.getSeasonOverview(),
        enabled: Boolean(user),
    });

    const handleDownloadBadge = async () => {
        setDownloading(true);
        await exportOmsBadgePng(badgeFrontRef.current, user);
        setDownloading(false);
    };

    const viewer = overviewQuery.data?.viewer;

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
                                            {typeof viewer?.xpBalance === 'number'
                                                ? `${viewer.xpBalance.toLocaleString()} XP`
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

                            <div className="flex flex-wrap items-center gap-3">
                                <Button
                                    onClick={handleDownloadBadge}
                                    disabled={downloading}
                                    className="font-semibold h-11 px-5"
                                >
                                    <Download className="h-4 w-4 mr-1.5" />
                                    {downloading ? 'Saving...' : 'Download ID'}
                                </Button>
                                <Link to={getOmsRoutePath('/oms/season')}>
                                    <Button
                                        variant="outline"
                                        className="border-white/15 font-semibold h-11 px-5"
                                    >
                                        <Swords className="h-4 w-4 mr-1.5" />
                                        Season Hub
                                    </Button>
                                </Link>
                                <Link to={getOmsRoutePath('/oms/rewards')}>
                                    <Button
                                        variant="outline"
                                        className="border-white/15 font-semibold h-11 px-5"
                                    >
                                        <Gift className="h-4 w-4 mr-1.5" />
                                        Swag
                                    </Button>
                                </Link>
                            </div>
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

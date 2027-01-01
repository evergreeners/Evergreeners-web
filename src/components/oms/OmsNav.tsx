import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { OmsIcon } from '@/components/oms/OmsIcon';

const OmsV2AnnouncementModal = lazy(() =>
    import('@/components/oms/OmsV2AnnouncementModal').then((m) => ({
        default: m.OmsV2AnnouncementModal,
    }))
);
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
import { signOut, useSession } from '@/lib/auth-client';
import { resetOmsAuthTokenCache } from '@/lib/omsApi';
import { omsKeys, prefetchOmsRoute } from '@/lib/omsQuery';
import {
    clearCachedOmsIdentity,
    getCachedOmsIdentity,
    setCachedOmsIdentity,
    subscribeOmsIdentity,
} from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';
import { cn } from '@/lib/utils';

interface OmsNavProps {
    isLight?: boolean;
    className?: string;
    xpBalance?: number | null;
    isAdmin?: boolean;
    minimal?: boolean;
    hideNav?: boolean;
    onOpenGuide?: () => void;
}

const PRIMARY_SECTIONS = [
    { to: '/oms/season', query: '?tab=workspace', id: 'season', label: 'Season', iconName: 'swords' },
    { to: '/oms/season', query: '?tab=standings', id: 'leaderboard', label: 'Leaderboard', iconName: 'emoji_events' },
    { to: '/oms/rewards', query: '', id: 'rewards', label: 'Swag', iconName: 'redeem' },
    { to: '/oms/profile', query: '', id: 'profile', label: 'Profile', iconName: 'person' },
] as const;

export function OmsNav({
    isLight = false,
    className,
    xpBalance,
    isAdmin,
    minimal = false,
    hideNav = false,
    onOpenGuide,
}: OmsNavProps) {
    const { pathname, search } = useLocation();
    const queryClient = useQueryClient();
    const { data: session, isPending: sessionPending } = useSession();
    const [logoutOpen, setLogoutOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const [internalGuideOpen, setInternalGuideOpen] = useState(false);

    const landingHref = getOmsRoutePath('/oms');
    const rewardsHref = getOmsRoutePath('/oms/rewards');
    const adminHref = getOmsRoutePath('/oms/admin');

    const [cached, setCached] = useState(getCachedOmsIdentity);

    useEffect(() => {
        return subscribeOmsIdentity(setCached);
    }, []);

    useEffect(() => {
        const updates: Partial<{ xpBalance: number | null; isAdmin: boolean }> = {};
        if (typeof xpBalance === 'number') {
            updates.xpBalance = xpBalance;
        }
        if (isAdmin === true) {
            updates.isAdmin = true;
        }
        if (Object.keys(updates).length > 0) {
            setCachedOmsIdentity(updates);
        }
    }, [xpBalance, isAdmin]);

    const effectiveXp = typeof xpBalance === 'number' ? xpBalance : cached.xpBalance;
    const effectiveAdmin = Boolean(isAdmin || cached.isAdmin);
    const isSignedIn = Boolean(session?.user);

    const desktopNavSections = effectiveAdmin
        ? [...PRIMARY_SECTIONS, { to: '/oms/admin', query: '', id: 'admin', label: 'Admin', iconName: 'admin_panel_settings' } as const]
        : PRIMARY_SECTIONS;

    const showMobileBottomNav = !minimal && !hideNav && isSignedIn;

    const isSeasonRoute = pathname === getOmsRoutePath('/oms/season') || pathname === '/oms/season' || pathname === '/season';
    const activeSeasonTab = isSeasonRoute ? new URLSearchParams(search).get('tab') || 'workspace' : null;
    const isAdminRoute = pathname.startsWith(adminHref) || pathname.startsWith('/oms/admin');

    const isSectionActive = (item: (typeof desktopNavSections)[number]) => {
        if (item.id === 'leaderboard') {
            return isSeasonRoute && activeSeasonTab === 'standings';
        }
        if (item.id === 'season') {
            return isSeasonRoute && activeSeasonTab !== 'standings';
        }
        if (item.id === 'profile') {
            return (
                pathname.startsWith(getOmsRoutePath('/oms/profile')) ||
                pathname.startsWith('/oms/profile') ||
                pathname.startsWith(getOmsRoutePath('/oms/niches')) ||
                pathname.startsWith('/oms/niches')
            );
        }
        const targetTo = getOmsRoutePath(item.to);
        return pathname.startsWith(targetTo) || pathname.startsWith(item.to);
    };

    const handleConfirmLogout = async () => {
        setLoggingOut(true);
        try {
            await signOut();
            clearCachedOmsIdentity();
            resetOmsAuthTokenCache();
            queryClient.removeQueries({ queryKey: omsKeys.all });
            setLogoutOpen(false);
            toast.success('Signed out of Open Minds Society');
            try {
                window.location.href = landingHref;
            } catch {
                // Safe fallback in test environments where navigation is unimplemented
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to log out. Please try again.');
        } finally {
            setLoggingOut(false);
        }
    };

    const loginHref = `/login?redirect=${encodeURIComponent(pathname || landingHref)}`;

    return (
        <>
            <header
                aria-label="OMS Navigation"
                className={cn(
                    'font-oms relative z-40 flex items-center justify-between gap-1.5 sm:gap-4 rounded-full border px-3 sm:px-6 py-2 sm:py-2.5 min-w-0 transition-all duration-300',
                    isLight
                        ? 'bg-white/85 backdrop-blur-xl border-stone-200/90 shadow-lg shadow-stone-900/10 hover:border-stone-300'
                        : 'glass-nav border-white/10 bg-black/60 shadow-2xl shadow-black/50 hover:border-primary/25 hover:bg-black/70',
                    className
                )}
            >
                {/* Brand */}
                <Link
                    to={landingHref}
                    style={{ fontFamily: "'Caveat', cursive" }}
                    className={cn(
                        'text-base sm:text-2xl lg:text-3xl font-bold tracking-wide transition-colors whitespace-nowrap truncate min-w-0',
                        isLight ? 'text-stone-950' : 'text-white'
                    )}
                >
                    Open Minds <span className="text-primary">Society</span>
                </Link>

                {!minimal && (
                    <>
                        {/* Center Desktop Pill Nav (only when signed in and has OMS access) */}
                        {!hideNav && isSignedIn && (
                            <nav
                                aria-label="OMS Desktop Navigation"
                                className={cn(
                                    'hidden md:flex items-center gap-1 rounded-full border p-1',
                                    isLight
                                        ? 'border-stone-200 bg-stone-100/80'
                                        : 'border-white/10 bg-white/[0.04]'
                                )}
                            >
                                {desktopNavSections.map((item) => {
                                    const targetTo = `${getOmsRoutePath(item.to)}${item.query}`;
                                    const active = isSectionActive(item);
                                    return (
                                        <Link
                                            key={item.id}
                                            to={targetTo}
                                            onMouseEnter={() => prefetchOmsRoute(queryClient, item.to)}
                                            onFocus={() => prefetchOmsRoute(queryClient, item.to)}
                                            className={cn(
                                                'inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-all duration-200',
                                                active
                                                    ? isLight
                                                        ? 'border-primary bg-transparent text-stone-950'
                                                        : 'border-primary bg-transparent text-white'
                                                    : isLight
                                                    ? 'border-transparent text-stone-600 hover:bg-white hover:text-stone-950'
                                                    : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-white'
                                            )}
                                        >
                                            <OmsIcon
                                                name={item.iconName}
                                                filled={active}
                                                className={cn(
                                                    'text-[16px]',
                                                    active && 'text-primary'
                                                )}
                                            />
                                            <span>{item.label}</span>
                                        </Link>
                                    );
                                })}
                            </nav>
                        )}

                        {/* Right Actions: Mobile Admin, XP Pill, Auth */}
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
                            {!hideNav && isSignedIn && effectiveAdmin && (
                                <Link
                                    to={adminHref}
                                    aria-label="Admin"
                                    title="OMS Admin"
                                    onTouchStart={() => prefetchOmsRoute(queryClient, '/oms/admin')}
                                    className={cn(
                                        'md:hidden inline-flex h-8 items-center justify-center gap-1 rounded-full border-[1.5px] px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors shrink-0',
                                        isAdminRoute
                                            ? isLight
                                                ? 'border-primary bg-transparent text-stone-950'
                                                : 'border-primary bg-transparent text-white'
                                            : isLight
                                            ? 'border-stone-200 bg-white text-stone-700 hover:border-primary/50'
                                            : 'border-white/15 bg-transparent text-zinc-200 hover:border-primary/60 hover:text-white'
                                    )}
                                >
                                    <OmsIcon name="admin_panel_settings" filled={isAdminRoute} className={cn('text-[15px]', isAdminRoute && 'text-primary')} />
                                    <span>Admin</span>
                                </Link>
                            )}
                            {!hideNav && isSignedIn && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (onOpenGuide) {
                                            onOpenGuide();
                                        } else {
                                            setInternalGuideOpen(true);
                                        }
                                    }}
                                    aria-label="Season Guide"
                                    title="Season Guide"
                                    className={cn(
                                        'inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors shrink-0',
                                        isLight
                                            ? 'text-stone-500 hover:text-stone-950 hover:bg-stone-100'
                                            : 'text-zinc-400 hover:text-primary hover:bg-white/[0.06]'
                                    )}
                                >
                                    <OmsIcon name="info" className="text-[20px]" />
                                </button>
                            )}
                            {!hideNav && isSignedIn && typeof effectiveXp === 'number' && (
                                <Link
                                    to={rewardsHref}
                                    className={cn(
                                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] sm:px-2.5 sm:py-1 sm:text-xs font-bold tabular-nums whitespace-nowrap transition-colors',
                                        isLight
                                            ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20'
                                            : 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:text-emerald-300'
                                    )}
                                >
                                    {effectiveXp.toLocaleString()} XP
                                </Link>
                            )}

                            {isSignedIn ? (
                                <button
                                    type="button"
                                    aria-label="Log out"
                                    title="Log out"
                                    onClick={() => setLogoutOpen(true)}
                                    className={cn(
                                        'inline-flex h-8 sm:h-9 items-center justify-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-semibold whitespace-nowrap transition-colors shrink-0',
                                        isLight
                                            ? 'border-stone-200 bg-white text-stone-700 hover:border-red-300 hover:bg-red-50 hover:text-red-600'
                                            : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300'
                                    )}
                                >
                                    <OmsIcon name="logout" className="text-[15px]" />
                                    <span className="hidden sm:inline">Log out</span>
                                </button>
                            ) : (
                                !sessionPending && (
                                    <Link
                                        to={loginHref}
                                        className={cn(
                                            'inline-flex h-8 sm:h-9 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition-colors shrink-0',
                                            isLight
                                                ? 'border-primary/40 bg-primary/10 text-emerald-800 hover:bg-primary/20'
                                                : 'border-primary/40 bg-primary/15 text-emerald-200 hover:bg-primary/25 hover:text-white'
                                        )}
                                    >
                                        <OmsIcon name="login" className="text-[15px]" />
                                        <span>Sign in</span>
                                    </Link>
                                )
                            )}
                        </div>
                    </>
                )}
            </header>

            {/* Logout Confirmation Dialog */}
            <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
                <AlertDialogContent
                    className={cn(
                        isLight
                            ? 'bg-white border-stone-200 text-stone-900'
                            : 'bg-zinc-950 border-white/15 text-zinc-100'
                    )}
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle>Log out of Open Minds Society?</AlertDialogTitle>
                        <AlertDialogDescription
                            className={cn(isLight ? 'text-stone-600' : 'text-zinc-400')}
                        >
                            You will be signed out of your Evergreeners session on this device.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            disabled={loggingOut}
                            className={cn(
                                isLight
                                    ? 'border-stone-200 text-stone-700'
                                    : 'border-white/15 bg-transparent text-zinc-200 hover:bg-white/10'
                            )}
                        >
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={loggingOut}
                            onClick={(e) => {
                                e.preventDefault();
                                void handleConfirmLogout();
                            }}
                            className="bg-red-600 text-white hover:bg-red-500"
                        >
                            {loggingOut ? 'Logging out...' : 'Log out'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {showMobileBottomNav && (
                <>
                    {/* SVG Refraction Filter for Apple Liquid Glass */}
                    <svg
                        aria-hidden="true"
                        className="pointer-events-none fixed h-0 w-0 overflow-hidden"
                    >
                        <defs>
                            <filter id="oms-liquid-glass" x="-10%" y="-10%" width="120%" height="120%">
                                <feTurbulence
                                    type="fractalNoise"
                                    baseFrequency="0.015 0.022"
                                    numOctaves="2"
                                    seed="11"
                                    result="noise"
                                />
                                <feGaussianBlur in="noise" stdDeviation="3.5" result="smoothNoise" />
                                <feDisplacementMap
                                    in="SourceGraphic"
                                    in2="smoothNoise"
                                    scale="26"
                                    xChannelSelector="R"
                                    yChannelSelector="G"
                                />
                            </filter>
                        </defs>
                    </svg>

                    {/* Mobile Floating Nav (shown on all OMS pages including Admin) */}
                    <nav
                        aria-label="OMS Mobile Navigation"
                        className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-50 flex justify-center pointer-events-none"
                    >
                        <div
                            className={cn(
                                'pointer-events-auto relative flex w-full max-w-md items-center justify-between gap-0.5 rounded-full border p-1 shadow-2xl shadow-black/50',
                                isLight
                                    ? 'oms-liquid-glass-light border-primary/45'
                                    : 'glass-nav border-primary/20 bg-primary/10'
                            )}
                        >
                            {PRIMARY_SECTIONS.map((item) => {
                                const targetTo = `${getOmsRoutePath(item.to)}${item.query}`;
                                const active = isSectionActive(item);
                                return (
                                    <Link
                                        key={item.id}
                                        to={targetTo}
                                        onTouchStart={() => prefetchOmsRoute(queryClient, item.to)}
                                        className={cn(
                                            'flex-1 min-w-0 relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 px-1 text-[10px] font-semibold leading-tight whitespace-nowrap transition-all duration-200 border-[1.5px]',
                                            active
                                                ? isLight
                                                    ? 'border-primary bg-transparent text-stone-950'
                                                    : 'border-primary bg-transparent text-white'
                                                : isLight
                                                ? 'border-transparent text-stone-700 hover:text-stone-950'
                                                : 'border-transparent text-zinc-200 hover:text-white'
                                        )}
                                    >
                                        <OmsIcon
                                            name={item.iconName}
                                            filled={active}
                                            className={cn(
                                                'text-[18px]',
                                                active && 'text-primary'
                                            )}
                                        />
                                        <span className="truncate max-w-full">{item.label}</span>
                                    </Link>
                                );
                            })}
                        </div>
                    </nav>
                </>
            )}

            {!onOpenGuide && internalGuideOpen && (
                <Suspense fallback={null}>
                    <OmsV2AnnouncementModal
                        userId={session?.user?.id ?? null}
                        eligible={false}
                        isAdmin={effectiveAdmin}
                        open={internalGuideOpen}
                        onOpenChange={setInternalGuideOpen}
                    />
                </Suspense>
            )}
        </>
    );
}

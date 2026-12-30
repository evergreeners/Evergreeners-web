import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Gift, HelpCircle, Shield, Swords, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getOmsRoutePath } from '@/lib/omsSubdomain';
import { prefetchOmsRoute } from '@/lib/omsQuery';
import {
    getCachedOmsIdentity,
    setCachedOmsIdentity,
    subscribeOmsIdentity,
} from '@/lib/omsSessionCache';

interface OmsNavProps {
    isLight?: boolean;
    className?: string;
    xpBalance?: number | null;
    isAdmin?: boolean;
    minimal?: boolean;
}

const PRIMARY_SECTIONS = [
    { to: '/oms/season', label: 'Season', icon: Swords },
    { to: '/oms/rewards', label: 'Swag', icon: Gift },
    { to: '/oms/profile', label: 'Profile', icon: User },
] as const;

export function OmsNav({ isLight = false, className, xpBalance, isAdmin, minimal = false }: OmsNavProps) {
    const { pathname } = useLocation();
    const queryClient = useQueryClient();
    const homeHref = getOmsRoutePath('/oms/season');
    const helpHref = getOmsRoutePath('/oms/help');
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

    const desktopSections = effectiveAdmin
        ? [...PRIMARY_SECTIONS, { to: '/oms/admin', label: 'Admin', icon: Shield } as const]
        : PRIMARY_SECTIONS;

    const isHelpActive = pathname === helpHref || pathname === '/oms/help' || pathname === '/help';
    const isAdminActive = pathname === adminHref || pathname === '/oms/admin' || pathname === '/admin';
    const showMobileBottomNav = !minimal && !isAdminActive;

    const isSectionActive = (to: string) => {
        const targetTo = getOmsRoutePath(to);
        if (to === '/oms/season') {
            return pathname === targetTo || pathname === '/' || pathname === '/oms';
        }
        return pathname.startsWith(targetTo);
    };

    return (
        <>
            <header
                aria-label="OMS Navigation"
                className={cn(
                    'font-oms relative z-40 flex items-center justify-between gap-2 sm:gap-3 border-b pb-3 sm:pb-4 min-w-0',
                    isLight ? 'border-stone-200' : 'border-white/15',
                    className
                )}
            >
                <Link
                    to={homeHref}
                    style={{ fontFamily: "'Caveat', cursive" }}
                    className={cn(
                        'text-lg sm:text-3xl font-bold tracking-wide transition-colors shrink-0',
                        isLight ? 'text-stone-950' : 'text-white'
                    )}
                >
                    Open Minds <span className="text-primary">Society</span>
                </Link>

                {!minimal && (
                    <div className="flex items-center gap-1.5 sm:gap-5 min-w-0 shrink-0">
                    <nav className="hidden md:flex items-center gap-6">
                        {desktopSections.map((item) => {
                            const targetTo = getOmsRoutePath(item.to);
                            const active = isSectionActive(item.to);
                            return (
                                <Link
                                    key={item.to}
                                    to={targetTo}
                                    onMouseEnter={() => prefetchOmsRoute(queryClient, item.to)}
                                    onFocus={() => prefetchOmsRoute(queryClient, item.to)}
                                    className={cn(
                                        'relative py-1 text-[15px] font-semibold transition-colors',
                                        active
                                            ? isLight
                                                ? 'text-stone-950'
                                                : 'text-white'
                                            : isLight
                                            ? 'text-stone-500 hover:text-stone-950'
                                            : 'text-zinc-400 hover:text-white'
                                    )}
                                >
                                    {item.label}
                                    {active && (
                                        <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-primary" />
                                    )}
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Mobile Admin button in top header */}
                    {effectiveAdmin && (
                        <Link
                            to={adminHref}
                            aria-label="OMS Admin"
                            className={cn(
                                'md:hidden inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors',
                                isAdminActive
                                    ? 'border-primary/70 bg-primary/15 text-white'
                                    : isLight
                                    ? 'border-stone-300 text-stone-700'
                                    : 'border-white/20 text-zinc-300 hover:text-white'
                            )}
                        >
                            <Shield className={cn('h-3 w-3', isAdminActive && 'text-primary')} />
                            <span>Admin</span>
                        </Link>
                    )}

                    {/* Help / How OMS Works icon */}
                    <Link
                        to={helpHref}
                        aria-label="How OMS works"
                        title="How OMS works"
                        className={cn(
                            'inline-flex items-center justify-center rounded-full p-1.5 transition-colors',
                            isHelpActive
                                ? 'text-primary bg-primary/10'
                                : isLight
                                ? 'text-stone-500 hover:text-stone-950'
                                : 'text-zinc-400 hover:text-white'
                        )}
                    >
                        <HelpCircle className="h-5 w-5" />
                    </Link>

                    {typeof effectiveXp === 'number' && (
                        <div
                            className={cn(
                                'flex items-center pl-2 sm:pl-3 border-l',
                                isLight ? 'border-stone-200' : 'border-white/15'
                            )}
                        >
                            <Link
                                to={getOmsRoutePath('/oms/rewards')}
                                className={cn(
                                    'text-xs sm:text-sm font-bold tabular-nums transition-colors whitespace-nowrap',
                                    isLight
                                        ? 'text-emerald-700 hover:text-emerald-900'
                                        : 'text-primary hover:text-emerald-300'
                                )}
                            >
                                {effectiveXp.toLocaleString()} XP
                            </Link>
                        </div>
                    )}
                    </div>
                )}
            </header>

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

            {/* Mobile Floating Nav (Season & Swag only) */}
            <nav
                aria-label="OMS Mobile Navigation"
                className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
            >
                <div
                    className={cn(
                        'pointer-events-auto relative flex items-center gap-1.5 rounded-full border p-1.5 shadow-2xl shadow-black/50',
                        isLight
                            ? 'oms-liquid-glass-light border-primary/45'
                            : 'glass-nav border-primary/20 bg-primary/10'
                    )}
                >
                    {PRIMARY_SECTIONS.map((item) => {
                        const Icon = item.icon;
                        const targetTo = getOmsRoutePath(item.to);
                        const active = isSectionActive(item.to);
                        return (
                            <Link
                                key={item.to}
                                to={targetTo}
                                onTouchStart={() => prefetchOmsRoute(queryClient, item.to)}
                                className={cn(
                                    'relative flex items-center gap-1.5 sm:gap-2 rounded-full px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-200 border',
                                    active
                                        ? isLight
                                            ? 'border-primary/70 bg-primary/15 text-stone-950'
                                            : 'border-primary/70 bg-primary/15 text-white'
                                        : isLight
                                        ? 'border-transparent text-stone-700 hover:text-stone-950'
                                        : 'border-transparent text-zinc-200 hover:text-white'
                                )}
                            >
                                <Icon className={cn('h-4 w-4 shrink-0', active && 'text-primary')} />
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </div>
            </nav>
                </>
            )}
        </>
    );
}

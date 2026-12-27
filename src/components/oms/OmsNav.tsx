import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Gift, Home, Shield, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getOmsRoutePath } from '@/lib/omsSubdomain';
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
}

const BASE_SECTIONS = [
    { to: '/oms', label: 'Lounge', icon: Home, exact: true },
    { to: '/oms/season', label: 'Season', icon: Swords, exact: false },
    { to: '/oms/rewards', label: 'Swag', icon: Gift, exact: false },
] as const;

export function OmsNav({ isLight = false, className, xpBalance, isAdmin }: OmsNavProps) {
    const { pathname } = useLocation();
    const homeHref = getOmsRoutePath('/oms');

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

    const sections = effectiveAdmin
        ? [...BASE_SECTIONS, { to: '/oms/admin', label: 'Admin', icon: Shield, exact: false } as const]
        : BASE_SECTIONS;

    return (
        <>
            <header
                aria-label="OMS Navigation"
                className={cn(
                    'font-oms flex flex-wrap items-center justify-between gap-4 border-b pb-5',
                    isLight ? 'border-stone-200' : 'border-white/15',
                    className
                )}
            >
                <div className="flex items-center gap-4">
                    <Link
                        to={homeHref}
                        style={{ fontFamily: "'Caveat', cursive" }}
                        className={cn(
                            'text-2xl sm:text-3xl font-bold tracking-wide transition-colors',
                            isLight ? 'text-stone-950' : 'text-white'
                        )}
                    >
                        Open Minds <span className="text-primary">Society</span>
                    </Link>
                </div>

                <div className="flex items-center gap-6">
                    <nav className="hidden md:flex items-center gap-6">
                        {sections.map((item) => {
                            const targetTo = getOmsRoutePath(item.to);
                            const active = item.exact
                                ? pathname === targetTo
                                : pathname.startsWith(targetTo);
                            return (
                                <Link
                                    key={item.to}
                                    to={targetTo}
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
                                        <span
                                            className={cn(
                                                'absolute inset-x-0 -bottom-[21px] h-[2px]',
                                                'bg-primary'
                                            )}
                                        />
                                    )}
                                </Link>
                            );
                        })}
                    </nav>

                    {typeof effectiveXp === 'number' && (
                        <div
                            className={cn(
                                'flex items-center md:pl-5 md:border-l',
                                isLight ? 'border-stone-200' : 'border-white/15'
                            )}
                        >
                            <Link
                                to={getOmsRoutePath('/oms/rewards')}
                                className={cn(
                                    'text-sm font-bold tabular-nums transition-colors',
                                    isLight
                                        ? 'text-emerald-700 hover:text-emerald-900'
                                        : 'text-emerald-400 hover:text-emerald-300'
                                )}
                            >
                                {effectiveXp.toLocaleString()} XP
                            </Link>
                        </div>
                    )}
                </div>
            </header>

            {/* Mobile Floating Apple Liquid Glass Bottom Nav */}
            <svg
                aria-hidden="true"
                className="pointer-events-none fixed h-0 w-0 overflow-hidden"
            >
                <defs>
                    <filter id="oms-liquid-glass" x="-15%" y="-15%" width="130%" height="130%">
                        <feTurbulence
                            type="fractalNoise"
                            baseFrequency="0.012 0.018"
                            numOctaves="2"
                            seed="7"
                            result="noise"
                        />
                        <feGaussianBlur in="noise" stdDeviation="2.5" result="softNoise" />
                        <feDisplacementMap
                            in="SourceGraphic"
                            in2="softNoise"
                            scale="14"
                            xChannelSelector="R"
                            yChannelSelector="G"
                        />
                    </filter>
                </defs>
            </svg>

            <nav
                aria-label="OMS Mobile Navigation"
                className="md:hidden fixed bottom-3.5 inset-x-3 z-50 flex justify-center pointer-events-none"
            >
                <div
                    style={{
                        backdropFilter: 'url(#oms-liquid-glass) blur(12px) saturate(190%) brightness(1.08)',
                        WebkitBackdropFilter: 'blur(14px) saturate(190%) brightness(1.08)',
                        boxShadow: isLight
                            ? '0 18px 40px -12px rgba(0,0,0,0.22), inset 0 1px 0 0 rgba(255,255,255,0.85), inset 0 -1px 0 0 rgba(0,0,0,0.08)'
                            : '0 20px 44px -10px rgba(0,0,0,0.85), inset 0 1px 0 0 rgba(255,255,255,0.28), inset 0 -1px 0 0 rgba(255,255,255,0.1)',
                    }}
                    className={cn(
                        'pointer-events-auto relative flex w-fit max-w-full items-center gap-1 rounded-full border p-1',
                        isLight
                            ? 'border-primary/40 bg-white/55'
                            : 'border-primary/40 bg-black/45'
                    )}
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent"
                    />
                    {sections.map((item) => {
                        const Icon = item.icon;
                        const targetTo = getOmsRoutePath(item.to);
                        const active = item.exact
                            ? pathname === targetTo
                            : pathname.startsWith(targetTo);
                        return (
                            <Link
                                key={item.to}
                                to={targetTo}
                                className={cn(
                                    'relative flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-200 border',
                                    active
                                        ? isLight
                                            ? 'border-primary/60 bg-primary/15 text-stone-950'
                                            : 'border-primary/60 bg-primary/15 text-white'
                                        : isLight
                                        ? 'border-transparent text-stone-700 hover:text-stone-950'
                                        : 'border-transparent text-zinc-300 hover:text-white'
                                )}
                            >
                                <Icon className={cn('h-3.5 w-3.5 shrink-0', active && 'text-primary')} />
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </div>
            </nav>
        </>
    );
}

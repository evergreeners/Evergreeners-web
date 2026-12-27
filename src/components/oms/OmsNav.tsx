import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Gift, Home, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getMainSiteUrl, getOmsRoutePath, isOmsSubdomainHost } from '@/lib/omsSubdomain';

interface OmsNavProps {
    isLight?: boolean;
    className?: string;
    xpBalance?: number | null;
    isAdmin?: boolean;
}

const OMS_SECTIONS = [
    { to: '/oms', label: 'Home', icon: Home, exact: true },
    { to: '/oms/season', label: 'Season', icon: Swords, exact: false },
    { to: '/oms/rewards', label: 'Rewards', icon: Gift, exact: false },
] as const;

export function OmsNav({ isLight = false, className, xpBalance, isAdmin }: OmsNavProps) {
    const { pathname } = useLocation();
    const onSubdomain = isOmsSubdomainHost();
    const homeHref = getOmsRoutePath('/oms');
    const mainSiteHref = getMainSiteUrl('/');

    return (
        <nav
            aria-label="OMS Navigation"
            className={cn(
                'flex flex-wrap items-center justify-between gap-3 border-b pb-4',
                isLight ? 'border-zinc-200' : 'border-zinc-800/80',
                className
            )}
        >
            <div className="flex items-center gap-3">
                {onSubdomain ? (
                    <a
                        href={mainSiteHref}
                        className={cn(
                            'inline-flex items-center gap-1.5 text-xs font-medium transition-colors',
                            isLight
                                ? 'text-zinc-500 hover:text-zinc-900'
                                : 'text-zinc-400 hover:text-zinc-100'
                        )}
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Evergreeners
                    </a>
                ) : (
                    <Link
                        to="/"
                        className={cn(
                            'inline-flex items-center gap-1.5 text-xs font-medium transition-colors',
                            isLight
                                ? 'text-zinc-500 hover:text-zinc-900'
                                : 'text-zinc-400 hover:text-zinc-100'
                        )}
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Evergreeners
                    </Link>
                )}
                <span className={isLight ? 'text-zinc-300' : 'text-zinc-700'}>/</span>
                <Link
                    to={homeHref}
                    className={cn(
                        'text-sm font-semibold tracking-tight',
                        isLight ? 'text-zinc-900' : 'text-white'
                    )}
                >
                    Open Minds Society
                </Link>
            </div>

            <div className="flex items-center gap-2.5">
                {typeof xpBalance === 'number' && (
                    <Link
                        to={getOmsRoutePath('/oms/rewards')}
                        className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors',
                            isLight
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
                        )}
                    >
                        <span>{xpBalance.toLocaleString()} XP</span>
                    </Link>
                )}
                {isAdmin && (
                    <span
                        className={cn(
                            'hidden sm:inline-flex items-center rounded-lg border px-2 py-1 text-[11px] font-medium',
                            isLight
                                ? 'border-zinc-200 bg-zinc-100 text-zinc-700'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                        )}
                    >
                        Admin
                    </span>
                )}
                <div
                    className={cn(
                        'inline-flex items-center rounded-xl border p-1 gap-1',
                        isLight
                            ? 'border-zinc-200 bg-zinc-100/80'
                            : 'border-zinc-800 bg-zinc-900/80'
                    )}
                >
                    {OMS_SECTIONS.map((item) => {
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
                                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                                    active
                                        ? isLight
                                            ? 'bg-white text-zinc-900 shadow-sm'
                                            : 'bg-emerald-500 text-black'
                                        : isLight
                                        ? 'text-zinc-600 hover:text-zinc-900'
                                        : 'text-zinc-400 hover:text-zinc-100'
                                )}
                            >
                                <Icon className="h-3.5 w-3.5" />
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </div>
            </div>
        </nav>
    );
}


import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getMainSiteUrl, getOmsRoutePath, isOmsSubdomainHost } from '@/lib/omsSubdomain';

interface OmsNavProps {
    isLight?: boolean;
    className?: string;
    xpBalance?: number | null;
    isAdmin?: boolean;
}

const OMS_SECTIONS = [
    { to: '/oms', label: 'Overview', exact: true },
    { to: '/oms/season', label: 'Season', exact: false },
    { to: '/oms/rewards', label: 'Rewards', exact: false },
] as const;

export function OmsNav({ isLight = false, className, xpBalance, isAdmin }: OmsNavProps) {
    const { pathname } = useLocation();
    const onSubdomain = isOmsSubdomainHost();
    const homeHref = getOmsRoutePath('/oms');
    const mainSiteHref = getMainSiteUrl('/');

    return (
        <header
            aria-label="OMS Navigation"
            className={cn(
                'font-oms flex flex-wrap items-center justify-between gap-4 border-b pb-4',
                isLight ? 'border-stone-200' : 'border-white/[0.08]',
                className
            )}
        >
            <div className="flex items-baseline gap-3">
                {onSubdomain ? (
                    <a
                        href={mainSiteHref}
                        className={cn(
                            'inline-flex items-center gap-1.5 text-xs font-medium transition-colors',
                            isLight
                                ? 'text-stone-500 hover:text-stone-900'
                                : 'text-stone-400 hover:text-[#F4F1EA]'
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
                                ? 'text-stone-500 hover:text-stone-900'
                                : 'text-stone-400 hover:text-[#F4F1EA]'
                        )}
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Evergreeners
                    </Link>
                )}
                <span className={isLight ? 'text-stone-300' : 'text-stone-700'}>/</span>
                <Link
                    to={homeHref}
                    className={cn(
                        'font-serif text-lg sm:text-xl font-medium tracking-tight',
                        isLight ? 'text-stone-900' : 'text-[#F4F1EA]'
                    )}
                >
                    Open Minds Society
                </Link>
            </div>

            <div className="flex items-center gap-5 sm:gap-6">
                <nav className="flex items-center gap-5">
                    {OMS_SECTIONS.map((item) => {
                        const targetTo = getOmsRoutePath(item.to);
                        const active = item.exact
                            ? pathname === targetTo
                            : pathname.startsWith(targetTo);
                        return (
                            <Link
                                key={item.to}
                                to={targetTo}
                                className={cn(
                                    'relative py-1 text-[13px] font-medium transition-colors',
                                    active
                                        ? isLight
                                            ? 'text-stone-950'
                                            : 'text-[#F4F1EA]'
                                        : isLight
                                        ? 'text-stone-500 hover:text-stone-900'
                                        : 'text-stone-400 hover:text-[#F4F1EA]'
                                )}
                            >
                                {item.label}
                                {active && (
                                    <span
                                        className={cn(
                                            'absolute inset-x-0 -bottom-[17px] h-[2px] rounded-full',
                                            isLight ? 'bg-emerald-600' : 'bg-emerald-400'
                                        )}
                                    />
                                )}
                            </Link>
                        );
                    })}
                </nav>

                {(typeof xpBalance === 'number' || isAdmin) && (
                    <div className="flex items-center gap-2 pl-2 border-l border-white/[0.08]">
                        {typeof xpBalance === 'number' && (
                            <Link
                                to={getOmsRoutePath('/oms/rewards')}
                                className={cn(
                                    'font-mono text-xs font-medium tabular-nums transition-colors',
                                    isLight
                                        ? 'text-emerald-700 hover:text-emerald-900'
                                        : 'text-emerald-400 hover:text-emerald-300'
                                )}
                            >
                                {xpBalance.toLocaleString()} XP
                            </Link>
                        )}
                        {isAdmin && (
                            <span
                                className={cn(
                                    'hidden sm:inline-block text-[11px] font-medium px-2 py-0.5 rounded-md',
                                    isLight
                                        ? 'bg-stone-100 text-stone-700'
                                        : 'bg-white/[0.06] text-stone-300'
                                )}
                            >
                                Admin
                            </span>
                        )}
                    </div>
                )}
            </div>
        </header>
    );
}

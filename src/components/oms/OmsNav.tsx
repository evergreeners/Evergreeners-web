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

const BASE_SECTIONS = [
    { to: '/oms', label: 'Lounge', exact: true },
    { to: '/oms/season', label: 'Season', exact: false },
    { to: '/oms/rewards', label: 'Swag', exact: false },
] as const;

export function OmsNav({ isLight = false, className, xpBalance, isAdmin }: OmsNavProps) {
    const { pathname } = useLocation();
    const onSubdomain = isOmsSubdomainHost();
    const homeHref = getOmsRoutePath('/oms');
    const mainSiteHref = getMainSiteUrl('/');

    const sections = isAdmin
        ? [...BASE_SECTIONS, { to: '/oms/admin', label: 'Admin', exact: false } as const]
        : BASE_SECTIONS;

    return (
        <header
            aria-label="OMS Navigation"
            className={cn(
                'font-oms flex flex-wrap items-center justify-between gap-4 border-b pb-5',
                isLight ? 'border-stone-200' : 'border-white/15',
                className
            )}
        >
            <div className="flex items-center gap-4">
                {onSubdomain ? (
                    <a
                        href={mainSiteHref}
                        className={cn(
                            'inline-flex items-center gap-1.5 text-sm font-medium transition-colors',
                            isLight
                                ? 'text-stone-600 hover:text-stone-950'
                                : 'text-zinc-400 hover:text-white'
                        )}
                    >
                        <ArrowLeft className="h-4 w-4" />
                        <span>Evergreeners</span>
                    </a>
                ) : (
                    <Link
                        to="/"
                        className={cn(
                            'inline-flex items-center gap-1.5 text-sm font-medium transition-colors',
                            isLight
                                ? 'text-stone-600 hover:text-stone-950'
                                : 'text-zinc-400 hover:text-white'
                        )}
                    >
                        <ArrowLeft className="h-4 w-4" />
                        <span>Evergreeners</span>
                    </Link>
                )}

                <span
                    aria-hidden="true"
                    className={cn('h-4 w-px', isLight ? 'bg-stone-300' : 'bg-white/20')}
                />

                <Link
                    to={homeHref}
                    className={cn(
                        'font-serif text-xl sm:text-2xl font-semibold tracking-tight',
                        isLight ? 'text-stone-950' : 'text-white'
                    )}
                >
                    Open Minds Society
                </Link>
            </div>

            <div className="flex items-center gap-6">
                <nav className="flex items-center gap-6">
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
                                            isLight ? 'bg-emerald-600' : 'bg-emerald-400'
                                        )}
                                    />
                                )}
                            </Link>
                        );
                    })}
                </nav>

                {typeof xpBalance === 'number' && (
                    <div
                        className={cn(
                            'flex items-center pl-5 border-l',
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
                            {xpBalance.toLocaleString()} XP
                        </Link>
                    </div>
                )}
            </div>
        </header>
    );
}

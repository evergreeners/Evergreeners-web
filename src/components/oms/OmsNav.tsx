import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Gift, Home, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';

interface OmsNavProps {
    isLight?: boolean;
    className?: string;
}

const OMS_SECTIONS = [
    { to: '/oms', label: 'Home', icon: Home, exact: true },
    { to: '/oms/season', label: 'Season', icon: Swords, exact: false },
    { to: '/oms/rewards', label: 'Rewards', icon: Gift, exact: false },
] as const;

export function OmsNav({ isLight = false, className }: OmsNavProps) {
    const { pathname } = useLocation();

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
                <span className={isLight ? 'text-zinc-300' : 'text-zinc-700'}>/</span>
                <Link
                    to="/oms"
                    className={cn(
                        'text-sm font-semibold tracking-tight',
                        isLight ? 'text-zinc-900' : 'text-white'
                    )}
                >
                    Open Minds Society
                </Link>
            </div>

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
                    const active = item.exact
                        ? pathname === item.to
                        : pathname.startsWith(item.to);
                    return (
                        <Link
                            key={item.to}
                            to={item.to}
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
        </nav>
    );
}


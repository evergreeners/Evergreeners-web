import { useMemo, useState } from 'react';
import { Award, Crown, Gavel, MessageSquare, Presentation, Swords, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { OmsLeaderboardRow } from '@/lib/omsApi';
import { getClientPrizeBracketForRank } from '@/data/omsRewards';
import { cn } from '@/lib/utils';

type LeaderboardMode = 'overall' | 'battles' | 'sessions' | 'judges';

interface OmsStandingsViewProps {
    leaderboard: OmsLeaderboardRow[];
    flowVersion: number;
    currentUserId?: string | null;
    prizesFinalized?: boolean;
    onSelectBreakdown: (row: OmsLeaderboardRow) => void;
}

const MODE_OPTIONS: Array<{
    id: LeaderboardMode;
    label: string;
    icon: typeof Trophy;
    v2Only?: boolean;
}> = [
    { id: 'overall', label: 'Overall XP', icon: Trophy },
    { id: 'battles', label: 'Battles', icon: Swords },
    { id: 'sessions', label: 'Sessions & Dialogues', icon: Presentation, v2Only: true },
    { id: 'judges', label: 'Judges', icon: Gavel },
];

function getInitials(name: string): string {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('');
}

function getMetricValue(row: OmsLeaderboardRow, mode: LeaderboardMode, flowVersion: number): number {
    switch (mode) {
        case 'battles':
            return flowVersion === 2 ? (row.battleXp ?? 0) : row.wins;
        case 'sessions':
            return (row.openSessionXp ?? 0) + (row.openDialogueXp ?? 0);
        case 'judges':
            return row.judgedCount;
        case 'overall':
        default:
            return row.totalXp;
    }
}

export function OmsStandingsView({
    leaderboard,
    flowVersion,
    currentUserId,
    prizesFinalized,
    onSelectBreakdown,
}: OmsStandingsViewProps) {
    const [mode, setMode] = useState<LeaderboardMode>('overall');

    const availableModes = useMemo(
        () => MODE_OPTIONS.filter((opt) => !opt.v2Only || flowVersion === 2),
        [flowVersion]
    );

    const sortedRows = useMemo(() => {
        const copy = [...leaderboard];
        if (mode === 'overall') {
            return copy;
        }
        copy.sort((a, b) => {
            const diff = getMetricValue(b, mode, flowVersion) - getMetricValue(a, mode, flowVersion);
            if (diff !== 0) return diff;
            return b.totalXp - a.totalXp;
        });
        return copy;
    }, [leaderboard, mode, flowVersion]);

    const maxMetric = useMemo(() => {
        const vals = sortedRows.map((r) => getMetricValue(r, mode, flowVersion));
        return Math.max(1, ...vals);
    }, [sortedRows, mode, flowVersion]);

    const topThree = useMemo(() => sortedRows.slice(0, 3), [sortedRows]);

    const myEntry = useMemo(() => {
        if (!currentUserId) return null;
        const idx = sortedRows.findIndex((r) => r.userId === currentUserId);
        if (idx === -1) return null;
        const row = sortedRows[idx];
        const rank = mode === 'overall' ? (row.rank ?? idx + 1) : idx + 1;
        return { row, rank };
    }, [currentUserId, mode, sortedRows]);

    const leaderXp = sortedRows[0] ? getMetricValue(sortedRows[0], mode, flowVersion) : 0;

    return (
        <div className="space-y-5">
            {/* Pinned "Your Standing" Summary */}
            {myEntry && (
                <section
                    aria-label="Your current standing"
                    className="rounded-2xl border border-primary/35 bg-gradient-to-r from-primary/12 via-black to-emerald-500/5 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="h-11 w-11 rounded-xl border border-primary/40 bg-primary/15 flex items-center justify-center font-mono text-sm font-bold text-primary shrink-0">
                            #{myEntry.rank}
                        </div>
                        <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white truncate">
                                    Your Standing · {myEntry.row.name}
                                </span>
                                {flowVersion === 2 && (
                                    <Badge
                                        variant="outline"
                                        className="border-primary/40 bg-primary/10 text-primary text-[10px]"
                                    >
                                        {getClientPrizeBracketForRank(myEntry.rank)}
                                    </Badge>
                                )}
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="h-1.5 w-32 sm:w-44 rounded-full bg-white/10 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-primary transition-all duration-500"
                                        style={{
                                            width: `${Math.min(
                                                100,
                                                Math.round(
                                                    (getMetricValue(myEntry.row, mode, flowVersion) /
                                                        maxMetric) *
                                                        100
                                                )
                                            )}%`,
                                        }}
                                    />
                                </div>
                                <span className="text-xs text-zinc-400 tabular-nums">
                                    {leaderXp > getMetricValue(myEntry.row, mode, flowVersion)
                                        ? `${(
                                              leaderXp -
                                              getMetricValue(myEntry.row, mode, flowVersion)
                                          ).toLocaleString()} behind #1`
                                        : 'Leading the board'}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                            <div className="text-base font-bold text-emerald-400 tabular-nums">
                                {myEntry.row.totalXp.toLocaleString()} XP
                            </div>
                            <div className="text-[11px] text-zinc-500 tabular-nums">
                                {(myEntry.row.seasonXp ?? myEntry.row.totalXp).toLocaleString()} this season
                            </div>
                        </div>
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-9 border-primary/35 text-xs font-semibold"
                            onClick={() => onSelectBreakdown(myEntry.row)}
                        >
                            Breakdown
                        </Button>
                    </div>
                </section>
            )}

            {/* Top-3 Podium Cards */}
            {topThree.length > 0 && mode === 'overall' && (
                <section aria-label="Top 3 Podium" className="grid gap-3 sm:grid-cols-3">
                    {topThree.map((row, idx) => {
                        const rank = row.rank ?? idx + 1;
                        const pct = Math.min(100, Math.round((row.totalXp / maxMetric) * 100));
                        const battlePct =
                            row.totalXp > 0
                                ? Math.round(((row.battleXp ?? 0) / row.totalXp) * 100)
                                : 0;
                        const sessionPct =
                            row.totalXp > 0
                                ? Math.round(((row.openSessionXp ?? 0) / row.totalXp) * 100)
                                : 0;
                        const dialoguePct =
                            row.totalXp > 0
                                ? Math.round(((row.openDialogueXp ?? 0) / row.totalXp) * 100)
                                : 0;

                        const tone =
                            rank === 1
                                ? 'border-amber-400/45 bg-gradient-to-br from-amber-500/12 via-black to-black'
                                : rank === 2
                                ? 'border-zinc-400/35 bg-gradient-to-br from-zinc-400/10 via-black to-black'
                                : 'border-orange-500/35 bg-gradient-to-br from-orange-500/10 via-black to-black';

                        return (
                            <div
                                key={row.userId}
                                className={cn(
                                    'rounded-2xl border p-4 space-y-3 transition-colors',
                                    tone
                                )}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        {row.image ? (
                                            <img
                                                src={row.image}
                                                alt={row.name}
                                                className="h-9 w-9 rounded-full object-cover border border-white/15 shrink-0"
                                            />
                                        ) : (
                                            <div className="h-9 w-9 rounded-full border border-primary/30 bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                                                {getInitials(row.name) || 'OM'}
                                            </div>
                                        )}
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span className="font-mono text-xs font-bold text-primary">
                                                    #{rank}
                                                    {row.tied ? ' =' : ''}
                                                </span>
                                                <span className="text-sm font-bold text-white truncate">
                                                    {row.name}
                                                </span>
                                            </div>
                                            <div className="text-[11px] text-zinc-400 truncate">
                                                {flowVersion === 2
                                                    ? getClientPrizeBracketForRank(rank)
                                                    : `${row.wins}W · ${row.battlesCompleted}B`}
                                            </div>
                                        </div>
                                    </div>
                                    {rank === 1 ? (
                                        <Crown className="h-4 w-4 text-amber-400 shrink-0" />
                                    ) : (
                                        <Award className="h-4 w-4 text-zinc-400 shrink-0" />
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex items-baseline justify-between text-xs">
                                        <span className="font-bold text-emerald-400 tabular-nums">
                                            {row.totalXp.toLocaleString()} XP
                                        </span>
                                        <span className="text-[11px] text-zinc-500 tabular-nums">
                                            {pct}% of #1
                                        </span>
                                    </div>
                                    {flowVersion === 2 ? (
                                        <div
                                            className="h-2 w-full rounded-full bg-white/10 overflow-hidden flex"
                                            title={`Battles ${battlePct}% · Session ${sessionPct}% · Dialogue ${dialoguePct}%`}
                                        >
                                            <div
                                                className="h-full bg-emerald-400"
                                                style={{ width: `${(battlePct * pct) / 100}%` }}
                                            />
                                            <div
                                                className="h-full bg-sky-400"
                                                style={{ width: `${(sessionPct * pct) / 100}%` }}
                                            />
                                            <div
                                                className="h-full bg-amber-400"
                                                style={{ width: `${(dialoguePct * pct) / 100}%` }}
                                            />
                                        </div>
                                    ) : (
                                        <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-emerald-400"
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </section>
            )}

            {/* Main Leaderboard Card with Mode Switcher */}
            <section className="rounded-xl border border-primary/25 bg-black overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-primary/25 px-4 sm:px-5 py-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <Trophy className="h-4 w-4 text-emerald-400" />
                            <h2 className="font-semibold text-white">XP Leaderboard</h2>
                        </div>

                        {/* Interactive Leaderboard Mode Switcher */}
                        <div
                            role="tablist"
                            aria-label="Leaderboard view mode"
                            className="flex flex-wrap items-center gap-1.5"
                        >
                            {availableModes.map((opt) => {
                                const Icon = opt.icon;
                                const active = mode === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setMode(opt.id)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors min-h-[36px]',
                                            active
                                                ? 'border-primary/60 bg-primary/15 text-white'
                                                : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white hover:border-white/20'
                                        )}
                                    >
                                        <Icon className={cn('h-3.5 w-3.5', active && 'text-primary')} />
                                        <span>{opt.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                        <span>
                            {flowVersion === 2
                                ? 'Battles: +100 winner-takes-all · Open Session: 0–20/member (48h) · Dialogue: +100 each · Judge bonus paid at Season end'
                                : 'Finish +40 · Win +100 · Judge +30 · Episode +50 · totals carry over'}
                        </span>
                        {flowVersion === 2 && (
                            <span className="inline-flex items-center gap-3 text-[11px]">
                                <span className="inline-flex items-center gap-1">
                                    <span className="h-2 w-2 rounded-full bg-emerald-400" /> Battles
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="h-2 w-2 rounded-full bg-sky-400" /> Session
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="h-2 w-2 rounded-full bg-amber-400" /> Dialogue
                                </span>
                            </span>
                        )}
                    </div>
                </div>

                {prizesFinalized === false && (
                    <div className="border-b border-amber-500/25 bg-amber-500/10 px-5 py-2.5 text-xs text-amber-200">
                        <strong className="text-amber-300">Prizes yet to be finalized</strong> — rewards run by final position; tied members receive the same prize.
                    </div>
                )}

                {/* Mobile Leaderboard Cards */}
                <div className="sm:hidden divide-y divide-zinc-800/70">
                    {sortedRows.map((row, idx) => {
                        const rank = mode === 'overall' ? (row.rank ?? idx + 1) : idx + 1;
                        const metricVal = getMetricValue(row, mode, flowVersion);
                        const pct = Math.min(100, Math.round((metricVal / maxMetric) * 100));
                        const isMe = Boolean(currentUserId && row.userId === currentUserId);
                        return (
                            <div
                                key={row.userId}
                                className={cn('p-3.5 space-y-2.5', isMe && 'bg-primary/[0.05]')}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <span className="font-mono text-xs text-primary font-semibold">
                                                #{rank}
                                            </span>
                                            {mode === 'overall' && row.tied ? (
                                                <span className="text-[10px] text-amber-300 font-medium">
                                                    Tied
                                                </span>
                                            ) : null}
                                            <span className="font-semibold text-white text-sm truncate">
                                                {row.name}
                                            </span>
                                        </div>
                                        <div className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                                            {flowVersion === 2
                                                ? `Battles ${(row.battleXp ?? 0).toLocaleString()} · Session ${(row.openSessionXp ?? 0).toLocaleString()} · Dialogue ${(row.openDialogueXp ?? 0).toLocaleString()}`
                                                : `${row.wins}W · ${row.battlesCompleted}B · ${row.judgedCount}J`}
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <div className="text-sm font-bold text-emerald-400 tabular-nums">
                                            {mode === 'judges'
                                                ? `${metricVal} judged`
                                                : mode === 'battles' && flowVersion !== 2
                                                ? `${metricVal} wins`
                                                : `${metricVal.toLocaleString()} XP`}
                                        </div>
                                        <div className="text-[10px] text-zinc-500 tabular-nums">
                                            {(row.seasonXp ?? row.totalXp).toLocaleString()} this season
                                        </div>
                                    </div>
                                </div>

                                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                                        style={{ width: `${pct}%` }}
                                    />
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] text-zinc-400 truncate">
                                        {flowVersion === 2
                                            ? getClientPrizeBracketForRank(rank)
                                            : `${row.categoriesCovered.length}/3 categories`}
                                    </span>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs border-primary/30 shrink-0"
                                        onClick={() => onSelectBreakdown(row)}
                                    >
                                        Breakdown
                                    </Button>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Desktop Table */}
                <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b border-primary/25 text-xs uppercase text-zinc-500">
                            <tr>
                                <th className="px-5 py-3">Pos</th>
                                <th className="px-5 py-3">Member</th>
                                <th className="px-5 py-3">Points &amp; Progress</th>
                                {flowVersion === 2 ? (
                                    <>
                                        <th className="px-5 py-3">Battles</th>
                                        <th className="px-5 py-3">Session</th>
                                        <th className="px-5 py-3">Dialogue</th>
                                        <th className="px-5 py-3">Prize Tier</th>
                                    </>
                                ) : (
                                    <>
                                        <th className="px-5 py-3">Wins</th>
                                        <th className="px-5 py-3">Battles</th>
                                        <th className="px-5 py-3">Judged</th>
                                        <th className="px-5 py-3">Categories</th>
                                    </>
                                )}
                                <th className="px-5 py-3 text-right">Details</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/70">
                            {sortedRows.map((row, idx) => {
                                const rank = mode === 'overall' ? (row.rank ?? idx + 1) : idx + 1;
                                const metricVal = getMetricValue(row, mode, flowVersion);
                                const pct = Math.min(100, Math.round((metricVal / maxMetric) * 100));
                                const isMe = Boolean(currentUserId && row.userId === currentUserId);
                                return (
                                    <tr
                                        key={row.userId}
                                        className={cn(
                                            'hover:bg-white/[0.02] transition-colors',
                                            isMe && 'bg-primary/[0.05]'
                                        )}
                                    >
                                        <td className="px-5 py-3 font-mono text-zinc-300 whitespace-nowrap">
                                            #{rank}
                                            {mode === 'overall' && row.tied ? (
                                                <span className="ml-1.5 text-[10px] text-amber-300">
                                                    Tied
                                                </span>
                                            ) : null}
                                        </td>
                                        <td className="px-5 py-3 font-medium text-white">
                                            <div className="flex items-center gap-2.5">
                                                <span>{row.name}</span>
                                                {isMe && (
                                                    <span className="rounded-full border border-primary/40 bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                                        You
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-5 py-3 min-w-[180px]">
                                            <div className="flex items-baseline justify-between gap-2">
                                                <span className="font-semibold text-emerald-400 tabular-nums">
                                                    {mode === 'judges'
                                                        ? `${metricVal} judged`
                                                        : mode === 'battles' && flowVersion !== 2
                                                        ? `${metricVal} wins`
                                                        : `${metricVal.toLocaleString()} XP`}
                                                </span>
                                                <span className="text-[11px] text-zinc-500 tabular-nums">
                                                    {(row.seasonXp ?? row.totalXp).toLocaleString()} season
                                                </span>
                                            </div>
                                            <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        </td>
                                        {flowVersion === 2 ? (
                                            <>
                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                    {(row.battleXp ?? 0).toLocaleString()}
                                                </td>
                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                    {(row.openSessionXp ?? 0).toLocaleString()}
                                                </td>
                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                    {(row.openDialogueXp ?? 0).toLocaleString()}
                                                </td>
                                                <td className="px-5 py-3 text-zinc-300 text-xs">
                                                    {getClientPrizeBracketForRank(rank)}
                                                </td>
                                            </>
                                        ) : (
                                            <>
                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                    {row.wins}
                                                </td>
                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                    {row.battlesCompleted}
                                                </td>
                                                <td className="px-5 py-3 text-zinc-300 tabular-nums">
                                                    {row.judgedCount}
                                                </td>
                                                <td className="px-5 py-3 text-zinc-400 text-xs">
                                                    {row.categoriesCovered.length}/3
                                                </td>
                                            </>
                                        )}
                                        <td className="px-5 py-3 text-right">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-8 text-xs border-primary/30"
                                                onClick={() => onSelectBreakdown(row)}
                                            >
                                                Breakdown
                                            </Button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}

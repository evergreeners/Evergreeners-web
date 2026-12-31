import { useMemo, useState } from 'react';
import { Award, Crown, Gavel, Presentation, Search, Swords, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import type { OmsLeaderboardRow } from '@/lib/omsApi';
import { getClientPrizeBracketForRank } from '@/data/omsRewards';
import { cn } from '@/lib/utils';

type LeaderboardMode = 'overall' | 'battles' | 'sessions' | 'judges';

interface OmsStandingsViewProps {
    leaderboard: OmsLeaderboardRow[];
    flowVersion: number;
    currentUserId?: string | null;
    prizesFinalized?: boolean;
    readOnly?: boolean;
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

function StackedXpBar({
    row,
    maxMetric,
    heightClass = 'h-1.5',
}: {
    row: OmsLeaderboardRow;
    maxMetric: number;
    heightClass?: string;
}) {
    const totalPct = Math.min(100, Math.round((row.totalXp / maxMetric) * 100));
    const battle = Math.max(0, row.battleXp ?? 0);
    const session = Math.max(0, row.openSessionXp ?? 0);
    const dialogue = Math.max(0, row.openDialogueXp ?? 0);
    const categorized = battle + session + dialogue;
    const other = Math.max(0, row.totalXp - categorized);
    const denom = Math.max(1, row.totalXp);

    const battleW = (battle / denom) * totalPct;
    const sessionW = (session / denom) * totalPct;
    const dialogueW = (dialogue / denom) * totalPct;
    const otherW = (other / denom) * totalPct;

    return (
        <div
            className={cn('w-full rounded-full bg-white/10 overflow-hidden flex', heightClass)}
            title={`Battles ${battle.toLocaleString()} XP · Sessions ${session.toLocaleString()} XP · Dialogues ${dialogue.toLocaleString()} XP${other > 0 ? ` · Other ${other.toLocaleString()} XP` : ''}`}
        >
            {battleW > 0 && (
                <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${battleW}%` }}
                />
            )}
            {sessionW > 0 && (
                <div
                    className="h-full bg-sky-400 transition-all duration-300"
                    style={{ width: `${sessionW}%` }}
                />
            )}
            {dialogueW > 0 && (
                <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${dialogueW}%` }}
                />
            )}
            {otherW > 0 && (
                <div
                    className="h-full bg-zinc-400/70 transition-all duration-300"
                    style={{ width: `${otherW}%` }}
                />
            )}
        </div>
    );
}

export function OmsStandingsView({
    leaderboard,
    flowVersion,
    currentUserId,
    prizesFinalized,
    readOnly = false,
    onSelectBreakdown,
}: OmsStandingsViewProps) {
    const [mode, setMode] = useState<LeaderboardMode>('overall');
    const [memberQuery, setMemberQuery] = useState('');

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

    const visibleRows = useMemo(() => {
        const q = memberQuery.trim().toLowerCase();
        if (!q) return sortedRows;
        return sortedRows.filter(
            (r) =>
                r.name.toLowerCase().includes(q) ||
                (r.username && r.username.toLowerCase().includes(q))
        );
    }, [sortedRows, memberQuery]);

    const maxMetric = useMemo(() => {
        const vals = sortedRows.map((r) => getMetricValue(r, mode, flowVersion));
        return Math.max(1, ...vals);
    }, [sortedRows, mode, flowVersion]);

    const topThree = useMemo(() => sortedRows.slice(0, 3), [sortedRows]);

    const circleXpSummary = useMemo(() => {
        if (leaderboard.length === 0) return null;
        let totalXp = 0;
        let battleXp = 0;
        let sessionXp = 0;
        let dialogueXp = 0;
        for (const row of leaderboard) {
            totalXp += row.totalXp;
            battleXp += row.battleXp ?? 0;
            sessionXp += row.openSessionXp ?? 0;
            dialogueXp += row.openDialogueXp ?? 0;
        }
        const otherXp = Math.max(0, totalXp - (battleXp + sessionXp + dialogueXp));
        const avgXp = Math.round(totalXp / leaderboard.length);
        const denom = Math.max(1, totalXp);
        return {
            totalXp,
            avgXp,
            battleXp,
            sessionXp,
            dialogueXp,
            otherXp,
            battlePct: Math.round((battleXp / denom) * 100),
            sessionPct: Math.round((sessionXp / denom) * 100),
            dialoguePct: Math.round((dialogueXp / denom) * 100),
            otherPct: Math.round((otherXp / denom) * 100),
        };
    }, [leaderboard]);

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
                    className="rounded-2xl border border-primary/40 bg-zinc-950/90 p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4"
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="h-11 w-11 rounded-xl border border-primary/50 bg-transparent flex items-center justify-center font-mono text-sm font-bold text-primary shrink-0">
                            #{myEntry.rank}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                                <span className="text-sm font-bold text-white truncate max-w-full">
                                    Your Standing · {myEntry.row.name}
                                </span>
                                {flowVersion === 2 && (
                                    <Badge
                                        variant="outline"
                                        className="border-primary/40 bg-transparent text-primary text-[10px] shrink-0"
                                    >
                                        {getClientPrizeBracketForRank(myEntry.rank)}
                                    </Badge>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <div className="h-1.5 flex-1 min-w-[80px] max-w-[11rem] rounded-full bg-white/10 overflow-hidden">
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
                                <span className="text-xs text-zinc-400 tabular-nums shrink-0">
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

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 border-t border-white/10 sm:border-0 sm:pt-0">
                        <div className="text-left sm:text-right">
                            <div className="text-base font-bold text-emerald-400 tabular-nums">
                                {myEntry.row.totalXp.toLocaleString()} XP
                            </div>
                            <div className="text-[11px] text-zinc-500 tabular-nums">
                                {(myEntry.row.seasonXp ?? myEntry.row.totalXp).toLocaleString()} this season
                            </div>
                        </div>
                        {!readOnly && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-9 border-primary/40 bg-transparent text-xs font-semibold shrink-0 hover:border-primary"
                                onClick={() => onSelectBreakdown(myEntry.row)}
                            >
                                Breakdown
                            </Button>
                        )}
                    </div>
                </section>
            )}

            {/* Top-3 Editorial Podium Stage (#1 elevated center on desktop, #1→#2→#3 on mobile) */}
            {topThree.length > 0 && mode === 'overall' && (
                <section aria-label="Top 3 Podium" className="grid gap-3 sm:grid-cols-3 sm:items-end pt-1">
                    {topThree.map((row, idx) => {
                        const rank = row.rank ?? idx + 1;
                        const pct = Math.min(100, Math.round((row.totalXp / maxMetric) * 100));

                        const desktopOrder =
                            idx === 0
                                ? 'sm:order-2 sm:-translate-y-1.5'
                                : idx === 1
                                ? 'sm:order-1'
                                : 'sm:order-3';

                        const tone =
                            rank === 1
                                ? 'border-amber-400/60 bg-zinc-950 shadow-[0_0_28px_-12px_rgba(251,191,36,0.35)]'
                                : rank === 2
                                ? 'border-zinc-400/45 bg-zinc-950/90'
                                : 'border-orange-400/40 bg-zinc-950/90';

                        const Wrapper = readOnly ? 'div' : 'button';

                        return (
                            <Wrapper
                                key={row.userId}
                                {...(!readOnly ? { type: 'button' as const, onClick: () => onSelectBreakdown(row) } : {})}
                                className={cn(
                                    'min-w-0 text-left rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-all',
                                    !readOnly && 'hover:border-primary/70 cursor-pointer',
                                    desktopOrder,
                                    tone
                                )}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                        {row.image ? (
                                            <img
                                                src={row.image}
                                                alt={row.name}
                                                className={cn(
                                                    'h-10 w-10 rounded-full object-cover border shrink-0',
                                                    rank === 1 ? 'border-amber-400/70' : 'border-white/20'
                                                )}
                                            />
                                        ) : (
                                            <div
                                                className={cn(
                                                    'h-10 w-10 rounded-full border text-xs font-bold flex items-center justify-center shrink-0',
                                                    rank === 1
                                                        ? 'border-amber-400/60 text-amber-300 bg-transparent'
                                                        : 'border-primary/40 text-primary bg-transparent'
                                                )}
                                            >
                                                {getInitials(row.name) || 'OM'}
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <span
                                                    className={cn(
                                                        'font-mono text-xs font-bold shrink-0',
                                                        rank === 1 ? 'text-amber-300' : 'text-primary'
                                                    )}
                                                >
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
                                    <div className="flex items-baseline justify-between gap-2 text-xs">
                                        <span className="font-bold text-emerald-400 tabular-nums">
                                            {row.totalXp.toLocaleString()} XP
                                        </span>
                                        <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                                            {pct}% of #1
                                        </span>
                                    </div>
                                    {flowVersion === 2 ? (
                                        <StackedXpBar
                                            row={row}
                                            maxMetric={maxMetric}
                                            heightClass="h-2"
                                        />
                                    ) : (
                                        <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-emerald-400"
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                    )}
                                    {flowVersion === 2 && (
                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-zinc-400 tabular-nums pt-0.5">
                                            <span>
                                                <span className="text-emerald-400">●</span>{' '}
                                                {(row.battleXp ?? 0).toLocaleString()} B
                                            </span>
                                            <span>
                                                <span className="text-sky-400">●</span>{' '}
                                                {(row.openSessionXp ?? 0).toLocaleString()} S
                                            </span>
                                            <span>
                                                <span className="text-amber-400">●</span>{' '}
                                                {(row.openDialogueXp ?? 0).toLocaleString()} D
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </Wrapper>
                        );
                    })}
                </section>
            )}

            {/* Circle-wide Season XP Composition Strip (v2) */}
            {flowVersion === 2 && circleXpSummary && circleXpSummary.totalXp > 0 && mode === 'overall' && (
                <section
                    aria-label="Season XP distribution"
                    className="rounded-xl border border-white/15 bg-black p-3.5 sm:p-4 space-y-2.5"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-white">
                            Circle XP Distribution · {circleXpSummary.totalXp.toLocaleString()} Total XP
                        </span>
                        <span className="text-[11px] text-zinc-400 tabular-nums">
                            Avg {circleXpSummary.avgXp.toLocaleString()} XP / member
                        </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden flex">
                        {circleXpSummary.battlePct > 0 && (
                            <div
                                className="h-full bg-emerald-400 transition-all duration-300"
                                style={{ width: `${circleXpSummary.battlePct}%` }}
                            />
                        )}
                        {circleXpSummary.sessionPct > 0 && (
                            <div
                                className="h-full bg-sky-400 transition-all duration-300"
                                style={{ width: `${circleXpSummary.sessionPct}%` }}
                            />
                        )}
                        {circleXpSummary.dialoguePct > 0 && (
                            <div
                                className="h-full bg-amber-400 transition-all duration-300"
                                style={{ width: `${circleXpSummary.dialoguePct}%` }}
                            />
                        )}
                        {circleXpSummary.otherPct > 0 && (
                            <div
                                className="h-full bg-zinc-400/70 transition-all duration-300"
                                style={{ width: `${circleXpSummary.otherPct}%` }}
                            />
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-400 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-emerald-400" />
                            Battles {circleXpSummary.battlePct}% ({circleXpSummary.battleXp.toLocaleString()})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-sky-400" />
                            Sessions {circleXpSummary.sessionPct}% ({circleXpSummary.sessionXp.toLocaleString()})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-amber-400" />
                            Dialogues {circleXpSummary.dialoguePct}% ({circleXpSummary.dialogueXp.toLocaleString()})
                        </span>
                        {circleXpSummary.otherXp > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-zinc-400/70" />
                                Other {circleXpSummary.otherPct}% ({circleXpSummary.otherXp.toLocaleString()})
                            </span>
                        )}
                    </div>
                </section>
            )}

            {/* Main Leaderboard Card with Mode Switcher */}
            <section className="rounded-xl border border-white/15 bg-black overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-white/10 px-3.5 sm:px-5 py-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <Trophy className="h-4 w-4 text-emerald-400 shrink-0" />
                            <h2 className="font-semibold text-white">XP Leaderboard</h2>
                        </div>

                        {/* Interactive Leaderboard Mode Switcher (Stroked active style) */}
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
                                            'inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors min-h-[34px] sm:min-h-[36px] bg-transparent',
                                            active
                                                ? 'border-primary text-white'
                                                : 'border-white/10 text-zinc-400 hover:text-white hover:border-white/25'
                                        )}
                                    >
                                        <Icon className={cn('h-3.5 w-3.5 shrink-0', active && 'text-primary')} />
                                        <span>{opt.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {sortedRows.length >= 5 && (
                        <div className="relative max-w-xs">
                            <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                            <Input
                                value={memberQuery}
                                onChange={(e) => setMemberQuery(e.target.value)}
                                placeholder="Search member..."
                                aria-label="Search leaderboard members"
                                className="h-8 pl-8 text-xs bg-zinc-950 border-primary/25"
                            />
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                        <span>
                            {flowVersion === 2
                                ? 'Battles: +100 winner-takes-all · Open Session: 0–20/member (48h) · Dialogue: +100 each · Judge bonus paid at Season end'
                                : 'Finish +40 · Win +100 · Judge +30 · Episode +50 · totals carry over'}
                        </span>
                        {flowVersion === 2 && (
                            <span className="inline-flex flex-wrap items-center gap-3 text-[11px]">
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
                    <div className="border-b border-amber-500/25 bg-amber-500/10 px-4 sm:px-5 py-2.5 text-xs text-amber-200">
                        <strong className="text-amber-300">Prizes yet to be finalized</strong> — rewards run by final position; tied members receive the same prize.
                    </div>
                )}

                {visibleRows.length === 0 ? (
                    <div className="p-8 text-center text-sm text-zinc-500">
                        No members match “{memberQuery}”.
                    </div>
                ) : (
                    <>
                        {/* Mobile Leaderboard Cards */}
                        <div className="sm:hidden divide-y divide-zinc-800/70">
                            {visibleRows.map((row, idx) => {
                                const fullIdx = sortedRows.indexOf(row);
                                const rank =
                                    mode === 'overall'
                                        ? (row.rank ?? (fullIdx >= 0 ? fullIdx + 1 : idx + 1))
                                        : (fullIdx >= 0 ? fullIdx + 1 : idx + 1);
                                const metricVal = getMetricValue(row, mode, flowVersion);
                                const pct = Math.min(100, Math.round((metricVal / maxMetric) * 100));
                                const isMe = Boolean(currentUserId && row.userId === currentUserId);
                                return (
                                    <div
                                        key={row.userId}
                                        className={cn('p-3.5 space-y-2.5', isMe && 'bg-primary/[0.05]')}
                                    >
                                        <div className="flex items-start justify-between gap-2.5">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="font-mono text-xs text-primary font-semibold shrink-0">
                                                        #{rank}
                                                    </span>
                                                    {mode === 'overall' && row.tied ? (
                                                        <span className="text-[10px] text-amber-300 font-medium shrink-0">
                                                            Tied
                                                        </span>
                                                    ) : null}
                                                    <span className="font-semibold text-white text-sm truncate">
                                                        {row.name}
                                                    </span>
                                                    {isMe && (
                                                        <span className="rounded-full border border-primary/40 bg-primary/15 px-1.5 py-0.2 text-[9px] font-semibold text-primary shrink-0">
                                                            You
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                                                    {flowVersion === 2 ? (
                                                        <>
                                                            <span>Battles {(row.battleXp ?? 0).toLocaleString()}</span>
                                                            <span>· Session {(row.openSessionXp ?? 0).toLocaleString()}</span>
                                                            <span>· Dialogue {(row.openDialogueXp ?? 0).toLocaleString()}</span>
                                                        </>
                                                    ) : (
                                                        <span>
                                                            {row.wins}W · {row.battlesCompleted}B · {row.judgedCount}J
                                                        </span>
                                                    )}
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
                                                    {(row.seasonXp ?? row.totalXp).toLocaleString()} season
                                                </div>
                                            </div>
                                        </div>

                                        {flowVersion === 2 && mode === 'overall' ? (
                                            <StackedXpBar row={row} maxMetric={maxMetric} />
                                        ) : (
                                            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        )}

                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] text-zinc-400 truncate min-w-0">
                                                {flowVersion === 2
                                                    ? getClientPrizeBracketForRank(rank)
                                                    : `${row.categoriesCovered.length}/3 categories`}
                                            </span>
                                            {!readOnly && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-8 text-xs border-primary/30 shrink-0"
                                                    onClick={() => onSelectBreakdown(row)}
                                                >
                                                    Breakdown
                                                </Button>
                                            )}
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
                                        {!readOnly && <th className="px-5 py-3 text-right">Details</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-800/70">
                                    {visibleRows.map((row, idx) => {
                                        const fullIdx = sortedRows.indexOf(row);
                                        const rank =
                                            mode === 'overall'
                                                ? (row.rank ?? (fullIdx >= 0 ? fullIdx + 1 : idx + 1))
                                                : (fullIdx >= 0 ? fullIdx + 1 : idx + 1);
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
                                                <td className="px-5 py-3 min-w-[190px]">
                                                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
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
                                                    {flowVersion === 2 && mode === 'overall' ? (
                                                        <StackedXpBar row={row} maxMetric={maxMetric} />
                                                    ) : (
                                                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                                            <div
                                                                className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                                                                style={{ width: `${pct}%` }}
                                                            />
                                                        </div>
                                                    )}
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
                                                {!readOnly && (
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
                                                )}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </section>
        </div>
    );
}

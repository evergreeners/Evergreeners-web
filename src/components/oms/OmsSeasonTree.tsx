import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { OmsIcon } from '@/components/oms/OmsIcon';
import type { OmsBattleInfo, OmsSeasonPayload } from '@/lib/omsApi';
import { cn } from '@/lib/utils';

interface OmsSeasonTreeProps {
    data: OmsSeasonPayload;
    onSelectBattle: (battleId: number) => void;
}

type BattleStageKey = 'all' | 'topic_needed' | 'awaiting_judge' | 'live' | 'finished';

export function OmsSeasonTree({ data, onSelectBattle }: OmsSeasonTreeProps) {
    const season = data.activeSeason;
    const [mobileStage, setMobileStage] = useState<BattleStageKey>('all');

    const isV2 = season?.flowVersion === 2;
    const isCompleted = season?.status === 'completed';

    const totalBattles = data.battles.length;
    const completedBattles = data.battles.filter(
        (b) => b.status === 'completed' || b.status === 'forfeit'
    ).length;
    const progressPct =
        totalBattles > 0 ? Math.round((completedBattles / totalBattles) * 100) : 0;

    const groups = useMemo(() => {
        const needsTopic = data.battles.filter(
            (b) =>
                b.status === 'scheduled' &&
                (b.topicStatus === 'pending' || b.topicStatus === 'changes_requested')
        );
        const awaitingApproval = data.battles.filter(
            (b) => b.status === 'scheduled' && b.topicStatus === 'submitted'
        );
        const readyToScore = data.battles.filter(
            (b) => b.status === 'scheduled' && b.topicStatus === 'approved'
        );
        const finished = data.battles.filter(
            (b) => b.status === 'completed' || b.status === 'forfeit'
        );

        return [
            {
                key: 'topic_needed' as const,
                title: 'Topic Needed',
                icon: 'edit_note',
                accent: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
                items: needsTopic,
            },
            {
                key: 'awaiting_judge' as const,
                title: 'Awaiting Judge',
                icon: 'gavel',
                accent: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
                items: awaitingApproval,
            },
            {
                key: 'live' as const,
                title: 'Approved & Live',
                icon: 'play_circle',
                accent: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
                items: readyToScore,
            },
            {
                key: 'finished' as const,
                title: 'Completed',
                icon: 'task_alt',
                accent: 'border-white/20 bg-white/5 text-zinc-300',
                items: finished,
            },
        ];
    }, [data.battles]);

    if (!season) return null;

    const openSessions = data.openSessions ?? [];
    const openDialogues = data.openDialogues ?? [];
    const sessionsVoting = openSessions.filter((s) => s.status === 'voting').length;
    const sessionsDone = openSessions.filter((s) => s.status === 'completed').length;
    const dialoguesDone = openDialogues.filter(
        (d) => d.status === 'completed' || d.status === 'verified'
    ).length;

    const championName = isCompleted
        ? data.awards?.champion?.name ?? 'TBD'
        : 'TBD (In Progress)';

    const visibleMobileGroups =
        mobileStage === 'all'
            ? groups
            : groups.filter((g) => g.key === mobileStage);

    const renderBattleNode = (b: OmsBattleInfo) => {
        const winner =
            b.winnerMemberId === b.memberAId
                ? b.memberA?.displayName
                : b.winnerMemberId === b.memberBId
                ? b.memberB?.displayName
                : null;
        const judgeLabel = isV2
            ? b.isAssignedJudge
                ? 'You (Anonymous Judge)'
                : b.judgeAssigned
                ? 'Anonymous Judge'
                : 'No judge assigned'
            : b.judges.map((j) => j.name).join(', ') || 'TBD';

        return (
            <button
                key={b.id}
                type="button"
                onClick={() => onSelectBattle(b.id)}
                className="group w-full min-w-0 text-left rounded-xl border border-white/10 bg-zinc-950/80 hover:border-primary/50 hover:bg-zinc-900/80 px-3.5 py-3 transition-all space-y-1.5 overflow-hidden"
            >
                <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-xs font-semibold text-white truncate min-w-0 group-hover:text-primary transition-colors">
                        <span className="font-mono text-zinc-500 mr-1.5">
                            #{b.battleNumber ?? b.id}
                        </span>
                        {b.memberA?.displayName} vs {b.memberB?.displayName}
                    </span>
                    <OmsIcon
                        name={b.status === 'completed' ? 'check_circle' : b.status === 'forfeit' ? 'flag' : 'schedule'}
                        filled={b.status === 'completed'}
                        className={cn(
                            'text-[16px] shrink-0',
                            b.status === 'completed'
                                ? 'text-emerald-400'
                                : b.status === 'forfeit'
                                ? 'text-red-400'
                                : 'text-zinc-500'
                        )}
                    />
                </div>
                <div className="text-xs text-zinc-400 truncate">
                    {b.topic ? `“${b.topic}”` : 'Topic not submitted yet'}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 min-w-0 pt-0.5">
                    <span className="inline-flex items-center gap-1 truncate min-w-0 flex-1">
                        <OmsIcon name="gavel" className="text-[13px] shrink-0" />
                        <span className="truncate">{judgeLabel}</span>
                    </span>
                    {winner && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold truncate max-w-[48%] shrink-0">
                            <OmsIcon name="emoji_events" className="text-[13px] shrink-0" />
                            <span className="truncate">{winner}</span>
                        </span>
                    )}
                </div>
            </button>
        );
    };

    return (
        <div className="space-y-6">
            {/* Root Node: Season Overview */}
            <div className="relative rounded-2xl border border-primary/30 bg-gradient-to-br from-zinc-950 via-black to-emerald-950/20 p-4 sm:p-6 overflow-hidden">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary shrink-0">
                                <OmsIcon name="account_tree" className="text-[17px]" />
                            </span>
                            <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight break-words">
                                {season.name}
                            </h3>
                            <Badge
                                variant="outline"
                                className={cn(
                                    'capitalize shrink-0 text-[11px]',
                                    isCompleted
                                        ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                                        : season.lockedAt
                                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                        : 'border-white/20 bg-white/5 text-zinc-200'
                                )}
                            >
                                {season.status}
                            </Badge>
                            <Badge
                                variant="outline"
                                className="border-primary/30 bg-primary/5 text-primary text-[11px] shrink-0"
                            >
                                {isV2 ? 'v2 Niche-Matched' : 'v1 Legacy'}
                            </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-zinc-400">
                            <span className="inline-flex items-center gap-1.5">
                                <OmsIcon name="group" className="text-[15px] text-zinc-500" />
                                {data.members.length} members
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <OmsIcon name="swords" className="text-[15px] text-zinc-500" />
                                {completedBattles}/{totalBattles} battles
                            </span>
                            {isV2 && (
                                <>
                                    <span className="inline-flex items-center gap-1.5">
                                        <OmsIcon name="school" className="text-[15px] text-zinc-500" />
                                        {openSessions.length} sessions
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <OmsIcon name="forum" className="text-[15px] text-zinc-500" />
                                        {openDialogues.length} dialogues
                                    </span>
                                </>
                            )}
                            <span className="inline-flex items-center gap-1.5">
                                <OmsIcon name="mic" className="text-[15px] text-zinc-500" />
                                {data.episodes.length} episodes
                            </span>
                        </div>
                    </div>

                    <div className="w-full lg:w-64 space-y-2 shrink-0 rounded-xl border border-white/10 bg-black/60 p-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                            <span className="text-zinc-400">Battle Completion</span>
                            <span className="text-emerald-400 tabular-nums">{progressPct}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-primary transition-all duration-500"
                                style={{ width: `${progressPct}%` }}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Tree Spine & Branches */}
            <div className="relative pl-6 sm:pl-10 space-y-5 sm:space-y-6 before:absolute before:left-[11px] sm:before:left-[15px] before:top-4 before:bottom-6 before:w-px before:bg-gradient-to-b before:from-primary/60 before:via-white/15 before:to-transparent">
                {/* Branch 01: Roster */}
                <section className="relative min-w-0">
                    <span
                        aria-hidden="true"
                        className="absolute -left-6 sm:-left-10 top-4 flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-primary/50 bg-black text-[10px] sm:text-xs font-bold text-primary shadow-sm"
                    >
                        01
                    </span>
                    <div className="rounded-2xl border border-primary/20 bg-zinc-950/70 p-4 sm:p-5 space-y-4 overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-white min-w-0">
                                <OmsIcon name="group" className="text-[19px] text-primary shrink-0" />
                                <span className="truncate">Roster Branch ({data.members.length})</span>
                            </div>
                            <span className="text-xs font-medium text-zinc-400 shrink-0">
                                {isV2 ? 'Niche-matched participants' : 'Target: 3+ categories each'}
                            </span>
                        </div>

                        {data.leaderboard.length === 0 ? (
                            <p className="text-sm text-zinc-500">No members assigned yet.</p>
                        ) : (
                            <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
                                {data.leaderboard.map((row, idx) => {
                                    const catCount = row.categoriesCovered.length;
                                    const catPct = Math.min(100, Math.round((catCount / 3) * 100));
                                    return (
                                        <div
                                            key={row.userId}
                                            className="min-w-0 rounded-xl border border-white/10 bg-black/80 px-3.5 py-3 space-y-2"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="min-w-0 flex-1 flex items-center gap-2">
                                                    <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-white/5 px-1 text-[10px] font-mono font-bold text-zinc-400 shrink-0">
                                                        #{idx + 1}
                                                    </span>
                                                    <span className="text-sm font-semibold text-white truncate">
                                                        {row.name}
                                                    </span>
                                                </div>
                                                <span className="text-xs font-bold text-emerald-400 tabular-nums shrink-0">
                                                    {row.totalXp} XP
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                                                <span className="truncate">
                                                    {row.wins}W · {row.battlesCompleted}B · {row.judgedCount}J
                                                </span>
                                                <span className="tabular-nums shrink-0">
                                                    {catCount}/3 cats
                                                </span>
                                            </div>
                                            <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-primary/70 transition-all"
                                                    style={{ width: `${catPct}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </section>

                {/* Branch 02: Battle Matchup Tree */}
                <section className="relative min-w-0">
                    <span
                        aria-hidden="true"
                        className="absolute -left-6 sm:-left-10 top-4 flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-primary/50 bg-black text-[10px] sm:text-xs font-bold text-primary shadow-sm"
                    >
                        02
                    </span>
                    <div className="rounded-2xl border border-primary/20 bg-zinc-950/70 p-4 sm:p-5 space-y-4 overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-white min-w-0">
                                <OmsIcon name="swords" className="text-[19px] text-primary shrink-0" />
                                <span className="truncate">Battle Matchup Tree ({totalBattles})</span>
                            </div>
                            {totalBattles > 0 && (
                                <span className="text-xs font-medium text-zinc-400">
                                    Tap any battle to manage or score
                                </span>
                            )}
                        </div>

                        {totalBattles === 0 ? (
                            <div className="rounded-xl border border-dashed border-white/15 bg-black/50 p-5 text-sm text-zinc-400 flex items-start gap-3">
                                <OmsIcon name="hub" className="text-[20px] text-primary shrink-0 mt-0.5" />
                                <p>
                                    {isV2
                                        ? 'Pick your niches, then lock the roster in Admin to generate the niche-matched battle draw.'
                                        : 'Lock the roster in Admin to generate the season battle draw.'}
                                </p>
                            </div>
                        ) : (
                            <>
                                {/* Mobile Stage Filter Pills */}
                                <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
                                    <button
                                        type="button"
                                        onClick={() => setMobileStage('all')}
                                        className={cn(
                                            'shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                                            mobileStage === 'all'
                                                ? 'border-primary bg-primary/15 text-white'
                                                : 'border-white/10 bg-black text-zinc-400'
                                        )}
                                    >
                                        All ({totalBattles})
                                    </button>
                                    {groups.map((g) => (
                                        <button
                                            key={g.key}
                                            type="button"
                                            onClick={() => setMobileStage(g.key)}
                                            className={cn(
                                                'shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                                                mobileStage === g.key
                                                    ? 'border-primary bg-primary/15 text-white'
                                                    : 'border-white/10 bg-black text-zinc-400'
                                            )}
                                        >
                                            {g.title} ({g.items.length})
                                        </button>
                                    ))}
                                </div>

                                {/* Mobile Filtered List */}
                                <div className="grid grid-cols-1 gap-3 md:hidden">
                                    {visibleMobileGroups.map((group) => (
                                        <div
                                            key={group.key}
                                            className="min-w-0 rounded-xl border border-white/10 bg-black/70 p-3.5 space-y-2.5"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
                                                    <OmsIcon name={group.icon} className="text-[15px] text-primary" />
                                                    {group.title}
                                                </span>
                                                <Badge variant="outline" className={cn(group.accent, 'text-[11px]')}>
                                                    {group.items.length}
                                                </Badge>
                                            </div>
                                            {group.items.length === 0 ? (
                                                <p className="text-xs text-zinc-500">None in this stage.</p>
                                            ) : (
                                                <div className="space-y-2">
                                                    {group.items.map(renderBattleNode)}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                {/* Desktop 2-Column Stage Grid */}
                                <div className="hidden md:grid grid-cols-2 gap-4">
                                    {groups.map((group) => (
                                        <div
                                            key={group.key}
                                            className="min-w-0 rounded-xl border border-white/10 bg-black/70 p-4 space-y-3 overflow-hidden"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300 truncate">
                                                    <OmsIcon name={group.icon} className="text-[16px] text-primary" />
                                                    {group.title}
                                                </span>
                                                <Badge variant="outline" className={cn(group.accent, 'shrink-0')}>
                                                    {group.items.length}
                                                </Badge>
                                            </div>
                                            {group.items.length === 0 ? (
                                                <p className="text-xs text-zinc-500">None in this stage.</p>
                                            ) : (
                                                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                                    {group.items.map(renderBattleNode)}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                </section>

                {/* Branch 03 (v2 only): Open Sessions & Open Dialogues */}
                {isV2 && (
                    <section className="relative min-w-0">
                        <span
                            aria-hidden="true"
                            className="absolute -left-6 sm:-left-10 top-4 flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-primary/50 bg-black text-[10px] sm:text-xs font-bold text-primary shadow-sm"
                        >
                            03
                        </span>
                        <div className="rounded-2xl border border-primary/20 bg-zinc-950/70 p-4 sm:p-5 space-y-4 overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-white">
                                    <OmsIcon name="layers" className="text-[19px] text-primary shrink-0" />
                                    <span>v2 Stages — Open Sessions &amp; Dialogues</span>
                                </div>
                                <span className="text-xs text-zinc-400">
                                    Solo teaching &amp; paired conversations
                                </span>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="rounded-xl border border-white/10 bg-black/80 p-4 space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                                            <OmsIcon name="school" className="text-[16px]" />
                                            Stage 2 · Open Sessions
                                        </span>
                                        <Badge variant="outline" className="border-white/15 text-zinc-300 text-[11px]">
                                            {openSessions.length} total
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-zinc-400">
                                        {sessionsVoting} in 48h voting · {sessionsDone} completed
                                    </p>
                                </div>

                                <div className="rounded-xl border border-white/10 bg-black/80 p-4 space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                                            <OmsIcon name="forum" className="text-[16px]" />
                                            Stage 3 · Open Dialogues
                                        </span>
                                        <Badge variant="outline" className="border-white/15 text-zinc-300 text-[11px]">
                                            {openDialogues.length} groups
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-zinc-400">
                                        {dialoguesDone} of {openDialogues.length} completed (+100 XP each)
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {/* Final Branch: Finale & Honours */}
                <section className="relative min-w-0">
                    <span
                        aria-hidden="true"
                        className="absolute -left-6 sm:-left-10 top-4 flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-amber-400/50 bg-black text-[10px] sm:text-xs font-bold text-amber-300 shadow-sm"
                    >
                        {isV2 ? '04' : '03'}
                    </span>
                    <div className="rounded-2xl border border-amber-500/25 bg-zinc-950/70 p-4 sm:p-5 space-y-4 overflow-hidden">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-white">
                                <OmsIcon name="workspace_premium" className="text-[19px] text-amber-400 shrink-0" />
                                <span>Finale &amp; Honours</span>
                            </div>
                            <Badge
                                variant="outline"
                                className={
                                    isCompleted
                                        ? 'border-amber-400/40 bg-amber-400/10 text-amber-300 text-[11px]'
                                        : 'border-white/15 text-zinc-400 text-[11px]'
                                }
                            >
                                {isCompleted ? 'Finalized' : 'Pending Completion'}
                            </Badge>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="min-w-0 rounded-xl border border-white/10 bg-black/80 p-3.5 space-y-1">
                                <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                                    <OmsIcon name="emoji_events" className="text-[16px] shrink-0" />
                                    Champion
                                </div>
                                <div className="text-sm font-bold text-white truncate">
                                    {championName}
                                </div>
                            </div>
                            <div className="min-w-0 rounded-xl border border-white/10 bg-black/80 p-3.5 space-y-1">
                                <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                                    <OmsIcon name="military_tech" className="text-[16px] shrink-0" />
                                    Best Judge
                                </div>
                                <div className="text-sm font-bold text-white truncate">
                                    {isV2
                                        ? 'Anonymous (v2)'
                                        : isCompleted
                                        ? data.awards?.bestJudge?.name ?? 'TBD'
                                        : 'TBD (In Progress)'}
                                </div>
                            </div>
                            <div className="min-w-0 rounded-xl border border-white/10 bg-black/80 p-3.5 space-y-1">
                                <div className="text-xs font-semibold text-sky-300 flex items-center gap-1.5">
                                    <OmsIcon name="mic" className="text-[16px] shrink-0" />
                                    Episodes Recorded
                                </div>
                                <div className="text-sm font-bold text-white tabular-nums">
                                    {data.episodes.length}
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </div>
    );
}

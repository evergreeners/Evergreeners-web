import { Award, CheckCircle2, Clock, Crown, Gavel, Mic, Swords, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { OmsBattleInfo, OmsSeasonPayload } from '@/lib/omsApi';

interface OmsSeasonTreeProps {
    data: OmsSeasonPayload;
    onSelectBattle: (battleId: number) => void;
}

export function OmsSeasonTree({ data, onSelectBattle }: OmsSeasonTreeProps) {
    const season = data.activeSeason;
    if (!season) return null;

    const totalBattles = data.battles.length;
    const completedBattles = data.battles.filter(
        (b) => b.status === 'completed' || b.status === 'forfeit'
    ).length;

    const needsTopic = data.battles.filter(
        (b) => b.status === 'scheduled' && (b.topicStatus === 'pending' || b.topicStatus === 'changes_requested')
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

    const groups: Array<{
        title: string;
        accent: string;
        items: OmsBattleInfo[];
    }> = [
        { title: 'Topic Needed', accent: 'border-amber-500/40 text-amber-300', items: needsTopic },
        { title: 'Awaiting Judge Approval', accent: 'border-sky-500/40 text-sky-300', items: awaitingApproval },
        { title: 'Approved & Live', accent: 'border-emerald-500/40 text-emerald-300', items: readyToScore },
        { title: 'Completed & Forfeits', accent: 'border-white/20 text-zinc-300', items: finished },
    ];

    return (
        <div className="space-y-6">
            {/* Root Node */}
            <div className="relative rounded-2xl border border-emerald-500/40 bg-black p-4 sm:p-5 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shrink-0" />
                            <h3 className="text-base sm:text-lg font-bold text-white break-words">{season.name}</h3>
                            <Badge variant="outline" className="border-white/20 text-zinc-200 capitalize shrink-0">
                                {season.status}
                            </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-zinc-400">
                            {data.members.length} members · {completedBattles}/{totalBattles} battles finished · {data.episodes.length} finale episodes
                        </p>
                    </div>
                    <div className="w-full sm:w-56 space-y-1.5">
                        <div className="flex justify-between text-xs font-semibold text-zinc-400">
                            <span>Season Progress</span>
                            <span className="text-emerald-400">
                                {totalBattles > 0 ? Math.round((completedBattles / totalBattles) * 100) : 0}%
                            </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                                className="h-full bg-emerald-500 transition-all duration-300"
                                style={{
                                    width: `${totalBattles > 0 ? (completedBattles / totalBattles) * 100 : 0}%`,
                                }}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Tree Branches */}
            <div className="relative pl-3.5 sm:pl-8 space-y-6 sm:space-y-8 before:absolute before:left-1.5 sm:before:left-3.5 before:top-0 before:bottom-4 before:w-px before:bg-white/20">
                {/* Branch 1: Roster & Category Coverage */}
                <div className="relative min-w-0">
                    <span
                        aria-hidden="true"
                        className="absolute -left-3.5 sm:-left-8 top-4 h-px w-3.5 sm:w-8 bg-white/20"
                    />
                    <div className="rounded-2xl border border-primary/25 bg-black p-3.5 sm:p-5 space-y-4 overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-bold text-white min-w-0">
                                <Users className="h-4 w-4 text-emerald-400 shrink-0" />
                                <span className="truncate">Roster Branch ({data.members.length} Members)</span>
                            </div>
                            <span className="text-xs font-medium text-zinc-400 shrink-0">
                                Target: 3+ categories each
                            </span>
                        </div>
                        {data.leaderboard.length === 0 ? (
                            <p className="text-sm text-zinc-500">No members assigned yet.</p>
                        ) : (
                            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                {data.leaderboard.map((row, idx) => (
                                    <div
                                        key={row.userId}
                                        className="min-w-0 rounded-xl border border-primary/20 bg-black px-3.5 py-2.5 flex items-center justify-between gap-2"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="text-sm font-semibold text-white truncate">
                                                #{idx + 1} {row.name}
                                            </div>
                                            <div className="text-xs text-zinc-400 truncate">
                                                {row.wins}W · {row.battlesCompleted}B · {row.judgedCount}J
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <div className="text-xs font-bold text-emerald-400 tabular-nums">
                                                {row.totalXp} XP
                                            </div>
                                            <div className="text-[11px] text-zinc-400">
                                                {row.categoriesCovered.length}/3 cats
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Branch 2: Battle Matchup Tree */}
                <div className="relative min-w-0">
                    <span
                        aria-hidden="true"
                        className="absolute -left-3.5 sm:-left-8 top-4 h-px w-3.5 sm:w-8 bg-white/20"
                    />
                    <div className="rounded-2xl border border-primary/25 bg-black p-3.5 sm:p-5 space-y-5 overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-bold text-white min-w-0">
                                <Swords className="h-4 w-4 text-emerald-400 shrink-0" />
                                <span className="truncate">Battle Matchup Tree ({totalBattles})</span>
                            </div>
                            <span className="text-xs font-medium text-zinc-400">
                                Click any node to manage or score
                            </span>
                        </div>

                        {totalBattles === 0 ? (
                            <p className="text-sm text-zinc-500">
                                Lock the roster in Admin to generate the randomized battle tree.
                            </p>
                        ) : (
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                {groups.map((group) => (
                                    <div
                                        key={group.title}
                                        className="min-w-0 rounded-xl border border-primary/20 bg-black p-3.5 sm:p-4 space-y-3 w-full overflow-hidden"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-bold uppercase tracking-wider text-zinc-300 truncate">
                                                {group.title}
                                            </span>
                                            <Badge variant="outline" className={`${group.accent} shrink-0`}>
                                                {group.items.length}
                                            </Badge>
                                        </div>
                                        {group.items.length === 0 ? (
                                            <p className="text-xs text-zinc-500">None in this stage.</p>
                                        ) : (
                                            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                                {group.items.map((b) => {
                                                    const winner =
                                                        b.winnerMemberId === b.memberAId
                                                            ? b.memberA?.displayName
                                                            : b.winnerMemberId === b.memberBId
                                                            ? b.memberB?.displayName
                                                            : null;
                                                    const isV2 = data.activeSeason?.flowVersion === 2;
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
                                                            className="w-full min-w-0 text-left rounded-lg border border-primary/20 bg-black/70 hover:border-emerald-500/50 px-3 py-2.5 transition-colors space-y-1 overflow-hidden"
                                                        >
                                                            <div className="flex items-center justify-between gap-2 min-w-0">
                                                                <span className="text-xs font-bold text-white truncate min-w-0">
                                                                    <span className="font-mono text-zinc-500 mr-1.5">
                                                                        #{b.battleNumber ?? b.id}
                                                                    </span>
                                                                    {b.memberA?.displayName} vs {b.memberB?.displayName}
                                                                </span>
                                                                {b.status === 'completed' ? (
                                                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                                                ) : (
                                                                    <Clock className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                                                                )}
                                                            </div>
                                                            <div className="text-xs text-zinc-400 truncate">
                                                                {b.topic ? `“${b.topic}”` : 'Topic not submitted yet'}
                                                            </div>
                                                            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 min-w-0">
                                                                <span className="inline-flex items-center gap-1 truncate min-w-0 flex-1">
                                                                    <Gavel className="h-3 w-3 shrink-0" />
                                                                    <span className="truncate">{judgeLabel}</span>
                                                                </span>
                                                                {winner && (
                                                                    <span className="text-emerald-400 font-semibold truncate max-w-[48%] shrink-0">
                                                                        Won: {winner}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Branch 3: Finale Episodes & Podium */}
                <div className="relative min-w-0">
                    <span
                        aria-hidden="true"
                        className="absolute -left-3.5 sm:-left-8 top-4 h-px w-3.5 sm:w-8 bg-white/20"
                    />
                    <div className="rounded-2xl border border-primary/25 bg-black p-3.5 sm:p-5 space-y-4 overflow-hidden">
                        <div className="flex items-center gap-2 text-sm font-bold text-white">
                            <Crown className="h-4 w-4 text-amber-400 shrink-0" />
                            <span>Finale &amp; Awards Branch</span>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="min-w-0 rounded-xl border border-primary/20 bg-black p-3.5 space-y-1">
                                <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                                    <Crown className="h-3.5 w-3.5 shrink-0" /> Champion
                                </div>
                                <div className="text-sm font-bold text-white truncate">
                                    {data.awards?.champion?.name ?? 'TBD'}
                                </div>
                            </div>
                            <div className="min-w-0 rounded-xl border border-primary/20 bg-black p-3.5 space-y-1">
                                <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                                    <Award className="h-3.5 w-3.5 shrink-0" /> Best Judge
                                </div>
                                <div className="text-sm font-bold text-white truncate">
                                    {data.activeSeason?.flowVersion === 2
                                        ? 'Anonymous (v2)'
                                        : data.awards?.bestJudge?.name ?? 'TBD'}
                                </div>
                            </div>
                            <div className="min-w-0 rounded-xl border border-primary/20 bg-black p-3.5 space-y-1">
                                <div className="text-xs font-semibold text-sky-300 flex items-center gap-1.5">
                                    <Mic className="h-3.5 w-3.5 shrink-0" /> Episodes Recorded
                                </div>
                                <div className="text-sm font-bold text-white">
                                    {data.episodes.length}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

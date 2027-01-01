import { OmsIcon } from '@/components/oms/OmsIcon';
import { Badge } from '@/components/ui/badge';
import { OmsMemberAvatar } from '@/components/oms/OmsMemberAvatar';
import type { OmsBattleInfo } from '@/lib/omsApi';
import { getMatchTierLabel, getSubNicheLabel } from '@/lib/omsNiches';
import { cn } from '@/lib/utils';

interface OmsFixturesBoardProps {
    battles: OmsBattleInfo[];
    currentMemberId: number | null;
    onOpenBattle: (battle: OmsBattleInfo) => void;
}

function getBattleStageProgress(battle: OmsBattleInfo): {
    step: 1 | 2 | 3;
    pct: number;
    label: string;
    tone: 'amber' | 'sky' | 'emerald' | 'red';
} {
    if (battle.status === 'forfeit') {
        return { step: 3, pct: 100, label: 'Forfeit', tone: 'red' };
    }
    if (battle.status === 'completed') {
        return { step: 3, pct: 100, label: '3/3 Scored', tone: 'emerald' };
    }
    if (battle.topicStatus === 'approved') {
        return { step: 2, pct: 66, label: '2/3 Ready', tone: 'sky' };
    }
    if (battle.topicStatus === 'submitted') {
        return { step: 1, pct: 40, label: '1/3 Review', tone: 'amber' };
    }
    return { step: 1, pct: 20, label: '1/3 Topic', tone: 'amber' };
}

export function OmsFixturesBoard({
    battles,
    currentMemberId,
    onOpenBattle,
}: OmsFixturesBoardProps) {
    const needsAction = battles.filter(
        (b) => b.status === 'scheduled' && b.topicStatus !== 'approved'
    );
    const readyActive = battles.filter(
        (b) => b.status === 'scheduled' && b.topicStatus === 'approved'
    );
    const finished = battles.filter(
        (b) => b.status === 'completed' || b.status === 'forfeit'
    );

    const total = battles.length;
    const finishedPct = total > 0 ? Math.round((finished.length / total) * 100) : 0;
    const readyPct = total > 0 ? Math.round((readyActive.length / total) * 100) : 0;
    const pendingPct = total > 0 ? Math.max(0, 100 - finishedPct - readyPct) : 0;

    const columns = [
        {
            id: 'needs-action',
            title: 'Topic & Approval',
            iconName: 'schedule',
            accent: 'text-amber-300 border-amber-500/30',
            items: needsAction,
            emptyText: 'No battles waiting on topic setup.',
        },
        {
            id: 'ready',
            title: 'Ready to Clash',
            iconName: 'swords',
            accent: 'text-sky-300 border-sky-500/30',
            items: readyActive,
            emptyText: 'No approved fixtures pending scores.',
        },
        {
            id: 'finished',
            title: 'Completed & Scored',
            iconName: 'check_circle',
            accent: 'text-emerald-300 border-emerald-500/30',
            items: finished,
            emptyText: 'No completed fixtures yet.',
        },
    ];

    return (
        <div className="space-y-4">
            {/* Proportional 3-Stage Summary Bar */}
            {total > 0 && (
                <section
                    aria-label="Fixture stage overview"
                    className="rounded-xl border border-primary/25 bg-black p-3.5 sm:p-4 space-y-2.5"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-white">
                            Stage Progress · {finished.length}/{total} Completed ({finishedPct}%)
                        </span>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400 tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-amber-400" />
                                Setup: {needsAction.length}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-sky-400" />
                                Ready: {readyActive.length}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                                Scored: {finished.length}
                            </span>
                        </div>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden flex">
                        {finished.length > 0 && (
                            <div
                                className="h-full bg-emerald-400 transition-all duration-300"
                                style={{ width: `${finishedPct}%` }}
                            />
                        )}
                        {readyActive.length > 0 && (
                            <div
                                className="h-full bg-sky-400 transition-all duration-300"
                                style={{ width: `${readyPct}%` }}
                            />
                        )}
                        {needsAction.length > 0 && (
                            <div
                                className="h-full bg-amber-400/90 transition-all duration-300"
                                style={{ width: `${pendingPct}%` }}
                            />
                        )}
                    </div>
                </section>
            )}

            <div className="grid gap-4 lg:grid-cols-3">
                {columns.map((col) => {
                    return (
                        <section
                            key={col.id}
                            aria-label={col.title}
                            className="min-w-0 rounded-2xl border border-primary/25 bg-black p-3.5 sm:p-4 space-y-3"
                        >
                            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                                <div className="flex items-center gap-2 min-w-0">
                                    <OmsIcon
                                        name={col.iconName}
                                        className={cn(
                                            'text-[18px] shrink-0',
                                            col.accent.split(' ')[0]
                                        )}
                                    />
                                    <h3 className="text-sm font-bold text-white truncate">
                                        {col.title}
                                    </h3>
                                </div>
                                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-zinc-300 tabular-nums shrink-0">
                                    {col.items.length}
                                </span>
                            </div>

                            {col.items.length === 0 ? (
                                <p className="py-6 text-center text-xs text-zinc-500">
                                    {col.emptyText}
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {col.items.map((battle) => {
                                        const progress = getBattleStageProgress(battle);
                                        const isParticipant =
                                            currentMemberId !== null &&
                                            (battle.memberAId === currentMemberId ||
                                                battle.memberBId === currentMemberId);
                                        const isJudge =
                                            currentMemberId !== null &&
                                            (battle.isAssignedJudge ||
                                                battle.judgeMemberId === currentMemberId ||
                                                battle.judges?.some(
                                                    (j) => j.judgeMemberId === currentMemberId
                                                ));
                                        const isSubmission = battle.battleFormat === 'submission';
                                        const peerVotingOpen = Boolean(
                                            battle.status === 'completed' &&
                                                battle.peerVoting?.isWindowOpen
                                        );
                                        const winnerName =
                                            battle.winnerMemberId === battle.memberAId
                                                ? battle.memberA?.displayName
                                                : battle.winnerMemberId === battle.memberBId
                                                ? battle.memberB?.displayName
                                                : null;

                                        const barColor =
                                            progress.tone === 'emerald'
                                                ? 'bg-emerald-400'
                                                : progress.tone === 'sky'
                                                ? 'bg-sky-400'
                                                : progress.tone === 'red'
                                                ? 'bg-red-400'
                                                : 'bg-amber-400';

                                        return (
                                            <button
                                                key={battle.id}
                                                type="button"
                                                onClick={() => onOpenBattle(battle)}
                                                className={cn(
                                                    'w-full min-w-0 overflow-hidden text-left rounded-xl border p-3.5 space-y-2.5 transition-all hover:border-primary/50 hover:bg-primary/[0.04]',
                                                    isParticipant || isJudge
                                                        ? 'border-primary/40 bg-zinc-950'
                                                        : 'border-white/10 bg-white/[0.02]'
                                                )}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0 flex-1 space-y-1.5">
                                                        {/* Visual Challenger -> Host Matchup Row */}
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="font-mono text-[11px] text-zinc-500 shrink-0">
                                                                #{battle.battleNumber ?? battle.id}
                                                            </span>
                                                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                                                <OmsMemberAvatar
                                                                    name={battle.memberA?.displayName}
                                                                    image={battle.memberA?.image}
                                                                    size="xs"
                                                                />
                                                                <span className="text-xs sm:text-sm font-semibold text-white truncate">
                                                                    {battle.memberA?.displayName ?? 'Member A'}
                                                                </span>
                                                                <OmsIcon name="arrow_forward" className="text-[14px] text-primary shrink-0" />
                                                                <OmsMemberAvatar
                                                                    name={battle.memberB?.displayName}
                                                                    image={battle.memberB?.image}
                                                                    size="xs"
                                                                />
                                                                <span className="text-xs sm:text-sm font-semibold text-white truncate">
                                                                    {battle.memberB?.displayName ?? 'Member B'}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        <div className="text-xs text-zinc-400 truncate">
                                                            {battle.topic
                                                                ? battle.topic
                                                                : battle.matchedSubNicheId
                                                                ? getSubNicheLabel(
                                                                      battle.matchedSubNicheId
                                                                  )
                                                                : 'Topic pending'}
                                                        </div>
                                                    </div>
                                                    {battle.status === 'forfeit' ? (
                                                        <OmsIcon name="flag" className="text-[15px] text-red-400 shrink-0 mt-0.5" />
                                                    ) : isJudge ? (
                                                        <OmsIcon name="gavel" className="text-[15px] text-primary shrink-0 mt-0.5" />
                                                    ) : null}
                                                </div>

                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Badge
                                                        variant="outline"
                                                        className={cn(
                                                            'text-[10px] h-5 px-1.5 gap-1',
                                                            isSubmission
                                                                ? 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                                                                : 'border-white/15 bg-transparent text-zinc-400'
                                                        )}
                                                    >
                                                        {isSubmission ? (
                                                            <>
                                                                <OmsIcon name="description" className="text-[12px]" />
                                                                Submission
                                                            </>
                                                        ) : (
                                                            <>
                                                                <OmsIcon name="videocam" className="text-[12px]" />
                                                                Live Session
                                                            </>
                                                        )}
                                                    </Badge>
                                                    {peerVotingOpen && (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-teal-500/35 bg-teal-500/10 text-teal-300 text-[10px] h-5 px-1.5"
                                                        >
                                                            Peer Voting Open
                                                        </Badge>
                                                    )}
                                                </div>

                                                {battle.status === 'completed' &&
                                                    battle.memberAAvgScore != null &&
                                                    battle.memberBAvgScore != null && (
                                                        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-2.5 py-1.5 text-[11px] tabular-nums">
                                                            <span className="font-semibold text-white shrink-0">
                                                                {battle.memberAAvgScore.toFixed(1)}{' '}
                                                                –{' '}
                                                                {battle.memberBAvgScore.toFixed(1)}
                                                            </span>
                                                            <span className="text-emerald-300 truncate">
                                                                {winnerName
                                                                    ? `${winnerName} won`
                                                                    : 'Tie'}
                                                            </span>
                                                        </div>
                                                    )}

                                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                                    <span className="text-zinc-400 truncate min-w-0">
                                                        {battle.matchedSubNicheId
                                                            ? `${getSubNicheLabel(
                                                                  battle.matchedSubNicheId
                                                              )}${
                                                                  battle.matchTier
                                                                      ? ` · ${getMatchTierLabel(
                                                                            battle.matchTier
                                                                        )}`
                                                                      : ''
                                                              }`
                                                            : battle.category ?? 'General'}
                                                    </span>
                                                    <span className="font-mono text-zinc-300 shrink-0">
                                                        {progress.label}
                                                    </span>
                                                </div>

                                                <div
                                                    className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden"
                                                    aria-label={`Fixture progress: ${progress.label}`}
                                                >
                                                    <div
                                                        className={cn(
                                                            'h-full rounded-full transition-all duration-300',
                                                            barColor
                                                        )}
                                                        style={{ width: `${progress.pct}%` }}
                                                    />
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}

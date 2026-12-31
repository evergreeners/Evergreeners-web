import { CheckCircle2, Clock, Flag, Gavel, Swords } from 'lucide-react';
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

    const columns = [
        {
            id: 'needs-action',
            title: 'Topic & Approval',
            icon: Clock,
            accent: 'text-amber-300 border-amber-500/30',
            items: needsAction,
            emptyText: 'No battles waiting on topic setup.',
        },
        {
            id: 'ready',
            title: 'Ready to Clash',
            icon: Swords,
            accent: 'text-sky-300 border-sky-500/30',
            items: readyActive,
            emptyText: 'No approved fixtures pending scores.',
        },
        {
            id: 'finished',
            title: 'Completed & Scored',
            icon: CheckCircle2,
            accent: 'text-emerald-300 border-emerald-500/30',
            items: finished,
            emptyText: 'No completed fixtures yet.',
        },
    ];

    return (
        <div className="grid gap-4 lg:grid-cols-3">
            {columns.map((col) => {
                const ColIcon = col.icon;
                return (
                    <section
                        key={col.id}
                        aria-label={col.title}
                        className="rounded-2xl border border-primary/25 bg-black p-3.5 sm:p-4 space-y-3"
                    >
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                            <div className="flex items-center gap-2">
                                <ColIcon className={cn('h-4 w-4 shrink-0', col.accent.split(' ')[0])} />
                                <h3 className="text-sm font-bold text-white">{col.title}</h3>
                            </div>
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-zinc-300 tabular-nums">
                                {col.items.length}
                            </span>
                        </div>

                        {col.items.length === 0 ? (
                            <p className="py-6 text-center text-xs text-zinc-500">{col.emptyText}</p>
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
                                                'w-full text-left rounded-xl border p-3.5 space-y-2.5 transition-all hover:border-primary/50 hover:bg-primary/[0.04]',
                                                isParticipant || isJudge
                                                    ? 'border-primary/35 bg-primary/[0.03]'
                                                    : 'border-white/10 bg-white/[0.02]'
                                            )}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="text-sm font-semibold text-white truncate">
                                                        {battle.memberA?.displayName ?? 'Member A'} vs{' '}
                                                        {battle.memberB?.displayName ?? 'Member B'}
                                                    </div>
                                                    <div className="text-xs text-zinc-400 truncate mt-0.5">
                                                        {battle.topic
                                                            ? battle.topic
                                                            : battle.matchedSubNicheId
                                                            ? getSubNicheLabel(battle.matchedSubNicheId)
                                                            : 'Topic pending'}
                                                    </div>
                                                </div>
                                                {battle.status === 'forfeit' ? (
                                                    <Flag className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" />
                                                ) : isJudge ? (
                                                    <Gavel className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                                                ) : null}
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                                <span className="text-zinc-400 truncate">
                                                    {battle.matchedSubNicheId
                                                        ? `${getSubNicheLabel(battle.matchedSubNicheId)}${
                                                              battle.matchTier
                                                                  ? ` · ${getMatchTierLabel(battle.matchTier)}`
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
    );
}

import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { OmsIcon } from '@/components/oms/OmsIcon';
import type { OmsBattleInfo, OmsEpisodeInfo, OmsMyXpResponse, OmsXpEntry } from '@/lib/omsApi';
import { formatXpAmount, formatXpEntryDate, getXpReasonMeta, sortXpEntries } from '@/lib/omsXp';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface OmsXpHistoryProps {
    data: OmsMyXpResponse | null;
    loading: boolean;
    error: boolean;
    onRetry: () => void;
    battles?: OmsBattleInfo[];
    episodes?: OmsEpisodeInfo[];
    onOpenBattle?: (battle: OmsBattleInfo) => void;
}

interface XpEntryRowProps {
    entry: OmsXpEntry;
    battle?: OmsBattleInfo;
    episode?: OmsEpisodeInfo;
    onOpenBattle?: (battle: OmsBattleInfo) => void;
}

function XpEntryRow({ entry, battle, episode, onOpenBattle }: XpEntryRowProps) {
    const reasonMeta = getXpReasonMeta(entry.reason);
    const isPositive = entry.amount > 0;
    const isNegative = entry.amount < 0;

    let reference: ReactNode;
    if (entry.battleId != null) {
        const displayBattleNum = battle?.battleNumber ?? entry.battleNumber ?? entry.battleId;
        const label = `Battle #${displayBattleNum}`;
        reference =
            battle && onOpenBattle ? (
                <button
                    type="button"
                    onClick={() => onOpenBattle(battle)}
                    className="inline-flex max-w-full items-center gap-1.5 text-left text-xs font-medium text-emerald-400 hover:text-emerald-300 hover:underline transition-colors"
                >
                    <OmsIcon name="swords" className="text-[14px] shrink-0" />
                    <span className="break-words">
                        {label}
                        {battle.topic ? ` · ${battle.topic}` : ''}
                    </span>
                </button>
            ) : (
                <span className="inline-flex max-w-full items-center gap-1.5 text-xs text-zinc-400">
                    <OmsIcon name="swords" className="text-[14px] shrink-0 text-zinc-500" />
                    <span className="break-words">{label}</span>
                </span>
            );
    } else if (entry.episodeId != null) {
        reference = (
            <span className="inline-flex max-w-full items-center gap-1.5 text-xs text-zinc-400">
                <OmsIcon name="mic" className="text-[14px] shrink-0 text-zinc-500" />
                <span className="break-words">
                    Episode #{entry.episodeId}
                    {episode ? ` · ${episode.title}` : ''}
                </span>
            </span>
        );
    } else if (entry.redemptionId != null) {
        reference = (
            <Link
                to="/oms/rewards"
                className="inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 hover:underline transition-colors"
            >
                <OmsIcon name="redeem" className="text-[14px] shrink-0" />
                <span className="break-words">Reward redemption #{entry.redemptionId}</span>
            </Link>
        );
    } else {
        reference = <span className="text-xs text-zinc-500">Reference unavailable</span>;
    }

    return (
        <li className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge variant="outline" className={reasonMeta.badgeClass}>
                        {reasonMeta.label}
                    </Badge>
                    <span className="text-xs text-zinc-500">
                        {formatXpEntryDate(entry.createdAt)}
                    </span>
                </div>
                <div className="min-w-0">{reference}</div>
            </div>
            <div
                className={`shrink-0 text-sm font-semibold tabular-nums sm:text-right ${
                    isPositive
                        ? 'text-emerald-400'
                        : isNegative
                        ? 'text-red-300'
                        : 'text-zinc-300'
                }`}
            >
                {formatXpAmount(entry.amount)}
            </div>
        </li>
    );
}

export function OmsXpHistory({
    data,
    loading,
    error,
    onRetry,
    battles = [],
    episodes = [],
    onOpenBattle,
}: OmsXpHistoryProps) {
    const sortedEntries = useMemo(
        () => sortXpEntries(data?.entries ?? []),
        [data?.entries]
    );
    const battleById = useMemo(
        () => new Map(battles.map((battle) => [battle.id, battle])),
        [battles]
    );
    const episodeById = useMemo(
        () => new Map(episodes.map((episode) => [episode.id, episode])),
        [episodes]
    );

    const showSkeleton = loading && !data;
    const showError = !loading && error;
    const balance = data?.balance;

    return (
        <section
            aria-labelledby="oms-xp-history-heading"
            className="rounded-xl border border-primary/25 bg-black overflow-hidden"
        >
            <div className="flex flex-col gap-3 border-b border-primary/25 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-2.5">
                    <OmsIcon name="history" className="mt-0.5 text-[18px] shrink-0 text-emerald-400" />
                    <div className="min-w-0">
                        <h2 id="oms-xp-history-heading" className="font-semibold text-white">
                            My XP History
                        </h2>
                        <p className="text-xs text-zinc-500">
                            Itemized XP transactions, newest first.
                        </p>
                    </div>
                </div>

                <div className="text-left sm:text-right">
                    <div className="text-xs text-zinc-500">Current XP Balance</div>
                    <div className="text-xl font-bold tabular-nums text-emerald-400">
                        {typeof balance === 'number' ? `${balance.toLocaleString()} XP` : '—'}
                    </div>
                </div>
            </div>

            {showSkeleton ? (
                <div className="divide-y divide-zinc-800/70" aria-busy="true" aria-live="polite">
                    {[0, 1, 2].map((index) => (
                        <div
                            key={index}
                            className="flex items-center justify-between gap-4 px-5 py-4"
                        >
                            <div className="min-w-0 flex-1 space-y-2">
                                <div className="h-4 w-36 max-w-full animate-pulse rounded bg-black" />
                                <div className="h-3 w-24 max-w-full animate-pulse rounded bg-black/70" />
                            </div>
                            <div className="h-4 w-16 shrink-0 animate-pulse rounded bg-black" />
                        </div>
                    ))}
                    <span className="sr-only">Loading XP history...</span>
                </div>
            ) : showError ? (
                <div className="space-y-3 px-5 py-10 text-center">
                    <OmsIcon name="error" className="mx-auto text-[24px] text-amber-400" />
                    <div className="space-y-1">
                        <p className="text-sm font-medium text-zinc-200">
                            Unable to load XP history
                        </p>
                        <p className="text-xs text-zinc-500">
                            Something went wrong while fetching your ledger. Please try again.
                        </p>
                    </div>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={onRetry}
                        className="border-primary/30 bg-black text-zinc-200 hover:bg-zinc-800 hover:text-white"
                    >
                        <OmsIcon name="refresh" className="mr-1.5 text-[16px]" />
                        Retry
                    </Button>
                </div>
            ) : sortedEntries.length === 0 ? (
                <div className="space-y-2 px-5 py-10 text-center">
                    <OmsIcon name="military_tech" className="mx-auto text-[24px] text-zinc-600" />
                    <p className="text-sm font-medium text-zinc-300">No XP history yet</p>
                    <p className="mx-auto max-w-md text-xs text-zinc-500">
                        Complete or judge a battle, or take part in an episode, to see your XP
                        entries here.
                    </p>
                </div>
            ) : (
                <>
                    <ul className="divide-y divide-zinc-800/70">
                        {sortedEntries.map((entry) => (
                            <XpEntryRow
                                key={entry.id}
                                entry={entry}
                                battle={
                                    entry.battleId != null
                                        ? battleById.get(entry.battleId)
                                        : undefined
                                }
                                episode={
                                    entry.episodeId != null
                                        ? episodeById.get(entry.episodeId)
                                        : undefined
                                }
                                onOpenBattle={onOpenBattle}
                            />
                        ))}
                    </ul>
                    {sortedEntries.length >= 50 && (
                        <div className="border-t border-primary/20 px-5 py-3 text-[11px] text-zinc-500">
                            Showing the latest {sortedEntries.length} entries. Your balance includes
                            all XP activity.
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

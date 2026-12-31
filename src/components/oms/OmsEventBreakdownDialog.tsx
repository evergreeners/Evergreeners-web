import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import type { OmsLeaderboardRow } from '@/lib/omsApi';

interface OmsEventBreakdownDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    row: OmsLeaderboardRow | null;
}

const STAGE_LABEL: Record<string, string> = {
    battle: 'Battle',
    open_session: 'Open Session',
    open_dialogue: 'Open Dialogue',
    judge_bonus: 'Judge Bonus',
    episode: 'Episode',
};

export function OmsEventBreakdownDialog({
    open,
    onOpenChange,
    row,
}: OmsEventBreakdownDialogProps) {
    if (!row) return null;
    const events = row.eventBreakdown ?? [];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-zinc-950 border-primary/25 text-zinc-100 max-w-lg max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{row.name} — Points Breakdown</DialogTitle>
                    <DialogDescription className="text-zinc-400">
                        Event-by-event XP totals for this Season. Judge identities and Open Session
                        voter identities remain confidential.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                    <div className="rounded-lg border border-white/10 bg-black p-2.5">
                        <div className="text-[11px] uppercase text-zinc-500">Battles</div>
                        <div className="font-semibold text-white tabular-nums">
                            {(row.battleXp ?? 0).toLocaleString()}
                        </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black p-2.5">
                        <div className="text-[11px] uppercase text-zinc-500">Sessions</div>
                        <div className="font-semibold text-white tabular-nums">
                            {(row.openSessionXp ?? 0).toLocaleString()}
                        </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black p-2.5">
                        <div className="text-[11px] uppercase text-zinc-500">Dialogue</div>
                        <div className="font-semibold text-white tabular-nums">
                            {(row.openDialogueXp ?? 0).toLocaleString()}
                        </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black p-2.5">
                        <div className="text-[11px] uppercase text-zinc-500">Judge</div>
                        <div className="font-semibold text-emerald-400 tabular-nums">
                            {(row.judgeXp ?? 0).toLocaleString()}
                        </div>
                    </div>
                </div>

                {events.length === 0 ? (
                    <p className="text-sm text-zinc-500 py-6 text-center">
                        No event points recorded for this Season yet.
                    </p>
                ) : (
                    <ol className="divide-y divide-white/10 border border-white/10 rounded-xl bg-black">
                        {events.map((ev) => (
                            <li
                                key={ev.id}
                                className="px-4 py-3 flex items-start justify-between gap-3"
                            >
                                <div className="min-w-0 space-y-0.5">
                                    <div className="text-xs font-mono uppercase text-emerald-400/90">
                                        {STAGE_LABEL[ev.stage] ?? ev.stage}
                                    </div>
                                    <div className="text-sm font-medium text-white truncate">
                                        {ev.label}
                                    </div>
                                    {ev.meta && (
                                        <div className="text-xs text-zinc-500 truncate">
                                            {ev.meta}
                                        </div>
                                    )}
                                </div>
                                <span className="font-semibold text-emerald-400 tabular-nums shrink-0">
                                    +{ev.points.toLocaleString()} XP
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
            </DialogContent>
        </Dialog>
    );
}

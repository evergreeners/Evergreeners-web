import { useState } from 'react';
import { OmsIcon } from '@/components/oms/OmsIcon';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { omsApi, type OmsOpenDialogueDto } from '@/lib/omsApi';

interface OmsOpenDialoguesPanelProps {
    seasonId: number;
    dialogues: OmsOpenDialogueDto[];
    currentMemberId: number | null;
    isAdmin: boolean;
    onRefresh: () => void;
}

export function OmsOpenDialoguesPanel({
    seasonId,
    dialogues,
    currentMemberId,
    isAdmin,
    onRefresh,
}: OmsOpenDialoguesPanelProps) {
    const [pairing, setPairing] = useState(false);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [titles, setTitles] = useState<Record<number, string>>({});
    const [urls, setUrls] = useState<Record<number, string>>({});
    const [confirmDialogueId, setConfirmDialogueId] = useState<number | null>(null);

    const handlePair = async () => {
        setPairing(true);
        try {
            const res = await omsApi.pairOpenDialogues(seasonId);
            toast.success(`Paired ${res.groupsCreated} Open Dialogue group(s)`);
            onRefresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to pair Open Dialogues');
        } finally {
            setPairing(false);
        }
    };

    const handleSubmit = async (dialogueId: number) => {
        const title = (titles[dialogueId] ?? '').trim();
        const discussionUrl = (urls[dialogueId] ?? '').trim();
        if (!title || !discussionUrl) {
            toast.error('Please enter both a topic title and a discussion link.');
            return;
        }
        setBusyId(dialogueId);
        try {
            const res = await omsApi.completeOpenDialogue(dialogueId, { title, discussionUrl });
            toast.success(`Completed! +100 XP awarded to ${res.awardedCount} participant(s).`);
            onRefresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to submit Open Dialogue');
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-primary/25 bg-black p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-white font-semibold">
                        <OmsIcon name="forum" className="text-[18px] text-emerald-400" />
                        <span>Stage 3 — Open Dialogues (No Judge · +100 XP Each)</span>
                    </div>
                    <p className="text-sm text-zinc-400">
                        Paired conversations (one trio if roster is odd). Drop your discussion link
                        to finish—every participant earns a flat{' '}
                        <span className="text-white font-medium">+100 XP</span> immediately
                        (irreversible).
                    </p>
                </div>
                {isAdmin && dialogues.length === 0 && (
                    <Button disabled={pairing} onClick={handlePair} className="shrink-0">
                        {pairing ? 'Pairing...' : 'Auto-Pair Open Dialogues'}
                    </Button>
                )}
            </div>

            {dialogues.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-zinc-950/40 p-8 text-center text-sm text-zinc-500">
                    Open Dialogues have not been paired yet.
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {dialogues.map((d) => {
                        const isMine = Boolean(
                            currentMemberId && d.participants.some((p) => p.id === currentMemberId)
                        );
                        const done = d.status === 'completed' || d.status === 'verified';
                        return (
                            <div
                                key={d.id}
                                className="min-w-0 overflow-hidden rounded-xl border border-primary/20 bg-zinc-950/70 p-4 sm:p-5 space-y-4"
                            >
                                <div className="flex items-start justify-between gap-2.5">
                                    <div className="space-y-1 min-w-0 flex-1">
                                        <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                                            <OmsIcon name="group" className="text-[15px] text-emerald-400 shrink-0" />
                                            {d.participants.length === 3 ? 'Trio' : 'Pair'}
                                        </div>
                                        <h4 className="font-semibold text-white break-words leading-snug">
                                            {d.participants.map((p) => p.displayName).join(' & ')}
                                        </h4>
                                    </div>
                                    <Badge
                                        variant="outline"
                                        className={
                                            done
                                                ? 'border-emerald-500/40 text-emerald-300 shrink-0'
                                                : 'border-white/20 text-zinc-400 shrink-0'
                                        }
                                    >
                                        {done ? 'completed (+100 XP)' : 'paired'}
                                    </Badge>
                                </div>

                                {done ? (
                                    <div className="space-y-1.5 text-sm">
                                        {d.title && <p className="text-zinc-200">{d.title}</p>}
                                        {d.discussionUrl && (
                                            <a
                                                href={d.discussionUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:underline"
                                            >
                                                <OmsIcon name="open_in_new" className="text-[15px]" />
                                                Watch / Listen to Dialogue
                                            </a>
                                        )}
                                    </div>
                                ) : (
                                    (isMine || isAdmin) && (
                                        <div className="space-y-2.5 border-t border-white/10 pt-3">
                                            <Input
                                                placeholder="Discussion title"
                                                value={titles[d.id] ?? ''}
                                                onChange={(e) =>
                                                    setTitles((prev) => ({
                                                        ...prev,
                                                        [d.id]: e.target.value,
                                                    }))
                                                }
                                            />
                                            <Input
                                                placeholder="Discussion / recording link (https://...)"
                                                value={urls[d.id] ?? ''}
                                                onChange={(e) =>
                                                    setUrls((prev) => ({
                                                        ...prev,
                                                        [d.id]: e.target.value,
                                                    }))
                                                }
                                            />
                                            <Button
                                                size="sm"
                                                disabled={busyId === d.id}
                                                onClick={() => {
                                                    if (!(titles[d.id] ?? '').trim() || !(urls[d.id] ?? '').trim()) {
                                                        toast.error('Please enter both a topic title and a discussion link.');
                                                        return;
                                                    }
                                                    setConfirmDialogueId(d.id);
                                                }}
                                            >
                                                {busyId === d.id
                                                    ? 'Submitting...'
                                                    : 'Complete & Award +100 XP (Final)'}
                                            </Button>
                                        </div>
                                    )
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            <AlertDialog
                open={confirmDialogueId !== null}
                onOpenChange={(open) => {
                    if (!open) setConfirmDialogueId(null);
                }}
            >
                <AlertDialogContent className="bg-zinc-950 border-primary/25 text-zinc-100">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Complete Open Dialogue &amp; award +100 XP?</AlertDialogTitle>
                        <AlertDialogDescription className="text-zinc-400">
                            This posts +100 XP immediately to every participant in this dialogue.
                            The submission and points are final and cannot be reversed.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="border-white/15 bg-transparent text-zinc-200 hover:bg-white/10">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (confirmDialogueId !== null) {
                                    const id = confirmDialogueId;
                                    setConfirmDialogueId(null);
                                    void handleSubmit(id);
                                }
                            }}
                        >
                            Complete &amp; Award XP
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

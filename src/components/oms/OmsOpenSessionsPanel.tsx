import { useMemo, useState } from 'react';
import { OmsIcon } from '@/components/oms/OmsIcon';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
import { omsApi, type OmsMemberInfo, type OmsOpenSessionDto } from '@/lib/omsApi';

interface OmsOpenSessionsPanelProps {
    seasonId: number;
    sessions: OmsOpenSessionDto[];
    members?: OmsMemberInfo[];
    currentMemberId: number | null;
    isAdmin: boolean;
    isClosedTest?: boolean;
    onRefresh: () => void;
}

function formatRemaining(closesAt: string | null): string {
    if (!closesAt) return '';
    const diffMs = new Date(closesAt).getTime() - Date.now();
    if (diffMs <= 0) return 'Window ended';
    const totalHours = Math.floor(diffMs / 3_600_000);
    const mins = Math.floor((diffMs % 3_600_000) / 60_000);
    return `${totalHours}h ${mins}m left`;
}

export function OmsOpenSessionsPanel({
    seasonId,
    sessions,
    members = [],
    currentMemberId,
    isAdmin,
    isClosedTest = false,
    onRefresh,
}: OmsOpenSessionsPanelProps) {
    const mySession = useMemo(
        () => sessions.find((s) => s.memberId === currentMemberId) ?? null,
        [sessions, currentMemberId]
    );

    const [topic, setTopic] = useState(mySession?.topic ?? '');
    const [resourceUrl, setResourceUrl] = useState(mySession?.resourceUrl ?? '');
    const [testPresenterMemberId, setTestPresenterMemberId] = useState<string>(
        members[0] ? String(members[0].id) : ''
    );
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [draftPoints, setDraftPoints] = useState<Record<number, number>>({});
    const [draftNotes, setDraftNotes] = useState<Record<number, string>>({});
    const [confirmEndSessionId, setConfirmEndSessionId] = useState<number | null>(null);
    const [confirmVoteSession, setConfirmVoteSession] = useState<OmsOpenSessionDto | null>(null);

    const handleSaveMySession = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!topic.trim()) {
            toast.error('Please enter your Open Session topic.');
            return;
        }
        const resolvedPresenterId = testPresenterMemberId || (members[0] ? String(members[0].id) : '');
        const selectedTestMemberId =
            !currentMemberId && isClosedTest && isAdmin && resolvedPresenterId
                ? Number(resolvedPresenterId)
                : undefined;
        setSaving(true);
        try {
            await omsApi.upsertOpenSession(seasonId, {
                ...(selectedTestMemberId ? { memberId: selectedTestMemberId } : {}),
                topic: topic.trim(),
                resourceUrl: resourceUrl.trim() || null,
            });
            toast.success('Open Session saved');
            setTopic('');
            setResourceUrl('');
            onRefresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to save Open Session');
        } finally {
            setSaving(false);
        }
    };

    const handleEndSession = async (sessionId: number) => {
        setBusyId(sessionId);
        try {
            await omsApi.endOpenSession(sessionId);
            toast.success('Open Session ended — 48-hour anonymous voting is now open!');
            onRefresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to open voting');
        } finally {
            setBusyId(null);
        }
    };

    const handleVote = async (session: OmsOpenSessionDto) => {
        const pts = draftPoints[session.id] ?? 10;
        setBusyId(session.id);
        try {
            await omsApi.voteOpenSession(session.id, {
                points: pts,
                note: draftNotes[session.id]?.trim() || undefined,
            });
            toast.success(`Submitted ${pts} XP anonymously (locked)`);
            onRefresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to submit points');
        } finally {
            setBusyId(null);
        }
    };

    const handleFinalize = async (sessionId: number) => {
        setBusyId(sessionId);
        try {
            const res = await omsApi.finalizeOpenSession(sessionId);
            toast.success(`Finalized: +${res.totalPoints} XP posted to leaderboard`);
            onRefresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to finalize session');
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-primary/25 bg-black p-5 space-y-2">
                <div className="flex items-center gap-2 text-white font-semibold">
                    <OmsIcon name="school" className="text-[18px] text-emerald-400" />
                    <span>Stage 2 — Open Sessions (Anonymous 0–20 XP · 48h Voting)</span>
                </div>
                <p className="text-sm text-zinc-400">
                    Each member teaches the circle once. When the session ends, voting stays open for{' '}
                    <span className="text-white font-medium">48 hours</span>. Every other member may
                    anonymously award <span className="text-white font-medium">0 to 20 XP</span>.
                    Votes cannot be reversed once submitted, and the leaderboard updates when voting closes.
                </p>
            </div>

            {(currentMemberId && (!mySession || mySession.status === 'planned')) ||
            (isClosedTest && isAdmin && !currentMemberId && members.length > 0) ? (
                <form
                    onSubmit={handleSaveMySession}
                    className="rounded-xl border border-white/10 bg-zinc-950/60 p-5 space-y-4"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-semibold text-white">
                            {!currentMemberId && isClosedTest && isAdmin
                                ? 'Create Closed-Test Open Session'
                                : 'Your Open Session'}
                        </h3>
                        {!currentMemberId && isClosedTest && isAdmin && (
                            <Badge
                                variant="outline"
                                className="border-amber-500/40 bg-amber-500/10 text-amber-300 text-[11px]"
                            >
                                Admin Closed-Test Override
                            </Badge>
                        )}
                    </div>
                    {!currentMemberId && isClosedTest && isAdmin && (
                        <div className="space-y-1.5">
                            <Label htmlFor="os-presenter">Test Presenter</Label>
                            <select
                                id="os-presenter"
                                value={testPresenterMemberId || (members[0] ? String(members[0].id) : '')}
                                onChange={(e) => setTestPresenterMemberId(e.target.value)}
                                className="h-10 w-full rounded-lg border border-primary/25 bg-black px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                                {members.map((m) => (
                                    <option key={m.id} value={String(m.id)}>
                                        {m.displayName}
                                        {m.username ? ` (@${m.username})` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="os-topic">Topic</Label>
                            <Input
                                id="os-topic"
                                value={topic}
                                onChange={(e) => setTopic(e.target.value)}
                                placeholder="e.g. Designing resilient distributed systems"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="os-url">Slides / Recording Link (optional)</Label>
                            <Input
                                id="os-url"
                                value={resourceUrl}
                                onChange={(e) => setResourceUrl(e.target.value)}
                                placeholder="https://..."
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Button type="submit" disabled={saving}>
                            {saving ? 'Saving...' : mySession ? 'Update Session' : 'Plan Open Session'}
                        </Button>
                        {mySession && mySession.status === 'planned' && (
                            <Button
                                type="button"
                                variant="outline"
                                className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10"
                                disabled={busyId === mySession.id}
                                onClick={() => setConfirmEndSessionId(mySession.id)}
                            >
                                End Session &amp; Open 48h Voting
                            </Button>
                        )}
                    </div>
                </form>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
                {sessions.length === 0 ? (
                    <div className="md:col-span-2 rounded-xl border border-white/10 bg-zinc-950/40 p-8 text-center text-sm text-zinc-500">
                        No Open Sessions planned yet.
                    </div>
                ) : (
                    sessions.map((session) => {
                        const isMine = session.memberId === currentMemberId;
                        const maxPts = session.maxPointsPerVoter || 20;
                        const selectedPts = draftPoints[session.id] ?? 10;
                        const votingOpen =
                            session.status === 'voting' &&
                            (!session.votingClosesAt ||
                                new Date(session.votingClosesAt).getTime() > Date.now());
                        const canVote =
                            Boolean(currentMemberId) &&
                            !isMine &&
                            votingOpen &&
                            session.myVote === null;
                        const canAdminClosedTestVote =
                            isClosedTest && isAdmin && votingOpen && !canVote;

                        return (
                            <div
                                key={session.id}
                                className="min-w-0 overflow-hidden rounded-xl border border-primary/20 bg-zinc-950/70 p-4 sm:p-5 space-y-4"
                            >
                                <div className="flex items-start justify-between gap-2.5">
                                    <div className="space-y-1 min-w-0 flex-1">
                                        <h4 className="font-semibold text-white break-words leading-snug">
                                            {session.topic}
                                        </h4>
                                        <p className="text-xs text-zinc-400 truncate">
                                            Presenter: {session.presenter?.displayName ?? 'Member'}
                                        </p>
                                    </div>
                                    <Badge
                                        variant="outline"
                                        className={
                                            session.status === 'completed'
                                                ? 'border-emerald-500/40 text-emerald-300 shrink-0'
                                                : session.status === 'voting'
                                                ? 'border-amber-500/40 text-amber-300 shrink-0'
                                                : 'border-white/20 text-zinc-400 shrink-0'
                                        }
                                    >
                                        {session.status}
                                    </Badge>
                                </div>

                                {session.resourceUrl && (
                                    <a
                                        href={session.resourceUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:underline"
                                    >
                                        <OmsIcon name="open_in_new" className="text-[15px]" />
                                        Slides / Recording
                                    </a>
                                )}

                                {session.status === 'voting' && (
                                    <div className="flex items-center justify-between text-xs text-amber-300">
                                        <span className="inline-flex items-center gap-1.5">
                                            <OmsIcon name="schedule" className="text-[15px]" />
                                            {formatRemaining(session.votingClosesAt)}
                                        </span>
                                        <span className="text-zinc-400">
                                            {session.votesCount} anonymous vote
                                            {session.votesCount === 1 ? '' : 's'}
                                        </span>
                                    </div>
                                )}

                                {session.status === 'completed' && (
                                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 flex items-center justify-between text-sm">
                                        <span className="text-zinc-300">
                                            Final Total ({session.votesCount} anonymous vote
                                            {session.votesCount === 1 ? '' : 's'})
                                        </span>
                                        <span className="font-semibold text-emerald-400 tabular-nums">
                                            +{(session.totalPoints ?? 0).toLocaleString()} XP
                                        </span>
                                    </div>
                                )}

                                {session.myVote && (
                                    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-300 flex items-center gap-2">
                                        <OmsIcon name="lock" className="text-[15px] text-emerald-400 shrink-0" />
                                        <span>
                                            You gave <strong>{session.myVote.points} XP</strong>{' '}
                                            anonymously (locked &amp; irreversible).
                                        </span>
                                    </div>
                                )}

                                {(canVote || canAdminClosedTestVote) && (
                                    <div className="space-y-3 border-t border-white/10 pt-3">
                                        {canAdminClosedTestVote && (
                                            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                                                Admin Closed-Test Vote — casts an anonymous test vote on behalf of an unvoted seated tester.
                                            </div>
                                        )}
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-zinc-300 font-medium">
                                                {canAdminClosedTestVote
                                                    ? `Admin Closed-Test Vote (0–${maxPts} XP)`
                                                    : `Award anonymous points (0–${maxPts} XP)`}
                                            </span>
                                            <span className="text-emerald-400 font-semibold tabular-nums">
                                                {selectedPts} XP
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {[0, 5, 10, 15, maxPts].map((preset) => (
                                                <Button
                                                    key={preset}
                                                    type="button"
                                                    size="sm"
                                                    variant={
                                                        selectedPts === preset ? 'default' : 'outline'
                                                    }
                                                    onClick={() =>
                                                        setDraftPoints((prev) => ({
                                                            ...prev,
                                                            [session.id]: preset,
                                                        }))
                                                    }
                                                >
                                                    {preset}
                                                </Button>
                                            ))}
                                            <Input
                                                type="number"
                                                min={0}
                                                max={maxPts}
                                                value={selectedPts}
                                                onChange={(e) => {
                                                    const val = Math.max(
                                                        0,
                                                        Math.min(maxPts, Math.floor(Number(e.target.value) || 0))
                                                    );
                                                    setDraftPoints((prev) => ({
                                                        ...prev,
                                                        [session.id]: val,
                                                    }));
                                                }}
                                                className="w-20 h-9"
                                            />
                                        </div>
                                        <Textarea
                                            rows={2}
                                            placeholder="Optional anonymous feedback note..."
                                            value={draftNotes[session.id] ?? ''}
                                            onChange={(e) =>
                                                setDraftNotes((prev) => ({
                                                    ...prev,
                                                    [session.id]: e.target.value,
                                                }))
                                            }
                                        />
                                        <Button
                                            size="sm"
                                            disabled={busyId === session.id}
                                            onClick={() => setConfirmVoteSession(session)}
                                        >
                                            <OmsIcon name="send" className="text-[15px] mr-1.5" />
                                            {busyId === session.id
                                                ? 'Submitting...'
                                                : canAdminClosedTestVote
                                                ? `Cast Closed-Test Vote (${selectedPts} XP)`
                                                : `Give ${selectedPts} XP (Final & Anonymous)`}
                                        </Button>
                                    </div>
                                )}

                                {(isAdmin || isMine) && session.status === 'planned' && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="border-emerald-500/40 text-emerald-300"
                                        disabled={busyId === session.id}
                                        onClick={() => setConfirmEndSessionId(session.id)}
                                    >
                                        End Session &amp; Open 48h Voting
                                    </Button>
                                )}

                                {session.status === 'voting' && (isAdmin || !votingOpen) && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={busyId === session.id}
                                        onClick={() => handleFinalize(session.id)}
                                    >
                                        {isAdmin && votingOpen
                                            ? 'Close Voting & Post Points Now'
                                            : 'Finalize & Post Points'}
                                    </Button>
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            <AlertDialog
                open={confirmEndSessionId !== null}
                onOpenChange={(open) => {
                    if (!open) setConfirmEndSessionId(null);
                }}
            >
                <AlertDialogContent className="bg-zinc-950 border-primary/25 text-zinc-100">
                    <AlertDialogHeader>
                        <AlertDialogTitle>End Open Session &amp; open 48h voting?</AlertDialogTitle>
                        <AlertDialogDescription className="text-zinc-400">
                            Once voting opens, the topic is locked and circle members have 48 hours
                            to award 0–20 XP anonymously. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="border-white/15 bg-transparent text-zinc-200 hover:bg-white/10">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (confirmEndSessionId !== null) {
                                    const id = confirmEndSessionId;
                                    setConfirmEndSessionId(null);
                                    void handleEndSession(id);
                                }
                            }}
                        >
                            Open 48h Voting
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog
                open={confirmVoteSession !== null}
                onOpenChange={(open) => {
                    if (!open) setConfirmVoteSession(null);
                }}
            >
                <AlertDialogContent className="bg-zinc-950 border-primary/25 text-zinc-100">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirm anonymous Open Session points</AlertDialogTitle>
                        <AlertDialogDescription className="text-zinc-400">
                            {confirmVoteSession
                                ? `You are awarding ${draftPoints[confirmVoteSession.id] ?? 10} XP anonymously to "${confirmVoteSession.topic}". Votes are final and cannot be changed or reversed.`
                                : ''}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="border-white/15 bg-transparent text-zinc-200 hover:bg-white/10">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (confirmVoteSession) {
                                    const s = confirmVoteSession;
                                    setConfirmVoteSession(null);
                                    void handleVote(s);
                                }
                            }}
                        >
                            Submit Final Vote
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

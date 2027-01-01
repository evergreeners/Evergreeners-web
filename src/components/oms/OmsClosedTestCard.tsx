import { useState } from 'react';
import { OmsIcon } from '@/components/oms/OmsIcon';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type {
    OmsBattleInfo,
    OmsMemberInfo,
    OmsOpenDialogueDto,
    OmsOpenSessionDto,
    OmsSeasonInfo,
} from '@/lib/omsApi';
import type { OmsNicheChoice } from '@/lib/omsNiches';

interface OmsClosedTestCardProps {
    season: OmsSeasonInfo;
    members: OmsMemberInfo[];
    memberNichesByUserId: Record<string, OmsNicheChoice[]>;
    battles: OmsBattleInfo[];
    openSessions: OmsOpenSessionDto[];
    openDialogues: OmsOpenDialogueDto[];
    busy: boolean;
    onToggleClosedTest: (enabled: boolean) => Promise<void>;
    onAutofillNiches: () => Promise<void>;
    onResetTest: (opts: {
        keepRoster: boolean;
        keepNiches: boolean;
        exitClosedTest: boolean;
    }) => Promise<void>;
    onClearTest: () => Promise<void>;
}

export function OmsClosedTestCard({
    season,
    members,
    memberNichesByUserId,
    battles,
    openSessions,
    openDialogues,
    busy,
    onToggleClosedTest,
    onAutofillNiches,
    onResetTest,
    onClearTest,
}: OmsClosedTestCardProps) {
    const [resetDialogMode, setResetDialogMode] = useState<'reset' | 'go-live' | 'clear' | null>(null);
    const [keepRoster, setKeepRoster] = useState(true);

    const isDraftUnlocked = season.status === 'draft' && season.lockedAt === null;
    const isV2 = season.flowVersion === 2;
    const missingNicheCount = members.filter(
        (m) => (memberNichesByUserId[m.userId] ?? []).length === 0
    ).length;
    const scoredBattlesCount = battles.filter(
        (b) => b.status === 'completed' || b.status === 'forfeit'
    ).length;
    const hasTestActivity =
        battles.length > 0 || openSessions.length > 0 || openDialogues.length > 0;

    const checklist = [
        {
            label: 'Roster seated',
            done: members.length >= 2,
            detail: `${members.length} member${members.length === 1 ? '' : 's'}`,
        },
        {
            label: 'Niches ready',
            done: members.length > 0 && missingNicheCount === 0,
            detail:
                members.length === 0
                    ? 'Add members'
                    : missingNicheCount === 0
                    ? 'All set'
                    : `${missingNicheCount} missing`,
        },
        {
            label: 'Fixtures locked',
            done: Boolean(season.lockedAt) || battles.length > 0,
            detail: `${battles.length} battle${battles.length === 1 ? '' : 's'}`,
        },
        {
            label: 'Battles scored',
            done: battles.length > 0 && scoredBattlesCount > 0,
            detail: `${scoredBattlesCount}/${battles.length}`,
        },
        {
            label: 'Open Sessions',
            done: openSessions.some((s) => s.status === 'completed'),
            detail: `${openSessions.filter((s) => s.status === 'completed').length}/${openSessions.length}`,
        },
        {
            label: 'Open Dialogues',
            done: openDialogues.some((d) => d.status === 'completed' || d.status === 'verified'),
            detail: `${openDialogues.filter((d) => d.status === 'completed' || d.status === 'verified').length}/${openDialogues.length}`,
        },
        {
            label: 'Season completed',
            done: season.status === 'completed',
            detail: season.status,
        },
    ];

    if (!season.isClosedTest) {
        return (
            <section className="min-w-0 rounded-2xl border border-primary/25 bg-black p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-2">
                        <OmsIcon name="science" className="text-[18px] text-amber-400" />
                        <h2 className="text-base font-bold text-white">Closed Testing Mode</h2>
                    </div>
                    <p className="text-sm text-zinc-400">
                        Test {season.name} end-to-end before launch: hidden from public landing page &amp; non-tester members, outbound emails suppressed, admin scoring &amp; voting overrides enabled, and cleanly resettable to Draft.
                    </p>
                </div>
                {isDraftUnlocked ? (
                    <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => void onToggleClosedTest(true)}
                        className="shrink-0 border-amber-500/40 text-amber-300 hover:bg-amber-500/10 font-semibold"
                    >
                        <OmsIcon name="science" className="text-[17px] mr-1.5" />
                        Enable Closed Testing Mode
                    </Button>
                ) : (
                    <Badge
                        variant="outline"
                        className="shrink-0 border-zinc-700 text-zinc-400 text-xs"
                    >
                        Live / locked — cannot switch to test mode
                    </Badge>
                )}
            </section>
        );
    }

    const handleConfirmReset = async () => {
        const mode = resetDialogMode;
        setResetDialogMode(null);
        if (!mode) return;
        if (mode === 'clear') {
            await onClearTest();
            return;
        }
        await onResetTest({
            keepRoster,
            keepNiches: false,
            exitClosedTest: mode === 'go-live',
        });
    };

    return (
        <section className="min-w-0 rounded-2xl border border-amber-500/40 bg-amber-500/[0.04] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <OmsIcon name="science" className="text-[18px] text-amber-400" />
                        <h2 className="text-base font-bold text-white">
                            Closed Testing Mode Active — {season.name}
                        </h2>
                        <Badge
                            variant="outline"
                            className="border-amber-500/50 bg-amber-500/15 text-amber-300 text-xs"
                        >
                            Sandbox
                        </Badge>
                    </div>
                    <p className="text-sm text-zinc-300">
                        Hidden from the public leaderboard and non-tester members · Outbound emails suppressed · Admin can score battles and cast test Open Session votes on behalf of seated testers.
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
                {checklist.map((item) => (
                    <div
                        key={item.label}
                        className={`rounded-xl border px-3 py-2.5 text-xs space-y-1 ${
                            item.done
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                                : 'border-white/10 bg-black/60 text-zinc-400'
                        }`}
                    >
                        <div className="flex items-center gap-1.5 font-medium">
                            {item.done ? (
                                <OmsIcon name="check_circle" className="text-[15px] text-emerald-400 shrink-0" />
                            ) : (
                                <OmsIcon name="radio_button_unchecked" className="text-[15px] text-zinc-600 shrink-0" />
                            )}
                            <span className="truncate">{item.label}</span>
                        </div>
                        <div className="text-[11px] opacity-80 pl-5">{item.detail}</div>
                    </div>
                ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {isDraftUnlocked && isV2 && (
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || members.length === 0 || missingNicheCount === 0}
                        onClick={() => void onAutofillNiches()}
                        className="border-amber-500/40 text-amber-200 hover:bg-amber-500/10 font-semibold"
                    >
                        <OmsIcon name="tune" className="text-[15px] mr-1.5" />
                        Auto-Fill Missing Niches
                        {missingNicheCount > 0 ? ` (${missingNicheCount})` : ''}
                    </Button>
                )}

                {isDraftUnlocked && !hasTestActivity && (
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void onToggleClosedTest(false)}
                        className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 font-semibold"
                    >
                        <OmsIcon name="rocket_launch" className="text-[15px] mr-1.5" />
                        Switch to Live Mode
                    </Button>
                )}

                <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                        setKeepRoster(true);
                        setResetDialogMode('reset');
                    }}
                    className="border-red-500/40 text-red-300 hover:bg-red-500/10 font-semibold"
                >
                    <OmsIcon name="restart_alt" className="text-[15px] mr-1.5" />
                    Reset Closed Test
                </Button>

                <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                        setKeepRoster(true);
                        setResetDialogMode('go-live');
                    }}
                    className="bg-emerald-500 text-black hover:bg-emerald-400 font-semibold"
                >
                    <OmsIcon name="rocket_launch" className="text-[15px] mr-1.5" />
                    Wipe Test Data &amp; Launch Live
                </Button>

                <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setResetDialogMode('clear')}
                    className="border-red-500/60 bg-red-500/10 text-red-200 hover:bg-red-500/20 font-semibold"
                >
                    <OmsIcon name="delete" className="text-[15px] mr-1.5" />
                    Clear Closed Testing Environment
                </Button>
            </div>

            <AlertDialog
                open={resetDialogMode !== null}
                onOpenChange={(open) => {
                    if (!open) setResetDialogMode(null);
                }}
            >
                <AlertDialogContent className="bg-zinc-950 border-primary/25 text-zinc-100">
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {resetDialogMode === 'clear'
                                ? `Clear closed testing environment (${season.name})?`
                                : resetDialogMode === 'go-live'
                                ? `Wipe test data & launch ${season.name} live?`
                                : `Reset closed test for ${season.name}?`}
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-zinc-400">
                            {resetDialogMode === 'clear'
                                ? 'This permanently deletes this closed-test season, all its test battles, scores, Open Sessions, Open Dialogues, episodes, niches, roster entries, season XP, and test invites linked to it. Real Evergreeners accounts, OMS admins, live seasons, and swag items are NOT touched.'
                                : resetDialogMode === 'go-live'
                                ? 'This deletes all test battles, scores, Open Sessions, Open Dialogues, episodes, niches, and season XP for this closed-test season, resets it to clean Draft, and exits Closed Testing Mode so it becomes live.'
                                : 'This deletes all test battles, scores, Open Sessions, Open Dialogues, episodes, niches, and season XP for this closed-test season and returns it to clean Draft while staying in Closed Testing Mode.'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {resetDialogMode !== 'clear' && (
                        <label className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-black/50 px-3 py-2.5 text-sm text-zinc-200 cursor-pointer select-none">
                            <Checkbox
                                checked={keepRoster}
                                onCheckedChange={(checked) => setKeepRoster(checked === true)}
                            />
                            <span>Keep seated roster ({members.length} members)</span>
                        </label>
                    )}
                    <AlertDialogFooter>
                        <AlertDialogCancel className="border-white/15 bg-transparent text-zinc-200 hover:bg-white/10">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => void handleConfirmReset()}
                            className={
                                resetDialogMode === 'go-live'
                                    ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                                    : 'bg-red-500 text-white hover:bg-red-400'
                            }
                        >
                            {resetDialogMode === 'clear'
                                ? 'Delete Test Environment'
                                : resetDialogMode === 'go-live'
                                ? 'Wipe & Launch Live'
                                : 'Reset Closed Test'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    );
}

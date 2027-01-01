import { Calendar, CheckCircle2, ExternalLink, Lock, Sparkles, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface SampleSideQuest {
    id: string;
    title: string;
    category: string;
    xpReward: number;
    deadlineLabel: string;
    description: string;
    verificationRule: string;
}

const SAMPLE_SIDE_QUESTS: ReadonlyArray<SampleSideQuest> = [
    {
        id: 'build-in-public-200',
        title: 'Build in Public: 200+ Likes',
        category: 'Social Milestone',
        xpReward: 75,
        deadlineLabel: 'Stage 1 Deadline',
        description:
            'Share what you are building on social media (X, LinkedIn, or similar) and reach at least 200 likes before the deadline.',
        verificationRule: 'Submit the public post link — a Judge verifies the 200+ likes and awards XP.',
    },
    {
        id: 'public-artifact-ship',
        title: 'Ship a Public Demo or Deep-Dive',
        category: 'Artifact & Build',
        xpReward: 100,
        deadlineLabel: '14-Day Window',
        description:
            'Publish a working mini-tool, open-source repo, or structured case study in your Focus area.',
        verificationRule: 'Submit the live demo or repo URL — a Judge reviews quality and completion.',
    },
    {
        id: 'peer-spotlight-review',
        title: 'Circle Peer Spotlight',
        category: 'Community',
        xpReward: 50,
        deadlineLabel: 'Rolling Window',
        description:
            'Write thoughtful, actionable feedback on fellow OMS members’ public builds or Open Session takeaways.',
        verificationRule: 'Submit links to 3 reviews — a Judge confirms substantive contributions.',
    },
];

export function OmsSideQuestsPanel() {
    return (
        <div className="space-y-6 min-w-0">
            {/* Hero / Locked Banner */}
            <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-black to-zinc-950 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-serif text-xl sm:text-2xl font-bold text-white">
                                Side Quests
                            </h2>
                            <Badge
                                variant="outline"
                                className="border-amber-500/40 bg-amber-500/10 text-amber-300 text-[11px] gap-1"
                            >
                                <Lock className="h-3 w-3" />
                                Locked · Coming Soon
                            </Badge>
                        </div>
                        <p className="text-sm text-zinc-300 max-w-2xl leading-relaxed">
                            Level up on your own without needing an opponent. Complete solo challenges before the deadline, submit your proof link, and earn Judge-verified OMS XP.
                        </p>
                    </div>
                </div>

                {/* 3-Step Flow */}
                <div className="grid gap-3 sm:grid-cols-3 pt-2 border-t border-white/10">
                    <div className="rounded-xl border border-white/10 bg-black/70 p-3.5 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5" />
                            1. Pick a Quest
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                            Choose a solo milestone with a clear target and deadline.
                        </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/70 p-3.5 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                            <ExternalLink className="h-3.5 w-3.5" />
                            2. Submit Proof Link
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                            Post your build, hit the goal (e.g. 200+ likes), and paste the link.
                        </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/70 p-3.5 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            3. Judge Awards XP
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                            A Judge verifies your proof and credits XP straight to your rank.
                        </p>
                    </div>
                </div>
            </div>

            {/* Sample Side Quest Cards (Locked Preview) */}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {SAMPLE_SIDE_QUESTS.map((quest) => (
                    <div
                        key={quest.id}
                        className="rounded-2xl border border-primary/20 bg-black p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
                    >
                        <div className="space-y-3 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Badge
                                    variant="outline"
                                    className="border-white/15 bg-white/[0.04] text-zinc-300 text-[10px]"
                                >
                                    {quest.category}
                                </Badge>
                                <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary tabular-nums">
                                    <Trophy className="h-3 w-3" />+{quest.xpReward} XP
                                </span>
                            </div>

                            <div className="space-y-1.5">
                                <h3 className="text-base font-bold text-white leading-snug">
                                    {quest.title}
                                </h3>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                    {quest.description}
                                </p>
                            </div>

                            <div className="rounded-lg border border-white/10 bg-zinc-950/80 p-2.5 text-[11px] text-zinc-300 leading-relaxed">
                                <span className="text-zinc-500 font-medium">Verification: </span>
                                {quest.verificationRule}
                            </div>
                        </div>

                        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                                <Calendar className="h-3 w-3 text-amber-400" />
                                {quest.deadlineLabel}
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled
                                className="h-8 border-white/15 bg-white/[0.03] text-zinc-400 text-xs cursor-not-allowed"
                            >
                                <Lock className="h-3 w-3 mr-1.5" />
                                Submissions Locked
                            </Button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

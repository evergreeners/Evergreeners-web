import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
    ArrowLeft,
    ArrowRight,
    BookOpen,
    CheckCircle2,
    Compass,
    Layers,
    MessageSquare,
    ShieldCheck,
    Sparkles,
    Swords,
    Trophy,
    Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const FLASHCARD_STORAGE_PREFIX = 'oms_v2_flashcard_seen_v1:';

function readSeenFlag(userId: string): boolean {
    try {
        return window.localStorage.getItem(`${FLASHCARD_STORAGE_PREFIX}${userId}`) === '1';
    } catch {
        return false;
    }
}

function writeSeenFlag(userId: string): void {
    try {
        window.localStorage.setItem(`${FLASHCARD_STORAGE_PREFIX}${userId}`, '1');
    } catch {
        // Ignore storage errors in private browsing modes
    }
}

export interface OmsV2GuideButtonProps {
    onClick: () => void;
    className?: string;
}

export function OmsV2GuideButton({ onClick, className }: OmsV2GuideButtonProps) {
    return (
        <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClick}
            className={cn(
                'h-9 rounded-full border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 hover:text-white font-semibold gap-1.5',
                className
            )}
        >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            New Season Guide
        </Button>
    );
}

interface OmsV2AnnouncementModalProps {
    userId?: string | null;
    eligible: boolean;
    seasonName?: string | null;
    isAdmin?: boolean;
    onPickNiches?: () => void;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
}

const TOTAL_CARDS = 5;

const CARD_ACCENTS = [
    'from-emerald-500/20 via-teal-500/10 to-transparent',
    'from-sky-500/20 via-emerald-500/10 to-transparent',
    'from-amber-500/20 via-orange-500/10 to-transparent',
    'from-violet-500/20 via-fuchsia-500/10 to-transparent',
    'from-emerald-400/25 via-cyan-500/10 to-transparent',
];

export function OmsV2AnnouncementModal({
    userId,
    eligible,
    seasonName,
    isAdmin = false,
    onPickNiches,
    open: controlledOpen,
    onOpenChange,
}: OmsV2AnnouncementModalProps) {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const [cardIndex, setCardIndex] = useState(0);
    const [direction, setDirection] = useState(1);

    const isControlled = controlledOpen !== undefined;
    const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

    const setOpen = useCallback(
        (next: boolean) => {
            if (!next && userId) {
                writeSeenFlag(userId);
            }
            if (isControlled) {
                onOpenChange?.(next);
            } else {
                setUncontrolledOpen(next);
            }
        },
        [isControlled, onOpenChange, userId]
    );

    // Auto-open once per eligible invited member, Season 1 member, or admin
    useEffect(() => {
        if (!eligible || !userId) return;
        if (readSeenFlag(userId)) return;
        setCardIndex(0);
        if (isControlled) {
            onOpenChange?.(true);
        } else {
            setUncontrolledOpen(true);
        }
    }, [eligible, userId, isControlled, onOpenChange]);

    const goNext = useCallback(() => {
        setDirection(1);
        setCardIndex((prev) => Math.min(TOTAL_CARDS - 1, prev + 1));
    }, []);

    const goPrev = useCallback(() => {
        setDirection(-1);
        setCardIndex((prev) => Math.max(0, prev - 1));
    }, []);

    const jumpTo = (target: number) => {
        setDirection(target >= cardIndex ? 1 : -1);
        setCardIndex(target);
    };

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'ArrowRight') goNext();
            if (e.key === 'ArrowLeft') goPrev();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, goNext, goPrev]);

    const handleFinish = () => {
        setOpen(false);
        if (onPickNiches) {
            onPickNiches();
        }
    };

    const labelSeason = seasonName?.trim() || 'Season 1';

    return (
        <Dialog open={isOpen} onOpenChange={setOpen}>
            <DialogContent className="max-w-2xl border border-emerald-500/30 bg-zinc-950 p-0 text-zinc-100 overflow-hidden shadow-2xl shadow-emerald-950/40 sm:rounded-3xl">
                <DialogTitle className="sr-only">
                    Open Minds Society {labelSeason} — New Model Flash Cards
                </DialogTitle>
                <DialogDescription className="sr-only">
                    Interactive five-card overview of the new OMS niche-matched three-stage Season model.
                </DialogDescription>

                {/* Ambient gradient header wash */}
                <div
                    className={cn(
                        'pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b transition-colors duration-500',
                        CARD_ACCENTS[cardIndex]
                    )}
                />

                <div className="relative flex flex-col">
                    {/* Top deck chrome */}
                    <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2.5">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                                <Sparkles className="h-3.5 w-3.5" />
                            </span>
                            <div>
                                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-400">
                                    OMS {labelSeason} Update
                                </div>
                                <div className="text-xs text-zinc-400">
                                    {isAdmin ? 'Admin & Member Briefing' : 'Invited Member Flash Cards'}
                                </div>
                            </div>
                        </div>

                        <div className="font-mono text-xs font-semibold tracking-wider text-zinc-400 pr-7">
                            {String(cardIndex + 1).padStart(2, '0')} / {String(TOTAL_CARDS).padStart(2, '0')}
                        </div>
                    </div>

                    {/* Interactive Flash Card Stage */}
                    <div className="relative min-h-[340px] sm:min-h-[320px] px-6 py-6 sm:px-8 sm:py-7 overflow-hidden">
                        <AnimatePresence mode="wait" custom={direction}>
                            <motion.div
                                key={cardIndex}
                                custom={direction}
                                initial={{ opacity: 0, x: direction * 36, scale: 0.98 }}
                                animate={{ opacity: 1, x: 0, scale: 1 }}
                                exit={{ opacity: 0, x: direction * -36, scale: 0.98 }}
                                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                                className="space-y-5"
                            >
                                {cardIndex === 0 && (
                                    <div className="space-y-5">
                                        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                                            <Layers className="h-3.5 w-3.5" />
                                            4-Month Dynamic Season
                                        </div>
                                        <div className="space-y-2.5">
                                            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-white leading-[1.12]">
                                                Welcome to the new Open Minds Society.
                                            </h2>
                                            <p className="text-sm sm:text-[15px] text-zinc-300 leading-relaxed max-w-xl">
                                                We upgraded OMS so nobody is challenged outside their lane and the system automatically adapts to <strong className="text-white">any number of invited members</strong> — moving through three crisp stages over four months.
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                                            {[
                                                {
                                                    stage: 'Stage 1 · Months 1–2',
                                                    title: 'Battles',
                                                    detail: '8 niche-matched clashes',
                                                    accent: 'border-amber-500/30 bg-amber-500/5 text-amber-300',
                                                },
                                                {
                                                    stage: 'Stage 2 · Month 3',
                                                    title: 'Open Session',
                                                    detail: 'Teach the entire circle',
                                                    accent: 'border-sky-500/30 bg-sky-500/5 text-sky-300',
                                                },
                                                {
                                                    stage: 'Stage 3 · Month 4',
                                                    title: 'Open Dialogue',
                                                    detail: 'Auto-paired conversations',
                                                    accent: 'border-violet-500/30 bg-violet-500/5 text-violet-300',
                                                },
                                            ].map((item) => (
                                                <div
                                                    key={item.title}
                                                    className={cn(
                                                        'rounded-2xl border p-4 space-y-1.5 backdrop-blur-sm',
                                                        item.accent
                                                    )}
                                                >
                                                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                                                        {item.stage}
                                                    </div>
                                                    <div className="text-base font-bold text-white">
                                                        {item.title}
                                                    </div>
                                                    <div className="text-xs text-zinc-300">
                                                        {item.detail}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 1 && (
                                    <div className="space-y-5">
                                        <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
                                            <Compass className="h-3.5 w-3.5" />
                                            Focus &amp; Sub-Niche Priority
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="font-serif text-3xl font-semibold tracking-tight text-white leading-tight">
                                                You choose where you compete.
                                            </h2>
                                            <p className="text-sm text-zinc-300 leading-relaxed">
                                                Before the Season locks, pick up to <strong className="text-white">3 ranked Focus → Sub-Niche</strong> choices. The matcher pairs you strictly inside mutual areas of expertise:
                                            </p>
                                        </div>
                                        <div className="space-y-2.5">
                                            {[
                                                {
                                                    rank: '#1',
                                                    label: 'Primary Sub-Niche Match',
                                                    desc: 'Exact shared Sub-Niche (e.g. Backend & Systems ↔ Backend & Systems) gets highest priority.',
                                                    ring: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
                                                },
                                                {
                                                    rank: '#2',
                                                    label: 'Shared Focus Fallback',
                                                    desc: 'If needed, matches inside the same broad Focus (e.g. Backend ↔ Security under Tech).',
                                                    ring: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
                                                },
                                                {
                                                    rank: '#3',
                                                    label: 'Admin Safety Check',
                                                    desc: 'Lone-wolf niches are flagged in Admin Draw Preview before lock — never forced blindly.',
                                                    ring: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
                                                },
                                            ].map((tier) => (
                                                <div
                                                    key={tier.rank}
                                                    className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5"
                                                >
                                                    <span
                                                        className={cn(
                                                            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-xs font-bold',
                                                            tier.ring
                                                        )}
                                                    >
                                                        {tier.rank}
                                                    </span>
                                                    <div className="space-y-0.5">
                                                        <div className="text-sm font-bold text-white">
                                                            {tier.label}
                                                        </div>
                                                        <div className="text-xs text-zinc-400 leading-relaxed">
                                                            {tier.desc}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 2 && (
                                    <div className="space-y-5">
                                        <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
                                            <Swords className="h-3.5 w-3.5" />
                                            Stage 1 · Months 1–2
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="font-serif text-3xl font-semibold tracking-tight text-white leading-tight">
                                                8 Battles: 4 Challenger, 4 Host.
                                            </h2>
                                            <p className="text-sm text-zinc-300 leading-relaxed">
                                                Depending on your niche pool, you may face different peers or play return matches with swapped roles — keeping every battle sharp and balanced.
                                            </p>
                                        </div>
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-4 space-y-2">
                                                <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                                                    4× As Challenger
                                                </div>
                                                <p className="text-sm font-semibold text-white">
                                                    You pick the topic.
                                                </p>
                                                <p className="text-xs text-zinc-400 leading-relaxed">
                                                    Propose a sharp question inside your shared mutual niche and challenge the Host.
                                                </p>
                                            </div>
                                            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4 space-y-2">
                                                <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                                                    4× As Host
                                                </div>
                                                <p className="text-sm font-semibold text-white">
                                                    You defend the ground.
                                                </p>
                                                <p className="text-xs text-zinc-400 leading-relaxed">
                                                    Meet your Challenger head-on — scored by <strong className="text-white">1 single non-participating Judge</strong>.
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-zinc-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                                            <span>
                                                <strong className="text-white">No rigid deadline:</strong> Challenger &amp; Host pick their own battle day within the Season timeframe (with optional smart suggestions).
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 3 && (
                                    <div className="space-y-5">
                                        <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-semibold text-violet-300">
                                            <Users className="h-3.5 w-3.5" />
                                            Stages 2 &amp; 3 · Months 3–4
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="font-serif text-3xl font-semibold tracking-tight text-white leading-tight">
                                                Teach the circle. Close in dialogue.
                                            </h2>
                                            <p className="text-sm text-zinc-300 leading-relaxed">
                                                After two months of battles, everyone shifts from competition into shared teaching and open conversation.
                                            </p>
                                        </div>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-br from-sky-500/10 to-transparent p-5 space-y-3">
                                                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                                                    <BookOpen className="h-4 w-4" />
                                                </div>
                                                <div className="space-y-1">
                                                    <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                                                        Stage 2 · Month 3
                                                    </div>
                                                    <h3 className="text-lg font-bold text-white">
                                                        Open Session
                                                    </h3>
                                                    <p className="text-xs text-zinc-300 leading-relaxed">
                                                        Every member teaches the entire circle something in their discipline (or chosen topic). Attach optional slides or a recording link.
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-500/10 to-transparent p-5 space-y-3">
                                                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
                                                    <MessageSquare className="h-4 w-4" />
                                                </div>
                                                <div className="space-y-1">
                                                    <div className="text-[11px] font-bold uppercase tracking-wider text-violet-300">
                                                        Stage 3 · Month 4
                                                    </div>
                                                    <h3 className="text-lg font-bold text-white">
                                                        Open Dialogue
                                                    </h3>
                                                    <p className="text-xs text-zinc-300 leading-relaxed">
                                                        The system auto-pairs everyone (creating one trio if the roster is odd). Debate or podcast freely and upload the discussion link.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 4 && (
                                    <div className="space-y-5">
                                        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                                            <Trophy className="h-3.5 w-3.5" />
                                            Priority XP &amp; Live Leaderboard
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="font-serif text-3xl font-semibold tracking-tight text-white leading-tight">
                                                Points by priority, verified by admins.
                                            </h2>
                                            <p className="text-sm text-zinc-300 leading-relaxed">
                                                Every point goes through an <strong className="text-white">Admin check</strong> before entering the append-only XP ledger. Track everyone&apos;s standings live across all three stages.
                                            </p>
                                        </div>
                                        <div className="grid gap-2.5 sm:grid-cols-3">
                                            {[
                                                {
                                                    tier: 'P1 · Battles',
                                                    xp: '+30 / +60 XP',
                                                    note: 'Finish / win · +25 Judge',
                                                    tone: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
                                                },
                                                {
                                                    tier: 'P2 · Open Session',
                                                    xp: '+120 XP',
                                                    note: 'Verified teaching session',
                                                    tone: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
                                                },
                                                {
                                                    tier: 'P3 · Open Dialogue',
                                                    xp: '+80 XP',
                                                    note: 'Verified discussion link',
                                                    tone: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
                                                },
                                            ].map((item) => (
                                                <div
                                                    key={item.tier}
                                                    className={cn('rounded-2xl border p-3.5 space-y-1', item.tone)}
                                                >
                                                    <div className="text-[11px] font-bold uppercase tracking-wider">
                                                        {item.tier}
                                                    </div>
                                                    <div className="text-lg font-extrabold text-white">
                                                        {item.xp}
                                                    </div>
                                                    <div className="text-[11px] text-zinc-300">
                                                        {item.note}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-xs text-emerald-100">
                                            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                                            <span>
                                                OMS XP carries over across seasons and redeems directly for physical swag on <strong className="text-white">/oms/rewards</strong>.
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>

                    {/* Footer controls & progress dots */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-white/10 bg-black/50">
                        <div className="flex items-center gap-1.5" role="tablist" aria-label="Flash card slides">
                            {Array.from({ length: TOTAL_CARDS }, (_, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    role="tab"
                                    aria-selected={idx === cardIndex}
                                    aria-label={`View card ${idx + 1} of ${TOTAL_CARDS}`}
                                    onClick={() => jumpTo(idx)}
                                    className={cn(
                                        'h-2 rounded-full transition-all duration-300',
                                        idx === cardIndex
                                            ? 'w-7 bg-emerald-400'
                                            : 'w-2 bg-white/20 hover:bg-white/40'
                                    )}
                                />
                            ))}
                        </div>

                        <div className="flex items-center gap-2">
                            {cardIndex > 0 ? (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={goPrev}
                                    className="h-9 text-zinc-300 hover:text-white"
                                >
                                    <ArrowLeft className="h-4 w-4 mr-1" />
                                    Back
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setOpen(false)}
                                    className="h-9 text-zinc-400 hover:text-white"
                                >
                                    Skip
                                </Button>
                            )}

                            {cardIndex < TOTAL_CARDS - 1 ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={goNext}
                                    className="h-9 bg-emerald-500 text-black hover:bg-emerald-400 font-semibold px-4"
                                >
                                    Next Card
                                    <ArrowRight className="h-4 w-4 ml-1" />
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleFinish}
                                    className="h-9 bg-emerald-500 text-black hover:bg-emerald-400 font-semibold px-4"
                                >
                                    {onPickNiches ? 'Pick My Niches' : `Enter ${labelSeason}`}
                                    <ArrowRight className="h-4 w-4 ml-1" />
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}

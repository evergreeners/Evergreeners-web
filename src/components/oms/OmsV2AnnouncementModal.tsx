import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { OmsIcon } from '@/components/oms/OmsIcon';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const FLASHCARD_STORAGE_PREFIX = 'oms_v2_flashcard_seen_v2:';

function buildSeenKey(userId: string, seasonId?: number | null): string {
    return `${FLASHCARD_STORAGE_PREFIX}${userId}:season:${seasonId ?? 'general'}`;
}

function readSeenFlag(userId: string, seasonId?: number | null): boolean {
    try {
        return window.localStorage.getItem(buildSeenKey(userId, seasonId)) === '1';
    } catch {
        return false;
    }
}

function writeSeenFlag(userId: string, seasonId?: number | null): void {
    try {
        window.localStorage.setItem(buildSeenKey(userId, seasonId), '1');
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
                'h-9 rounded-full border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:text-white font-semibold gap-1.5',
                className
            )}
        >
            <OmsIcon name="info" className="text-[16px]" />
            Season Guide
        </Button>
    );
}

interface OmsV2AnnouncementModalProps {
    userId?: string | null;
    eligible: boolean;
    seasonId?: number | null;
    seasonName?: string | null;
    isAdmin?: boolean;
    onPickNiches?: () => void;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
}

const TOTAL_CARDS = 5;

export function OmsV2AnnouncementModal({
    userId,
    eligible,
    seasonId,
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
                writeSeenFlag(userId, seasonId);
            }
            if (isControlled) {
                onOpenChange?.(next);
            } else {
                setUncontrolledOpen(next);
            }
        },
        [isControlled, onOpenChange, seasonId, userId]
    );

    useEffect(() => {
        if (!eligible || !userId) return;
        if (readSeenFlag(userId, seasonId)) return;
        setCardIndex(0);
        if (isControlled) {
            onOpenChange?.(true);
        } else {
            setUncontrolledOpen(true);
        }
    }, [eligible, userId, seasonId, isControlled, onOpenChange]);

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

    useEffect(() => {
        if (!isOpen || !onPickNiches) return;
        void import('@/pages/OmsNiches').catch(() => {});
    }, [isOpen, onPickNiches]);

    const handleFinish = () => {
        setOpen(false);
        if (onPickNiches) {
            // Defer navigation until after Radix Dialog releases body scroll/pointer lock
            window.setTimeout(() => {
                onPickNiches();
            }, 0);
        }
    };

    const labelSeason = seasonName?.trim() || 'Season 1';

    return (
        <Dialog open={isOpen} onOpenChange={setOpen}>
            <DialogContent className="w-[calc(100vw-1.25rem)] max-w-2xl max-h-[90dvh] flex flex-col glass-nav border border-primary/20 bg-black/95 p-0 text-foreground font-sans overflow-hidden shadow-2xl shadow-black/70 rounded-2xl sm:rounded-3xl">
                <DialogTitle className="sr-only">
                    Open Minds Society {labelSeason} — New Model Flash Cards
                </DialogTitle>
                <DialogDescription className="sr-only">
                    Interactive five-card overview of the Open Minds Society three-stage Season model.
                </DialogDescription>

                {/* Soft ambient radial emerald wash (matches OmsLanding) */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.16),transparent_68%)]" />

                <div className="relative flex flex-col flex-1 min-h-0">
                    {/* Top deck chrome */}
                    <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3.5 sm:px-8 sm:pt-5 sm:pb-4 border-b border-white/10">
                        <div className="flex items-baseline gap-2.5 min-w-0">
                            <span
                                style={{ fontFamily: "'Caveat', cursive" }}
                                className="text-xl sm:text-2xl font-bold text-white whitespace-nowrap"
                            >
                                Open Minds <span className="text-primary">Society</span>
                            </span>
                            <span className="text-xs text-zinc-400 truncate">
                                {labelSeason} · {isAdmin ? 'Admin & Member Guide' : 'Member Guide'}
                            </span>
                        </div>

                        <div
                            className="flex items-center gap-1.5 pr-7"
                            role="tablist"
                            aria-label="Guide chapters"
                        >
                            {Array.from({ length: TOTAL_CARDS }, (_, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    role="tab"
                                    aria-selected={idx === cardIndex}
                                    aria-label={`View card ${idx + 1} of ${TOTAL_CARDS}`}
                                    onClick={() => jumpTo(idx)}
                                    className={cn(
                                        'h-1.5 rounded-full transition-all duration-300',
                                        idx === cardIndex
                                            ? 'w-6 bg-primary'
                                            : idx < cardIndex
                                            ? 'w-3 bg-emerald-500/50 hover:bg-emerald-500'
                                            : 'w-2 bg-white/15 hover:bg-white/35'
                                    )}
                                />
                            ))}
                        </div>
                    </div>

                    {/* Flash Card Stage */}
                    <div className="relative flex-1 min-h-0 overflow-y-auto px-5 py-5 sm:px-8 sm:py-7">
                        <AnimatePresence mode="wait" custom={direction}>
                            <motion.div
                                key={cardIndex}
                                custom={direction}
                                initial={{ opacity: 0, x: direction * 28 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: direction * -28 }}
                                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                className="space-y-5"
                            >
                                {cardIndex === 0 && (
                                    <div className="space-y-6">
                                        <div className="space-y-3">
                                            <p className="text-xs font-medium text-primary">
                                                4-month dynamic season
                                            </p>
                                            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-white leading-[1.12]">
                                                Welcome to the new Open Minds Society.
                                            </h2>
                                            <p className="text-sm sm:text-[15px] text-zinc-400 leading-relaxed max-w-xl">
                                                Nobody is challenged outside their lane, and the season adapts automatically to{' '}
                                                <strong className="text-white font-medium">any roster size</strong> across three focused stages.
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-white/10 pt-4 gap-4 sm:gap-0 sm:divide-x sm:divide-white/10">
                                            {[
                                                {
                                                    stage: 'Months 1–2',
                                                    title: 'Battles',
                                                    detail: '8 niche-matched clashes',
                                                },
                                                {
                                                    stage: 'Month 3',
                                                    title: 'Open Session',
                                                    detail: 'Teach the entire circle',
                                                },
                                                {
                                                    stage: 'Month 4',
                                                    title: 'Open Dialogue',
                                                    detail: 'Auto-paired conversations',
                                                },
                                            ].map((item, idx) => (
                                                <div
                                                    key={item.title}
                                                    className={cn(
                                                        'space-y-1',
                                                        idx > 0 && 'sm:pl-5',
                                                        idx < 2 && 'sm:pr-5'
                                                    )}
                                                >
                                                    <div className="text-xs font-medium text-primary">
                                                        {item.stage}
                                                    </div>
                                                    <div className="text-base font-semibold text-white">
                                                        {item.title}
                                                    </div>
                                                    <div className="text-xs text-zinc-400">
                                                        {item.detail}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 1 && (
                                    <div className="space-y-5">
                                        <div className="space-y-2.5">
                                            <p className="text-xs font-medium text-primary">
                                                Focus &amp; sub-niche priority
                                            </p>
                                            <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight">
                                                You choose where you compete.
                                            </h2>
                                            <p className="text-sm text-zinc-400 leading-relaxed">
                                                Before the season locks, rank your{' '}
                                                <strong className="text-white font-medium">Focus &amp; Sub-Niche</strong> choices. The matcher pairs you strictly inside mutual areas of interest:
                                            </p>
                                        </div>
                                        <ol className="divide-y divide-white/10 border-t border-white/10">
                                            {[
                                                {
                                                    num: '1',
                                                    label: 'Primary Sub-Niche Match',
                                                    desc: 'Exact shared Sub-Niche (e.g. Backend & Systems ↔ Backend & Systems) gets highest priority.',
                                                },
                                                {
                                                    num: '2',
                                                    label: 'Shared Focus Fallback',
                                                    desc: 'If needed, matches inside the same broad Focus (e.g. Backend ↔ Security under Tech).',
                                                },
                                                {
                                                    num: '3',
                                                    label: 'Admin Safety Check',
                                                    desc: 'Lone-wolf niches are flagged in Admin Draw Preview before lock — never forced blindly.',
                                                },
                                            ].map((tier) => (
                                                <li
                                                    key={tier.num}
                                                    className="flex items-baseline gap-4 py-3.5"
                                                >
                                                    <span className="text-xs font-semibold text-primary tabular-nums shrink-0">
                                                        {tier.num}.
                                                    </span>
                                                    <div className="space-y-0.5">
                                                        <div className="text-sm font-semibold text-white">
                                                            {tier.label}
                                                        </div>
                                                        <div className="text-xs text-zinc-400 leading-relaxed">
                                                            {tier.desc}
                                                        </div>
                                                    </div>
                                                </li>
                                            ))}
                                        </ol>
                                    </div>
                                )}

                                {cardIndex === 2 && (
                                    <div className="space-y-5">
                                        <div className="space-y-2.5">
                                            <p className="text-xs font-medium text-primary">
                                                Stage 1 · Months 1–2
                                            </p>
                                            <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight">
                                                8 Battles: 4 Challenger, 4 Host.
                                            </h2>
                                            <p className="text-sm text-zinc-400 leading-relaxed">
                                                Scored by <strong className="text-white font-medium">1 anonymous Judge</strong> notified privately by email when the battle is set and when you paste your live session link.
                                            </p>
                                        </div>
                                        <div className="grid gap-5 sm:grid-cols-2 border-t border-white/10 pt-4">
                                            <div className="border-l-2 border-primary pl-4 space-y-1.5">
                                                <div className="text-xs font-semibold text-primary">
                                                    4× As Challenger
                                                </div>
                                                <p className="text-sm font-semibold text-white">
                                                    You pick the topic.
                                                </p>
                                                <p className="text-xs text-zinc-400 leading-relaxed">
                                                    Propose a sharp question inside your shared mutual niche and challenge the Host.
                                                </p>
                                            </div>
                                            <div className="border-l-2 border-white/20 pl-4 space-y-1.5">
                                                <div className="text-xs font-semibold text-zinc-300">
                                                    4× As Host
                                                </div>
                                                <p className="text-sm font-semibold text-white">
                                                    You defend the ground.
                                                </p>
                                                <p className="text-xs text-zinc-400 leading-relaxed">
                                                    Winner-takes-all <strong className="text-white font-medium">+100 XP</strong> — irreversible once scored. Drop your live link in the dashboard and OMS group.
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2.5 border-t border-white/10 pt-3.5 text-xs text-zinc-300">
                                            <OmsIcon name="check_circle" className="text-[17px] text-primary shrink-0" />
                                            <span>
                                                <strong className="text-white font-medium">Flexible schedule:</strong> Challenger &amp; Host choose their battle day within the season window.
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 3 && (
                                    <div className="space-y-5">
                                        <div className="space-y-2.5">
                                            <p className="text-xs font-medium text-primary">
                                                Stages 2 &amp; 3 · Months 3–4
                                            </p>
                                            <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight">
                                                Teach the circle. Close in dialogue.
                                            </h2>
                                            <p className="text-sm text-zinc-400 leading-relaxed">
                                                After two months of battles, the circle shifts into shared teaching and open conversation.
                                            </p>
                                        </div>
                                        <div className="grid gap-5 sm:grid-cols-2 border-t border-white/10 pt-4">
                                            <div className="space-y-2">
                                                <div className="flex items-center gap-2 text-primary">
                                                    <OmsIcon name="school" className="text-[18px]" />
                                                    <span className="text-xs font-semibold">
                                                        Stage 2 · Month 3
                                                    </span>
                                                </div>
                                                <h3 className="text-lg font-semibold text-white">
                                                    Open Session
                                                </h3>
                                                <p className="text-xs text-zinc-400 leading-relaxed">
                                                    Teach the circle once. Voting stays open for <strong className="text-white font-medium">48 hours</strong> — each peer anonymously awards <strong className="text-white font-medium">0–20 XP</strong> (irreversible).
                                                </p>
                                            </div>
                                            <div className="space-y-2 sm:border-l sm:border-white/10 sm:pl-5">
                                                <div className="flex items-center gap-2 text-primary">
                                                    <OmsIcon name="forum" className="text-[18px]" />
                                                    <span className="text-xs font-semibold">
                                                        Stage 3 · Month 4
                                                    </span>
                                                </div>
                                                <h3 className="text-lg font-semibold text-white">
                                                    Open Dialogue
                                                </h3>
                                                <p className="text-xs text-zinc-400 leading-relaxed">
                                                    Auto-paired (one trio if roster is odd) with <strong className="text-white font-medium">no judge</strong>. Upload your discussion link for a flat <strong className="text-white font-medium">+100 XP</strong> each.
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 4 && (
                                    <div className="space-y-5">
                                        <div className="space-y-2.5">
                                            <p className="text-xs font-medium text-primary">
                                                Standings &amp; position prizes
                                            </p>
                                            <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight">
                                                Live rankings. Position-based swag.
                                            </h2>
                                            <p className="text-sm text-zinc-400 leading-relaxed">
                                                Every event updates the leaderboard with a full breakdown. Tied members receive the <strong className="text-white font-medium">same prize</strong>.
                                            </p>
                                        </div>
                                        <div className="divide-y divide-white/10 border-t border-white/10">
                                            {[
                                                {
                                                    tier: 'Stage 1 · Battles',
                                                    xp: '+100 XP',
                                                    note: 'Winner-takes-all, final',
                                                },
                                                {
                                                    tier: 'Stage 2 · Open Session',
                                                    xp: '0–20 / peer',
                                                    note: '48h anonymous voting',
                                                },
                                                {
                                                    tier: 'Stage 3 · Open Dialogue',
                                                    xp: '+100 XP',
                                                    note: 'Flat each, no judge',
                                                },
                                            ].map((item) => (
                                                <div
                                                    key={item.tier}
                                                    className="flex items-center justify-between gap-4 py-3"
                                                >
                                                    <div>
                                                        <div className="text-sm font-semibold text-white">
                                                            {item.tier}
                                                        </div>
                                                        <div className="text-xs text-zinc-400">
                                                            {item.note}
                                                        </div>
                                                    </div>
                                                    <div className="text-sm font-bold text-primary tabular-nums shrink-0">
                                                        {item.xp}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="flex items-start gap-2.5 border-t border-white/10 pt-3.5 text-xs text-zinc-300 leading-relaxed">
                                            <OmsIcon name="verified_user" className="text-[17px] text-primary shrink-0 mt-0.5" />
                                            <span>
                                                Judges receive <strong className="text-white font-medium">+30 XP × battles judged</strong> in one batch at season end so identity stays secret. Final prizes are finalized by admins.
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>

                    {/* Footer controls */}
                    <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 sm:px-8 sm:py-4 border-t border-white/10 bg-black/50">
                        <div>
                            {cardIndex > 0 ? (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={goPrev}
                                    className="h-9 text-zinc-400 hover:text-white px-2"
                                >
                                    <OmsIcon name="arrow_back" className="text-[17px] mr-1" />
                                    Back
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setOpen(false)}
                                    className="h-9 text-zinc-400 hover:text-white px-2"
                                >
                                    Skip
                                </Button>
                            )}
                        </div>

                        <div>
                            {cardIndex < TOTAL_CARDS - 1 ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={goNext}
                                    className="h-9 font-semibold px-4"
                                >
                                    Next Card
                                    <OmsIcon name="arrow_forward" className="text-[17px] ml-1" />
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleFinish}
                                    className="h-9 font-semibold px-4"
                                >
                                    {onPickNiches ? 'Pick My Niches' : `Enter ${labelSeason}`}
                                    <OmsIcon name="arrow_forward" className="text-[17px] ml-1" />
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}

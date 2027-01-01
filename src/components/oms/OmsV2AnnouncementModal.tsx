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
                    <div className="shrink-0 flex items-center justify-between px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-3.5 border-b border-white/10">
                        <div className="flex items-center gap-3">
                            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                                <OmsIcon name="info" className="text-[18px]" />
                            </span>
                            <div>
                                <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-primary">
                                    OMS {labelSeason} Update
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    {isAdmin ? 'Admin & Member Briefing' : 'Invited Member Guide'}
                                </div>
                            </div>
                        </div>

                        <div className="font-mono text-xs font-semibold tracking-wider text-muted-foreground pr-7">
                            {String(cardIndex + 1).padStart(2, '0')} / {String(TOTAL_CARDS).padStart(2, '0')}
                        </div>
                    </div>

                    {/* Flash Card Stage */}
                    <div className="relative flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-8 sm:py-7">
                        <AnimatePresence mode="wait" custom={direction}>
                            <motion.div
                                key={cardIndex}
                                custom={direction}
                                initial={{ opacity: 0, x: direction * 36, scale: 0.98 }}
                                animate={{ opacity: 1, x: 0, scale: 1 }}
                                exit={{ opacity: 0, x: direction * -36, scale: 0.98 }}
                                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                                className="space-y-4 sm:space-y-5"
                            >
                                {cardIndex === 0 && (
                                    <div className="space-y-4 sm:space-y-5">
                                        <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                            4-Month Dynamic Season
                                        </div>
                                        <div className="space-y-2.5">
                                            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-[1.12]">
                                                Welcome to the new Open Minds Society.
                                            </h2>
                                            <p className="text-sm sm:text-[15px] text-muted-foreground leading-relaxed max-w-xl">
                                                Nobody is challenged outside their lane, and the system automatically adapts to{' '}
                                                <strong className="text-white">any roster size (N)</strong> across three focused stages over four months.
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
                                            {[
                                                {
                                                    num: '01',
                                                    stage: 'Months 1–2',
                                                    title: 'Battles',
                                                    detail: '8 niche-matched clashes',
                                                },
                                                {
                                                    num: '02',
                                                    stage: 'Month 3',
                                                    title: 'Open Session',
                                                    detail: 'Teach the entire circle',
                                                },
                                                {
                                                    num: '03',
                                                    stage: 'Month 4',
                                                    title: 'Open Dialogue',
                                                    detail: 'Auto-paired conversations',
                                                },
                                            ].map((item) => (
                                                <div
                                                    key={item.title}
                                                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-1.5 transition-colors hover:border-primary/25 hover:bg-primary/[0.04]"
                                                >
                                                    <div className="flex items-center justify-between text-[11px] font-mono text-primary">
                                                        <span>{item.stage}</span>
                                                        <span>{item.num}</span>
                                                    </div>
                                                    <div className="text-base font-bold text-white">
                                                        {item.title}
                                                    </div>
                                                    <div className="text-xs text-muted-foreground">
                                                        {item.detail}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 1 && (
                                    <div className="space-y-5">
                                        <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                            Focus &amp; Sub-Niche Priority
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                                                You choose where you compete.
                                            </h2>
                                            <p className="text-sm text-muted-foreground leading-relaxed">
                                                Before the Season locks, tick your{' '}
                                                <strong className="text-white">Focus &amp; Sub-Niche</strong> choices in priority order. The matcher pairs you strictly inside mutual areas of interest:
                                            </p>
                                        </div>
                                        <ol className="space-y-2.5">
                                            {[
                                                {
                                                    num: '01',
                                                    label: 'Primary Sub-Niche Match',
                                                    desc: 'Exact shared Sub-Niche (e.g. Backend & Systems ↔ Backend & Systems) gets highest priority.',
                                                },
                                                {
                                                    num: '02',
                                                    label: 'Shared Focus Fallback',
                                                    desc: 'If needed, matches inside the same broad Focus (e.g. Backend ↔ Security under Tech).',
                                                },
                                                {
                                                    num: '03',
                                                    label: 'Admin Safety Check',
                                                    desc: 'Lone-wolf niches are flagged in Admin Draw Preview before lock — never forced blindly.',
                                                },
                                            ].map((tier) => (
                                                <li
                                                    key={tier.num}
                                                    className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 transition-colors hover:border-primary/25 hover:bg-primary/[0.04]"
                                                >
                                                    <span className="font-mono text-xs text-primary pt-1 shrink-0">
                                                        {tier.num}
                                                    </span>
                                                    <div className="space-y-0.5">
                                                        <div className="text-sm font-bold text-white">
                                                            {tier.label}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground leading-relaxed">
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
                                        <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                            Stage 1 · Months 1–2
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                                                8 Battles: 4 Challenger, 4 Host.
                                            </h2>
                                            <p className="text-sm text-muted-foreground leading-relaxed">
                                                Scored by <strong className="text-white">1 anonymous Judge</strong> notified privately by email when the battle is set and when you paste your live session link.
                                            </p>
                                        </div>
                                        <div className="grid gap-3.5 sm:grid-cols-2">
                                            <div className="rounded-2xl border border-primary/20 bg-primary/[0.05] p-4 space-y-2">
                                                <div className="text-xs font-mono uppercase tracking-wider text-primary">
                                                    4× As Challenger
                                                </div>
                                                <p className="text-sm font-semibold text-white">
                                                    You pick the topic.
                                                </p>
                                                <p className="text-xs text-muted-foreground leading-relaxed">
                                                    Propose a sharp question inside your shared mutual niche and challenge the Host.
                                                </p>
                                            </div>
                                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                                                <div className="text-xs font-mono uppercase tracking-wider text-primary">
                                                    4× As Host
                                                </div>
                                                <p className="text-sm font-semibold text-white">
                                                    You defend the ground.
                                                </p>
                                                <p className="text-xs text-muted-foreground leading-relaxed">
                                                    Winner-takes-all <strong className="text-white">+100 XP</strong> — irreversible once scored. Drop your live link in the dashboard and OMS group.
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-zinc-300">
                                            <OmsIcon name="check_circle" className="text-[17px] text-primary shrink-0" />
                                            <span>
                                                <strong className="text-white">Flexible schedule:</strong> Challenger &amp; Host choose their battle day within the Season window.
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 3 && (
                                    <div className="space-y-5">
                                        <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                            Stages 2 &amp; 3 · Months 3–4
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                                                Teach the circle. Close in dialogue.
                                            </h2>
                                            <p className="text-sm text-muted-foreground leading-relaxed">
                                                After two months of battles, the circle shifts into shared teaching and open conversation.
                                            </p>
                                        </div>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3 transition-colors hover:border-primary/25 hover:bg-primary/[0.04]">
                                                <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                                                    <OmsIcon name="school" className="text-[17px]" />
                                                </div>
                                                <div className="space-y-1">
                                                    <div className="text-[11px] font-mono uppercase tracking-wider text-primary">
                                                        Stage 2 · Month 3
                                                    </div>
                                                    <h3 className="text-lg font-bold text-white">
                                                        Open Session
                                                    </h3>
                                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                                        Teach the circle once. Voting stays open for <strong className="text-white">48 hours</strong> — each peer anonymously awards <strong className="text-white">0–20 XP</strong> (irreversible).
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3 transition-colors hover:border-primary/25 hover:bg-primary/[0.04]">
                                                <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                                                    <OmsIcon name="forum" className="text-[17px]" />
                                                </div>
                                                <div className="space-y-1">
                                                    <div className="text-[11px] font-mono uppercase tracking-wider text-primary">
                                                        Stage 3 · Month 4
                                                    </div>
                                                    <h3 className="text-lg font-bold text-white">
                                                        Open Dialogue
                                                    </h3>
                                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                                        Auto-paired (one trio if roster is odd) with <strong className="text-white">no judge</strong>. Upload your discussion link for a flat <strong className="text-white">+100 XP</strong> each.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {cardIndex === 4 && (
                                    <div className="space-y-5">
                                        <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                            Standings &amp; Position Prizes
                                        </div>
                                        <div className="space-y-2">
                                            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                                                Live rankings. Position-based swag.
                                            </h2>
                                            <p className="text-sm text-muted-foreground leading-relaxed">
                                                Every event updates the leaderboard with a full per-event breakdown. Tied members receive the <strong className="text-white">same prize</strong>.
                                            </p>
                                        </div>
                                        <div className="grid gap-3 sm:grid-cols-3">
                                            {[
                                                {
                                                    tier: 'Stage 1 · Battles',
                                                    xp: '+100 XP',
                                                    note: 'Winner-takes-all · Final',
                                                },
                                                {
                                                    tier: 'Stage 2 · Session',
                                                    xp: '0–20 / peer',
                                                    note: '48h anonymous voting',
                                                },
                                                {
                                                    tier: 'Stage 3 · Dialogue',
                                                    xp: '+100 XP',
                                                    note: 'Flat each · No judge',
                                                },
                                            ].map((item) => (
                                                <div
                                                    key={item.tier}
                                                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-1 transition-colors hover:border-primary/25 hover:bg-primary/[0.04]"
                                                >
                                                    <div className="text-[11px] font-mono uppercase tracking-wider text-primary">
                                                        {item.tier}
                                                    </div>
                                                    <div className="text-lg font-bold text-white">
                                                        {item.xp}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        {item.note}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-2.5 rounded-2xl border border-primary/20 bg-primary/[0.05] px-4 py-3 text-xs text-zinc-200">
                                            <OmsIcon name="verified_user" className="text-[17px] text-primary shrink-0" />
                                            <span>
                                                Judges receive <strong className="text-white">+30 XP × battles judged</strong> in one batch at Season end so identity stays secret. Final prizes are <strong className="text-white">yet to be finalized</strong> by admins.
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>

                    {/* Footer controls & progress dots */}
                    <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 border-t border-white/10 bg-black/60">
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
                                            ? 'w-7 bg-primary'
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
                                    className="h-9 text-muted-foreground hover:text-white"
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
                                    className="h-9 text-muted-foreground hover:text-white"
                                >
                                    Skip
                                </Button>
                            )}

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

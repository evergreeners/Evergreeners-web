import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, PenLine, RotateCcw, X } from 'lucide-react';

interface OmsLetterModalProps {
    recipientName?: string;
    inviterName?: string;
}

/**
 * Shared 2-second 3D envelope unwrap animation:
 * ribbon unties -> flap opens -> ivory card slides out.
 */
function EnvelopeUnwrapAnimation({
    subtitle = 'Personal Invitation',
}: {
    subtitle?: string;
}) {
    return (
        <div
            className="relative w-full max-w-[340px] sm:max-w-[360px] aspect-[3/2] mx-auto"
            style={{ perspective: 1200 }}
        >
            <div className="relative h-full w-full rounded-lg bg-[#f3eee0] border border-[#d6ccb4] shadow-2xl overflow-hidden">
                <motion.div
                    initial={{ y: 24, opacity: 0.6 }}
                    animate={{ y: -76, opacity: 1 }}
                    transition={{ delay: 1.05, duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-4 top-4 h-44 rounded bg-[#fcfaf2] border border-[#dfd7c4] p-4 shadow-md flex flex-col items-center justify-center text-center"
                >
                    <span
                        style={{ fontFamily: "'Caveat', cursive" }}
                        className="text-2xl font-bold text-zinc-900"
                    >
                        Open Minds <span className="text-emerald-600">Society</span>
                    </span>
                    <span className="mt-1 text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                        {subtitle}
                    </span>
                </motion.div>

                <svg
                    viewBox="0 0 360 240"
                    className="pointer-events-none absolute inset-0 h-full w-full z-10"
                >
                    <polygon
                        points="0,240 180,105 360,240"
                        fill="#ede6d3"
                        stroke="#d6ccb4"
                        strokeWidth="1.2"
                    />
                    <polygon points="0,0 165,120 0,240" fill="#e7dfc9" opacity="0.7" />
                    <polygon points="360,0 195,120 360,240" fill="#e7dfc9" opacity="0.7" />
                </svg>

                <motion.div
                    initial={{ rotateX: 0 }}
                    animate={{ rotateX: -175 }}
                    transition={{ delay: 0.65, duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                    style={{ transformOrigin: '50% 0%', transformStyle: 'preserve-3d' }}
                    className="pointer-events-none absolute inset-x-0 top-0 h-[56%] z-20"
                >
                    <svg viewBox="0 0 360 134" className="h-full w-full drop-shadow">
                        <polygon
                            points="0,0 360,0 180,130"
                            fill="#f7f3e8"
                            stroke="#d6ccb4"
                            strokeWidth="1.2"
                        />
                    </svg>
                </motion.div>

                <motion.div
                    initial={{ opacity: 1, scale: 1, y: 0 }}
                    animate={{ opacity: 0, scale: 1.08, y: 18 }}
                    transition={{ delay: 0.15, duration: 0.65, ease: 'easeInOut' }}
                    className="pointer-events-none absolute inset-0 z-30"
                >
                    <div className="absolute inset-y-0 left-[32%] w-3.5 bg-emerald-800 shadow" />
                    <div className="absolute inset-x-0 top-[46%] h-3.5 bg-emerald-800 shadow" />
                    <div className="absolute left-[29%] top-[41%] h-7 w-7 rounded-full bg-emerald-600 border-2 border-emerald-950 shadow-md" />
                </motion.div>
            </div>
        </div>
    );
}

/**
 * Shared ivory stationery card with handwritten Caveat word-by-word focus reveal.
 */
function HandwrittenLetterCard({
    paragraphs,
    subtitle = 'Evergreeners Circle',
    footer,
}: {
    paragraphs: string[];
    subtitle?: string;
    footer?: ReactNode;
}) {
    const allWords = useMemo(() => {
        const out: { word: string; pIdx: number; wIdx: number; globalIdx: number }[] = [];
        let g = 0;
        paragraphs.forEach((p, pIdx) => {
            p.split(/\s+/).filter(Boolean).forEach((word, wIdx) => {
                out.push({ word, pIdx, wIdx, globalIdx: g++ });
            });
        });
        return out;
    }, [paragraphs]);

    return (
        <div className="w-full rounded-xl bg-[#faf6eb] border border-[#dfd7c4] p-5 sm:p-8 text-zinc-900 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
            <div className="border border-[#d8cfb9] p-4 sm:p-7 space-y-5">
                <div className="text-center border-b border-[#e5decb] pb-4">
                    <div
                        style={{ fontFamily: "'Caveat', cursive" }}
                        className="text-3xl sm:text-4xl font-bold text-zinc-900"
                    >
                        Open Minds <span className="text-emerald-600">Society</span>
                    </div>
                    <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                        {subtitle}
                    </div>
                </div>

                <div
                    style={{ fontFamily: "'Caveat', cursive" }}
                    className="space-y-4 text-xl sm:text-2xl leading-snug text-zinc-800"
                >
                    {paragraphs.map((paragraph, pIdx) => {
                        const wordsInPara = allWords.filter((w) => w.pIdx === pIdx);
                        return (
                            <p
                                key={pIdx}
                                className={
                                    pIdx === paragraphs.length - 1 && !footer
                                        ? 'pt-2 whitespace-pre-line text-emerald-800 font-bold'
                                        : ''
                                }
                            >
                                {wordsInPara.map((item, idx) => (
                                    <motion.span
                                        key={item.globalIdx}
                                        initial={{ opacity: 0, filter: 'blur(6px)', y: 3 }}
                                        animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                                        transition={{
                                            delay: item.globalIdx * 0.055,
                                            duration: 0.32,
                                            ease: 'easeOut',
                                        }}
                                        className="inline-block"
                                    >
                                        {item.word}
                                        {idx < wordsInPara.length - 1 ? '\u00A0' : ''}
                                    </motion.span>
                                ))}
                            </p>
                        );
                    })}
                </div>

                {footer && (
                    <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(2.2, allWords.length * 0.045), duration: 0.45 }}
                        className="pt-2 border-t border-[#e5decb]"
                    >
                        {footer}
                    </motion.div>
                )}
            </div>
        </div>
    );
}

/**
 * Accept & Claim invitation flow:
 * Sealed envelope -> tap to unwrap (~2s) -> handwritten letter with interactive signature to accept.
 */
export function OmsInviteEnvelopeAccept({
    userName = 'Member',
    userHandle,
    userEmail,
    accepting,
    error,
    onAccept,
}: {
    userName?: string;
    userHandle?: string | null;
    userEmail?: string;
    accepting: boolean;
    error?: string | null;
    onAccept: () => void;
}) {
    const [stage, setStage] = useState<'sealed' | 'unwrapping' | 'signing'>('sealed');
    const [signature, setSignature] = useState('');
    const firstName = userName.split(' ')[0] || 'Member';

    const paragraphs = useMemo(
        () => [
            `Dear ${firstName},`,
            `You have been chosen to join Open Minds Society — our private circle inside Evergreeners for builders who think deeply, debate with grace, and sharpen one another every season.`,
            `Sign your name below to link your Evergreeners account and claim your official member pass.`,
        ],
        [firstName],
    );

    useEffect(() => {
        if (stage !== 'unwrapping') return;
        const timer = setTimeout(() => setStage('signing'), 2000);
        return () => clearTimeout(timer);
    }, [stage]);

    return (
        <div className="min-h-[calc(100svh-140px)] flex flex-col items-center justify-center py-8 px-2">
            <AnimatePresence mode="wait">
                {stage === 'sealed' ? (
                    <motion.div
                        key="accept-sealed"
                        initial={{ opacity: 0, y: 14, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.45 }}
                        className="w-full max-w-md flex flex-col items-center text-center gap-6"
                    >
                        <div className="space-y-1">
                            <p className="text-xs font-bold uppercase tracking-widest text-primary">
                                Personal Invitation
                            </p>
                            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-white">
                                For {userName}
                            </h1>
                            <p className="text-xs text-zinc-400">
                                {userHandle ? `@${userHandle} · ` : ''}
                                {userEmail}
                            </p>
                        </div>

                        <motion.button
                            type="button"
                            onClick={() => setStage('unwrapping')}
                            whileHover={{ y: -4, scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className="relative w-full max-w-[320px] aspect-[3/2] rounded-xl bg-[#f3eee0] border border-[#d6ccb4] shadow-[0_24px_60px_rgba(0,0,0,0.8)] overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary"
                            aria-label="Tap to unseal your Open Minds Society invitation"
                        >
                            <svg viewBox="0 0 360 240" className="absolute inset-0 h-full w-full">
                                <polygon
                                    points="0,240 180,105 360,240"
                                    fill="#ede6d3"
                                    stroke="#d6ccb4"
                                    strokeWidth="1.2"
                                />
                                <polygon
                                    points="0,0 360,0 180,130"
                                    fill="#f7f3e8"
                                    stroke="#d6ccb4"
                                    strokeWidth="1.2"
                                />
                            </svg>
                            <div className="absolute inset-y-0 left-[32%] w-3.5 bg-emerald-800 shadow" />
                            <div className="absolute inset-x-0 top-[46%] h-3.5 bg-emerald-800 shadow" />
                            <div className="absolute left-[29%] top-[41%] h-7 w-7 rounded-full bg-emerald-600 border-2 border-emerald-950 shadow-md" />
                            <span
                                style={{ fontFamily: "'Caveat', cursive" }}
                                className="absolute bottom-3 right-4 text-lg font-bold text-zinc-700"
                            >
                                Open Minds <span className="text-emerald-700">Society</span>
                            </span>
                        </motion.button>

                        <button
                            type="button"
                            onClick={() => setStage('unwrapping')}
                            className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/15 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary/25 transition-colors"
                        >
                            Tap envelope to unseal
                        </button>
                    </motion.div>
                ) : stage === 'unwrapping' ? (
                    <motion.div
                        key="accept-unwrapping"
                        initial={{ opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, y: 20, scale: 0.96 }}
                        transition={{ duration: 0.4 }}
                        className="w-full max-w-md"
                    >
                        <EnvelopeUnwrapAnimation subtitle="Official Invitation" />
                    </motion.div>
                ) : (
                    <motion.div
                        key="accept-signing"
                        initial={{ opacity: 0, y: 24, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                        className="w-full max-w-lg"
                    >
                        <HandwrittenLetterCard
                            paragraphs={paragraphs}
                            subtitle="Official Circle Pledge"
                            footer={
                                <div className="space-y-4 pt-2">
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <label
                                                htmlFor="oms-invite-signature"
                                                className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500"
                                            >
                                                <PenLine className="h-3.5 w-3.5 text-emerald-700" />
                                                Your Signature
                                            </label>
                                            {!signature.trim() && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSignature(userName)}
                                                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
                                                >
                                                    Tap to sign as {firstName}
                                                </button>
                                            )}
                                        </div>
                                        <input
                                            id="oms-invite-signature"
                                            type="text"
                                            value={signature}
                                            onChange={(e) => setSignature(e.target.value)}
                                            placeholder={`Sign your name (${userName})...`}
                                            style={{ fontFamily: "'Caveat', cursive" }}
                                            className="w-full border-b-2 border-zinc-300 bg-transparent px-1 py-1.5 text-2xl sm:text-3xl font-bold text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none transition-colors"
                                        />
                                    </div>

                                    {error && (
                                        <p className="text-xs text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                                            {error}
                                        </p>
                                    )}

                                    <button
                                        type="button"
                                        disabled={!signature.trim() || accepting}
                                        onClick={onAccept}
                                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#090b0a] border border-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-950 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                                    >
                                        <Check className="h-4 w-4 text-emerald-400" />
                                        {accepting
                                            ? 'Linking Account & Issuing Pass...'
                                            : 'Sign & Claim Member Pass →'}
                                    </button>
                                </div>
                            }
                        />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

/**
 * Compact wrapped-envelope icon on the ID page that opens an animated modal:
 * 1) Smoothly scales in
 * 2) Unwraps the emerald ribbon, opens the flap, and slides out the letter (~2s)
 * 3) Reveals the handwritten Caveat welcome note word-by-word into focus
 */
export function OmsWrappedLetterTrigger({
    recipientName = 'Member',
    inviterName = 'Evergreeners Circle',
}: OmsLetterModalProps) {
    const [open, setOpen] = useState(false);
    const [phase, setPhase] = useState<'sealed' | 'unwrapping' | 'reading'>('sealed');
    const [replayKey, setReplayKey] = useState(0);

    const firstName = recipientName.split(' ')[0] || 'Member';

    const letterParagraphs = useMemo(
        () => [
            `Dear ${firstName},`,
            `Welcome to Open Minds Society — your seat in the circle is officially sealed. Every season brings new fixtures, thoughtful debates, and worthy rivals.`,
            `Carry your pass with pride, judge fairly, and keep friendship above every scoreboard.`,
            `With respect,\n${inviterName}`,
        ],
        [firstName, inviterName],
    );

    useEffect(() => {
        if (!open) {
            setPhase('sealed');
            return;
        }
        setPhase('unwrapping');
        const timer = setTimeout(() => {
            setPhase('reading');
        }, 2000);
        return () => clearTimeout(timer);
    }, [open, replayKey]);

    return (
        <>
            <motion.button
                type="button"
                onClick={() => setOpen(true)}
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex items-center gap-4 rounded-2xl border border-white/15 bg-[#090b0a] px-4 py-3 text-left transition-colors hover:border-primary/60 hover:bg-[#0d120f] w-full sm:w-auto"
            >
                <div className="relative h-12 w-16 shrink-0 rounded-md bg-[#f5f0e2] shadow-md overflow-hidden border border-[#d6ccb4]">
                    <svg viewBox="0 0 64 48" className="absolute inset-0 h-full w-full">
                        <path d="M0 0 L32 25 L64 0" fill="#ede6d3" stroke="#c9bfa5" strokeWidth="1.2" />
                        <path d="M0 48 L26 24 M64 48 L38 24" stroke="#d6ccb4" strokeWidth="1" fill="none" />
                    </svg>
                    <div className="absolute inset-y-0 left-[22px] w-1.5 bg-emerald-700 shadow-sm" />
                    <div className="absolute inset-x-0 top-[21px] h-1.5 bg-emerald-700 shadow-sm" />
                    <div className="absolute left-[18px] top-[17px] h-3.5 w-3.5 rounded-full bg-emerald-500 border border-emerald-900 shadow" />
                </div>

                <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wider text-primary">
                        Sealed Letter
                    </div>
                    <div className="text-sm font-semibold text-white group-hover:text-emerald-200 transition-colors">
                        Tap to unwrap welcome note
                    </div>
                </div>
            </motion.button>

            <AnimatePresence>
                {open && (
                    <motion.div
                        key="oms-letter-backdrop"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.45 }}
                        onClick={() => setOpen(false)}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
                    >
                        <motion.div
                            key="oms-letter-modal"
                            initial={{ opacity: 0, scale: 0.92, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 12 }}
                            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                            onClick={(e) => e.stopPropagation()}
                            className="relative w-full max-w-lg"
                        >
                            <div className="mb-3 flex items-center justify-between text-xs text-zinc-400">
                                <span
                                    style={{ fontFamily: "'Caveat', cursive" }}
                                    className="text-xl font-bold text-white"
                                >
                                    Open Minds <span className="text-primary">Society</span>
                                </span>
                                <div className="flex items-center gap-2">
                                    {phase === 'reading' && (
                                        <button
                                            type="button"
                                            onClick={() => setReplayKey((k) => k + 1)}
                                            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/60 px-3 py-1.5 text-zinc-300 hover:text-white transition-colors"
                                        >
                                            <RotateCcw className="h-3.5 w-3.5" />
                                            Replay
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setOpen(false)}
                                        aria-label="Close letter"
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/60 text-zinc-300 hover:text-white transition-colors"
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>

                            <div className="relative min-h-[420px] sm:min-h-[460px] flex items-center justify-center">
                                <AnimatePresence mode="wait">
                                    {phase === 'unwrapping' ? (
                                        <motion.div
                                            key={`unwrap-${replayKey}`}
                                            initial={{ opacity: 0, scale: 0.94 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            exit={{ opacity: 0, y: 24, scale: 0.96 }}
                                            transition={{ duration: 0.45 }}
                                            className="w-full"
                                        >
                                            <EnvelopeUnwrapAnimation />
                                        </motion.div>
                                    ) : (
                                        <motion.div
                                            key={`letter-${replayKey}`}
                                            initial={{ opacity: 0, y: 28, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                                            className="w-full"
                                        >
                                            <HandwrittenLetterCard paragraphs={letterParagraphs} />
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}

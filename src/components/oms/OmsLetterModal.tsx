import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RotateCcw, X } from 'lucide-react';

interface OmsLetterModalProps {
    recipientName?: string;
    inviterName?: string;
}

/**
 * Compact wrapped-envelope icon on the page that opens an animated modal:
 * 1) Smoothly scales in
 * 2) Unwraps the emerald ribbon, opens the flap, and slides out the letter (~2s)
 * 3) Reveals the handwritten Caveat letter word-by-word into focus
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
            `Welcome to Open Minds Society — a private circle inside Evergreeners for builders who think deeply, challenge ideas with grace, and sharpen each other every season.`,
            `Your Evergreeners account is now linked. Carry your pass, keep friendship first, and make this season unforgettable.`,
            `With respect,\n${inviterName}`,
        ],
        [firstName, inviterName],
    );

    const allWords = useMemo(() => {
        const out: { word: string; pIdx: number; wIdx: number; globalIdx: number }[] = [];
        let g = 0;
        letterParagraphs.forEach((p, pIdx) => {
            p.split(/\s+/).filter(Boolean).forEach((word, wIdx) => {
                out.push({ word, pIdx, wIdx, globalIdx: g++ });
            });
        });
        return out;
    }, [letterParagraphs]);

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
            {/* Wrapped Envelope Icon Card (stays wrapped until clicked) */}
            <motion.button
                type="button"
                onClick={() => setOpen(true)}
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex items-center gap-4 rounded-2xl border border-white/15 bg-[#090b0a] px-4 py-3 text-left transition-colors hover:border-primary/60 hover:bg-[#0d120f] w-full sm:w-auto"
            >
                {/* Miniature Wrapped Envelope SVG */}
                <div className="relative h-12 w-16 shrink-0 rounded-md bg-[#f5f0e2] shadow-md overflow-hidden border border-[#d6ccb4]">
                    {/* Envelope Flap */}
                    <svg viewBox="0 0 64 48" className="absolute inset-0 h-full w-full">
                        <path
                            d="M0 0 L32 25 L64 0"
                            fill="#ede6d3"
                            stroke="#c9bfa5"
                            strokeWidth="1.2"
                        />
                        <path
                            d="M0 48 L26 24 M64 48 L38 24"
                            stroke="#d6ccb4"
                            strokeWidth="1"
                            fill="none"
                        />
                    </svg>
                    {/* Emerald Silk Ribbon */}
                    <div className="absolute inset-y-0 left-[22px] w-1.5 bg-emerald-700 shadow-sm" />
                    <div className="absolute inset-x-0 top-[21px] h-1.5 bg-emerald-700 shadow-sm" />
                    {/* Bow knot */}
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

            {/* Modal */}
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
                            {/* Controls */}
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

                            {/* Stage */}
                            <div className="relative min-h-[420px] sm:min-h-[460px] flex items-center justify-center">
                                <AnimatePresence mode="wait">
                                    {phase === 'unwrapping' ? (
                                        <motion.div
                                            key={`unwrap-${replayKey}`}
                                            initial={{ opacity: 0, scale: 0.94 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            exit={{ opacity: 0, y: 24, scale: 0.96 }}
                                            transition={{ duration: 0.45 }}
                                            className="relative w-full max-w-[360px] aspect-[3/2]"
                                            style={{ perspective: 1200 }}
                                        >
                                            {/* Envelope Body */}
                                            <div className="relative h-full w-full rounded-lg bg-[#f3eee0] border border-[#d6ccb4] shadow-2xl overflow-hidden">
                                                {/* Letter peeking & sliding out */}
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
                                                        Personal Invitation
                                                    </span>
                                                </motion.div>

                                                {/* Front Pocket */}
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
                                                    <polygon
                                                        points="0,0 165,120 0,240"
                                                        fill="#e7dfc9"
                                                        opacity="0.7"
                                                    />
                                                    <polygon
                                                        points="360,0 195,120 360,240"
                                                        fill="#e7dfc9"
                                                        opacity="0.7"
                                                    />
                                                </svg>

                                                {/* Animated Top Flap */}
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

                                                {/* Emerald Silk Ribbon that unties & slides off */}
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
                                        </motion.div>
                                    ) : (
                                        <motion.div
                                            key={`letter-${replayKey}`}
                                            initial={{ opacity: 0, y: 28, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                                            className="w-full rounded-xl bg-[#faf6eb] border border-[#dfd7c4] p-6 sm:p-9 text-zinc-900 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
                                        >
                                            <div className="border border-[#d8cfb9] p-5 sm:p-7 space-y-5">
                                                <div className="text-center border-b border-[#e5decb] pb-4">
                                                    <div
                                                        style={{ fontFamily: "'Caveat', cursive" }}
                                                        className="text-3xl sm:text-4xl font-bold text-zinc-900"
                                                    >
                                                        Open Minds <span className="text-emerald-600">Society</span>
                                                    </div>
                                                    <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                                                        Evergreeners Circle
                                                    </div>
                                                </div>

                                                {/* Handwritten Word-by-Word Focus Reveal */}
                                                <div
                                                    style={{ fontFamily: "'Caveat', cursive" }}
                                                    className="space-y-4 text-xl sm:text-2xl leading-snug text-zinc-800"
                                                >
                                                    {letterParagraphs.map((paragraph, pIdx) => {
                                                        const wordsInPara = allWords.filter((w) => w.pIdx === pIdx);
                                                        return (
                                                            <p
                                                                key={pIdx}
                                                                className={
                                                                    pIdx === letterParagraphs.length - 1
                                                                        ? 'pt-2 whitespace-pre-line text-emerald-800 font-bold'
                                                                        : ''
                                                                }
                                                            >
                                                                {wordsInPara.map((item, idx) => (
                                                                    <motion.span
                                                                        key={item.globalIdx}
                                                                        initial={{
                                                                            opacity: 0,
                                                                            filter: 'blur(6px)',
                                                                            y: 3,
                                                                        }}
                                                                        animate={{
                                                                            opacity: 1,
                                                                            filter: 'blur(0px)',
                                                                            y: 0,
                                                                        }}
                                                                        transition={{
                                                                            delay: item.globalIdx * 0.065,
                                                                            duration: 0.35,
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
                                            </div>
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

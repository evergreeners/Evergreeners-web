import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, PenLine, RotateCcw, X } from 'lucide-react';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';

const LeInviteOpening = lazy(() => import('@/components/ui/le-invite-scroll-to-unwrap'));

interface OmsLetterModalProps {
    recipientName?: string;
    inviterName?: string;
}

const PAPER_TEXTURE_SVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='p'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.045' numOctaves='5' stitchTiles='stitch' result='n'/%3E%3CfeDiffuseLighting in='n' lighting-color='%23fffaf0' surfaceScale='1.6'%3E%3CfeDistantLight azimuth='45' elevation='62'/%3E%3C/feDiffuseLighting%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23p)' opacity='0.42'/%3E%3C/svg%3E")`;

/**
 * Shared physical cotton-paper stationery card with handwritten Caveat word-by-word focus reveal.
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
        <div
            className="relative w-full rounded-[4px] p-5 sm:p-7 text-zinc-900 overflow-hidden"
            style={{
                backgroundColor: '#f5efe0',
                backgroundImage: `${PAPER_TEXTURE_SVG}, radial-gradient(ellipse at 25% 15%, rgba(255,253,248,0.85) 0%, rgba(239,230,208,0.65) 100%)`,
                boxShadow:
                    '0 1px 0 rgba(255,255,255,0.65) inset, 0 -2px 6px rgba(138,118,86,0.18) inset, 0 2px 4px rgba(0,0,0,0.35), 0 18px 40px -10px rgba(0,0,0,0.85), 0 36px 70px -18px rgba(0,0,0,0.75)',
                border: '1px solid #d5cab0',
            }}
        >
            {/* Subtle warm deckle & ruled stationery feel */}
            <div
                className="relative p-4 sm:p-6 space-y-4"
                style={{
                    border: '1px solid rgba(175, 157, 122, 0.45)',
                    boxShadow: 'inset 0 1px 0 rgba(255,253,246,0.85)',
                    backgroundImage:
                        'repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(168,150,118,0.09) 31px, rgba(168,150,118,0.09) 32px)',
                }}
            >
                <div className="text-center border-b border-[#d9ceb4] pb-3.5">
                    <div
                        style={{ fontFamily: "'Caveat', cursive" }}
                        className="text-3xl sm:text-4xl font-bold text-zinc-900"
                    >
                        Open Minds <span className="text-emerald-700">Society</span>
                    </div>
                    <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-stone-500">
                        {subtitle}
                    </div>
                </div>

                <div
                    style={{ fontFamily: "'Caveat', cursive" }}
                    className="space-y-3.5 text-xl sm:text-[23px] leading-[1.38] text-zinc-800"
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
                                        initial={{ opacity: 0, filter: 'blur(7px)', y: 4 }}
                                        animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                                        transition={{
                                            delay: item.globalIdx * 0.11,
                                            duration: 0.5,
                                            ease: [0.22, 1, 0.36, 1],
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
                        transition={{ delay: Math.min(4.2, allWords.length * 0.085), duration: 0.55 }}
                        className="pt-2.5 border-t border-[#d9ceb4]"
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
 * Original 3D Three.js silk-ribbon envelope centered in viewport (zero scroll) ->
 * tap to unwrap (~2.2s) -> handwritten letter with interactive signature to accept.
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
    const [unwrapped, setUnwrapped] = useState(false);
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

    return (
        <div className="w-full h-full flex-1 min-h-0 overflow-hidden">
            <AnimatePresence mode="wait">
                {!unwrapped ? (
                    <motion.div
                        key="accept-3d-envelope"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, scale: 0.97 }}
                        transition={{ duration: 0.45 }}
                        className="relative w-full h-full flex items-center justify-center"
                    >
                        <div className="relative w-full h-full cursor-pointer">
                            <Suspense fallback={<EvergreenersLoader className="py-24" />}>
                                <LeInviteOpening
                                    theme="dark"
                                    mode="click"
                                    durationMs={2200}
                                    onUnwrapped={() => {
                                        setTimeout(() => setUnwrapped(true), 250);
                                    }}
                                    headline={
                                        <>
                                            You&apos;re invited,
                                            <br />
                                            {firstName}.
                                        </>
                                    }
                                    message="Unsealing your Open Minds Society invitation..."
                                    signature="Evergreeners Circle"
                                />
                            </Suspense>
                        </div>
                    </motion.div>
                ) : (
                    <motion.div
                        key="accept-signing"
                        initial={{ opacity: 0, y: 24, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full flex items-center justify-center py-2 overflow-y-auto"
                    >
                        <div className="w-full max-w-lg">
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
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

/**
 * Compact wrapped-envelope icon on the ID page that opens an animated modal:
 * 1) Smoothly scales in
 * 2) Plays the original 3D silk-ribbon envelope unwrap (~2.1s, zero scroll)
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
    }, [open, replayKey]);

    return (
        <>
            <motion.button
                type="button"
                onClick={() => setOpen(true)}
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex items-center gap-4 rounded-2xl border border-white/15 bg-black px-4 py-3 text-left transition-colors hover:border-primary/60 w-full sm:w-auto"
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
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-hidden"
                    >
                        <motion.div
                            key="oms-letter-modal"
                            initial={{ opacity: 0, scale: 0.92, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 12 }}
                            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                            onClick={(e) => e.stopPropagation()}
                            className="relative w-full max-w-2xl"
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

                            <div className="relative min-h-[520px] flex items-center justify-center">
                                <AnimatePresence mode="wait">
                                    {phase === 'unwrapping' ? (
                                        <motion.div
                                            key={`unwrap-${replayKey}`}
                                            initial={{ opacity: 0, scale: 0.96 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            exit={{ opacity: 0, scale: 0.97 }}
                                            transition={{ duration: 0.4 }}
                                            className="w-full h-[520px] rounded-2xl overflow-hidden border border-white/10"
                                        >
                                            <Suspense fallback={<EvergreenersLoader className="py-24" />}>
                                                <LeInviteOpening
                                                    theme="dark"
                                                    mode="auto"
                                                    durationMs={2100}
                                                    onUnwrapped={() => {
                                                        setTimeout(() => setPhase('reading'), 220);
                                                    }}
                                                    headline={
                                                        <>
                                                            Welcome,
                                                            <br />
                                                            {firstName}.
                                                        </>
                                                    }
                                                    message="Opening your welcome note..."
                                                    signature={inviterName}
                                                />
                                            </Suspense>
                                        </motion.div>
                                    ) : (
                                        <motion.div
                                            key={`letter-${replayKey}`}
                                            initial={{ opacity: 0, y: 24, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                                            className="w-full max-w-lg"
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

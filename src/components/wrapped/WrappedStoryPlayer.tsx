import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, Pause, Play, Share2, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { accentForArchetype } from '@/lib/wrapped/theme';
import type { WrapSnapshotData } from '@/lib/wrapped/types';
import { SLIDES } from './slides';
import { ShareSheet } from './ShareSheet';

interface WrappedStoryPlayerProps {
    data: WrapSnapshotData;
    mode?: 'owner' | 'public';
    token?: string;
    initialSlug?: string | null;
    views?: number;
    archiveHref?: string;
    onClose?: () => void;
}

const SLIDE_DURATION_MS = 7000;

export function WrappedStoryPlayer({
    data,
    mode = 'owner',
    token,
    initialSlug = null,
    views,
    archiveHref = '/wrapped',
    onClose,
}: WrappedStoryPlayerProps) {
    const navigate = useNavigate();
    const reducedMotion = useReducedMotion();
    const [index, setIndex] = useState(0);
    const [progress, setProgress] = useState(0);
    const [paused, setPaused] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const [slug, setSlug] = useState<string | null>(initialSlug);
    const containerRef = useRef<HTMLDivElement>(null);
    const pausedRef = useRef(paused);
    const progressRef = useRef(0);

    const accent = accentForArchetype(data.identity.archetype.id);
    const slide = SLIDES[index];
    const isLast = index === SLIDES.length - 1;

    pausedRef.current = paused;

    const goTo = useCallback((next: number) => {
        const clamped = Math.max(0, Math.min(SLIDES.length - 1, next));
        progressRef.current = 0;
        setProgress(0);
        setIndex(clamped);
        containerRef.current?.scrollTo({ top: 0 });
    }, []);

    const next = useCallback(() => goTo(index + 1), [goTo, index]);
    const previous = useCallback(() => goTo(index - 1), [goTo, index]);

    // Auto-advance. Disabled for reduced motion, while paused, and on the last slide.
    useEffect(() => {
        if (reducedMotion || paused || shareOpen || isLast) return;
        let frame = 0;
        let last = performance.now();

        const tick = (now: number) => {
            const delta = now - last;
            last = now;
            if (!pausedRef.current) {
                progressRef.current += delta / SLIDE_DURATION_MS;
                if (progressRef.current >= 1) {
                    goTo(index + 1);
                    return;
                }
                setProgress(progressRef.current);
            }
            frame = window.requestAnimationFrame(tick);
        };

        frame = window.requestAnimationFrame(tick);
        return () => window.cancelAnimationFrame(frame);
    }, [index, isLast, paused, reducedMotion, shareOpen, goTo]);

    // Keyboard controls.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'ArrowRight' || event.key === ' ') {
                event.preventDefault();
                next();
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                previous();
            } else if (event.key === 'Escape') {
                if (onClose) onClose();
                else navigate(archiveHref);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [archiveHref, navigate, next, onClose, previous]);

    function handleTap(event: React.MouseEvent<HTMLDivElement>) {
        const target = event.target as HTMLElement;
        if (target.closest('a,button,input,select,textarea')) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - rect.left;
        if (x < rect.width * 0.28) previous();
        else next();
    }

    function handlePointerDown() {
        setPaused(true);
    }

    function handlePointerUp() {
        setPaused(false);
    }

    const close = onClose || (() => navigate(mode === 'owner' ? archiveHref : '/'));
    const CurrentSlide = slide.Component;

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black">
            <div
                ref={containerRef}
                className="relative h-[100dvh] w-full overflow-hidden bg-black sm:h-[min(100dvh-2rem,920px)] sm:max-w-[440px] sm:rounded-[2rem] sm:border sm:border-white/10"
                style={{
                    background: `radial-gradient(circle at 50% 0%, ${accent.glow}, transparent 55%), #030303`,
                }}
                onClick={handleTap}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                role="region"
                aria-label={`${data.year} Year Wrap`}
            >
                {/* Ambient glow */}
                <div
                    className="pointer-events-none absolute -bottom-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full blur-3xl"
                    style={{ backgroundColor: accent.glow }}
                    aria-hidden
                />

                {/* Progress */}
                <div className="absolute inset-x-0 top-0 z-30 flex gap-1 px-3 pt-3">
                    {SLIDES.map((item, itemIndex) => (
                        <button
                            key={item.id}
                            type="button"
                            aria-label={`Go to ${item.title}`}
                            onClick={() => goTo(itemIndex)}
                            className="group h-1 flex-1 overflow-hidden rounded-full bg-white/15"
                        >
                            <span
                                className="block h-full rounded-full transition-[width] duration-100"
                                style={{
                                    width: itemIndex < index ? '100%' : itemIndex === index ? `${progress * 100}%` : '0%',
                                    backgroundColor: accent.primary,
                                }}
                            />
                        </button>
                    ))}
                </div>

                {/* Controls */}
                <div className="absolute inset-x-0 top-5 z-30 flex items-center justify-between px-4 pt-2">
                    <button
                        type="button"
                        onClick={close}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white/70 backdrop-blur transition-colors hover:bg-black/60 hover:text-white"
                        aria-label="Close"
                    >
                        <X className="h-4 w-4" />
                    </button>

                    <div className="flex items-center gap-1.5">
                        {!reducedMotion && !isLast ? (
                            <button
                                type="button"
                                onClick={() => setPaused((value) => !value)}
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white/70 backdrop-blur transition-colors hover:bg-black/60 hover:text-white"
                                aria-label={paused ? 'Play' : 'Pause'}
                            >
                                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                            </button>
                        ) : null}
                        {mode === 'owner' ? (
                            <button
                                type="button"
                                onClick={() => setShareOpen(true)}
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white/70 backdrop-blur transition-colors hover:bg-black/60 hover:text-white"
                                aria-label="Share"
                            >
                                <Share2 className="h-3.5 w-3.5" />
                            </button>
                        ) : (
                            <Link
                                to="/signup"
                                className="rounded-full bg-white/10 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white/80 backdrop-blur transition-colors hover:bg-white/20"
                            >
                                Make yours
                            </Link>
                        )}
                    </div>
                </div>

                {/* Slide */}
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                        key={slide.id}
                        initial={reducedMotion ? false : { opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? undefined : { opacity: 0, y: -12 }}
                        transition={{ duration: reducedMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full w-full"
                    >
                        <CurrentSlide
                            data={data}
                            accent={accent}
                            mode={mode}
                            views={views}
                            onShare={() => setShareOpen(true)}
                            onReplay={() => goTo(0)}
                            archiveHref={archiveHref}
                        />
                    </motion.div>
                </AnimatePresence>

                {/* Back affordance on the left edge */}
                {index > 0 ? (
                    <button
                        type="button"
                        onClick={previous}
                        className="absolute left-0 top-1/2 z-20 flex h-16 w-8 -translate-y-1/2 items-center justify-start pl-1 text-white/20 transition-colors hover:text-white/60"
                        aria-label="Previous card"
                    >
                        <ChevronLeft className="h-4 w-4" />
                    </button>
                ) : null}

                {/* Slide counter */}
                <div className="absolute inset-x-0 bottom-4 z-20 flex justify-center">
                    <span className={cn(
                        'rounded-full bg-black/40 px-2.5 py-1 font-mono text-[9px] tracking-widest text-white/35 backdrop-blur',
                    )}>
                        {String(index + 1).padStart(2, '0')} / {String(SLIDES.length).padStart(2, '0')}
                    </span>
                </div>
            </div>

            {mode === 'owner' ? (
                <ShareSheet
                    open={shareOpen}
                    onOpenChange={setShareOpen}
                    data={data}
                    token={token}
                    slug={slug}
                    onSlugChange={setSlug}
                />
            ) : null}
        </div>
    );
}

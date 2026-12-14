import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { toPng } from 'html-to-image';
import {
    ChevronLeft,
    ChevronRight,
    Download,
    Loader2,
    Pause,
    Play,
    Share2,
    Volume2,
    VolumeX,
    X,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { WrapSnapshotData } from '@/lib/wrapped/types';
import { useWrappedMusic } from '@/lib/wrapped/use-wrapped-music';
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

const SLIDE_DURATION_MS = 9000;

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
    const [searchParams] = useSearchParams();
    const reducedMotion = useReducedMotion();
    const [index, setIndex] = useState(() => {
        const requested = Number(searchParams.get('moment'));
        return Number.isInteger(requested) && requested >= 1
            ? Math.min(SLIDES.length - 1, requested - 1)
            : 0;
    });
    const [progress, setProgress] = useState(0);
    const [paused, setPaused] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const [slug, setSlug] = useState<string | null>(initialSlug);
    const containerRef = useRef<HTMLDivElement>(null);
    const slideStageRef = useRef<HTMLDivElement>(null);
    const [savingSlide, setSavingSlide] = useState(false);
    const pausedRef = useRef(paused);
    const progressRef = useRef(0);
    const dragStart = useRef<{ x: number; y: number } | null>(null);
    const music = useWrappedMusic();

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

    // Auto-advance. Disabled for reduced motion, while paused, while sharing,
    // and on the last slide.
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
            if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') {
                event.preventDefault();
                next();
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                previous();
            } else if (event.key.toLowerCase() === 'm') {
                music.toggle();
            } else if (event.key === 'Escape') {
                if (onClose) onClose();
                else navigate(archiveHref);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [archiveHref, music, navigate, next, onClose, previous]);

    function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
        if ((event.target as HTMLElement).closest('a,button,input,select,textarea')) return;
        dragStart.current = { x: event.clientX, y: event.clientY };
        setPaused(true);
    }

    function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
        const start = dragStart.current;
        dragStart.current = null;
        setPaused(false);
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        // Horizontal swipe advances; taps on the outer thirds also advance.
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
            if (dx < 0) next();
            else previous();
            return;
        }
        if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - rect.left;
        if (x < rect.width * 0.22) previous();
        else if (x > rect.width * 0.5) next();
    }

    const close = onClose || (() => navigate(mode === 'owner' ? archiveHref : '/'));
    const CurrentSlide = slide.Component;

    const saveCurrentSlide = useCallback(async () => {
        const node = slideStageRef.current;
        if (!node || savingSlide) return;
        setSavingSlide(true);
        try {
            const dataUrl = await toPng(node, {
                cacheBust: true,
                pixelRatio: 2,
                backgroundColor: '#000000',
            });
            const anchor = document.createElement('a');
            anchor.download = `evergreeners-wrapped-${data.year}-${slide.id}.png`;
            anchor.href = dataUrl;
            anchor.click();
            toast.success('Slide saved as PNG');
        } catch {
            toast.error('Could not export this slide as an image.');
        } finally {
            setSavingSlide(false);
        }
    }, [data.year, savingSlide, slide.id]);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black lg:bg-[#020403]">
            <div
                className="pointer-events-none absolute inset-0 opacity-70 [background:radial-gradient(60%_50%_at_50%_0%,rgba(34,197,94,0.16),transparent_70%)]"
                aria-hidden
            />
            <div
                ref={containerRef}
                className={cn(
                    'relative h-[100dvh] w-full overflow-hidden bg-black',
                    'lg:h-[min(92dvh,860px)] lg:w-[min(94vw,1180px)] lg:rounded-[1.75rem] lg:border lg:border-white/10 lg:shadow-[0_40px_120px_rgba(0,0,0,0.7)]',
                )}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                role="region"
                aria-label={`${data.year} Evergreeners Wrapped`}
            >
                {/* Progress */}
                <div className="absolute inset-x-0 top-0 z-30 flex gap-[3px] px-3 pt-3 lg:px-6 lg:pt-4">
                    {SLIDES.map((item, itemIndex) => (
                        <button
                            key={item.id}
                            type="button"
                            aria-label={`Go to ${item.title}`}
                            aria-current={itemIndex === index ? 'step' : undefined}
                            onClick={() => goTo(itemIndex)}
                            className="group h-1 flex-1 overflow-hidden rounded-full bg-white/15 lg:h-[3px]"
                        >
                            <span
                                className="block h-full rounded-full transition-[width] duration-100"
                                style={{
                                    width: itemIndex < index ? '100%' : itemIndex === index ? `${progress * 100}%` : '0%',
                                    backgroundColor: '#4ade80',
                                }}
                            />
                        </button>
                    ))}
                </div>

                {/* Controls */}
                <div className="absolute inset-x-0 top-5 z-30 flex items-center justify-between gap-2 px-3 pt-2 sm:px-4 lg:top-7 lg:px-7">
                    <button
                        type="button"
                        onClick={close}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/40 text-white/70 backdrop-blur transition-colors hover:bg-black/60 hover:text-white sm:h-9 sm:w-9"
                        aria-label="Close"
                    >
                        <X className="h-4 w-4" />
                    </button>

                    <div className="flex items-center gap-1 sm:gap-1.5">
                        <button
                            type="button"
                            onClick={music.toggle}
                            className={cn(
                                'flex h-8 items-center gap-1.5 rounded-full bg-black/40 px-2.5 text-white/70 backdrop-blur transition-colors hover:bg-black/60 hover:text-white sm:h-9 sm:px-3',
                                !music.enabled && 'text-white/40',
                            )}
                            aria-label={music.enabled ? 'Mute ambience' : 'Play ambience'}
                            aria-pressed={music.enabled}
                        >
                            {music.enabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                            <span className="hidden font-mono text-[9px] uppercase tracking-widest lg:inline">
                                {music.enabled ? (music.started ? 'sound on' : 'sound ready') : 'muted'}
                            </span>
                        </button>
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
                        <button
                            type="button"
                            onClick={saveCurrentSlide}
                            disabled={savingSlide}
                            className="flex h-8 items-center gap-1.5 rounded-full bg-black/40 px-2.5 text-white/70 backdrop-blur transition-colors hover:bg-black/60 hover:text-white disabled:opacity-50 sm:h-9 sm:px-3"
                            aria-label="Save slide as image"
                            title="Save slide as PNG"
                        >
                            {savingSlide ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                            <span className="hidden font-mono text-[9px] uppercase tracking-widest lg:inline">
                                save
                            </span>
                        </button>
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
                        ref={slideStageRef}
                        key={slide.id}
                        initial={reducedMotion ? false : { opacity: 0, y: 22 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? undefined : { opacity: 0, y: -16 }}
                        transition={{ duration: reducedMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full w-full"
                    >
                        <CurrentSlide
                            data={data}
                            mode={mode}
                            views={views}
                            onShare={() => setShareOpen(true)}
                            onReplay={() => goTo(0)}
                            archiveHref={archiveHref}
                        />
                    </motion.div>
                </AnimatePresence>

                {/* Edge navigation */}
                <button
                    type="button"
                    onClick={previous}
                    disabled={index === 0}
                    className={cn(
                        'absolute left-2 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white/60 backdrop-blur transition-all hover:bg-black/60 hover:text-white lg:flex',
                        index === 0 && 'pointer-events-none opacity-0',
                    )}
                    aria-label="Previous moment"
                >
                    <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                    type="button"
                    onClick={next}
                    disabled={isLast}
                    className={cn(
                        'absolute right-2 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white/60 backdrop-blur transition-all hover:bg-black/60 hover:text-white lg:flex',
                        isLast && 'pointer-events-none opacity-0',
                    )}
                    aria-label="Next moment"
                >
                    <ChevronRight className="h-5 w-5" />
                </button>

                {/* Slide counter */}
                <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center">
                    <span className="rounded-full bg-black/40 px-2.5 py-1 font-mono text-[9px] tracking-widest text-white/35 backdrop-blur">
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

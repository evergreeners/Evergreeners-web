import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { OmsLogo } from '@/components/oms/OmsLogo';

const OVERLAY_SESSION_KEY = 'oms_entry_overlay_seen_v1';

function hasSeenOverlay(): boolean {
    try {
        return window.sessionStorage.getItem(OVERLAY_SESSION_KEY) === '1';
    } catch {
        return false;
    }
}

function markOverlaySeen(): void {
    try {
        window.sessionStorage.setItem(OVERLAY_SESSION_KEY, '1');
    } catch {
        // Ignore storage errors in private browsing modes
    }
}

/**
 * Full-screen adaptive brand splash overlay shown once per browser session
 * when a visitor enters Open Minds Society. Click or press Escape to skip.
 */
export function OmsEntryOverlay() {
    const [visible, setVisible] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        return !hasSeenOverlay();
    });

    const dismiss = useCallback(() => {
        markOverlaySeen();
        setVisible(false);
    }, []);

    useEffect(() => {
        if (!visible) return;
        markOverlaySeen();

        const prefersReducedMotion =
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const durationMs = prefersReducedMotion ? 250 : 1050;

        const timer = window.setTimeout(dismiss, durationMs);
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') dismiss();
        };
        window.addEventListener('keydown', onKeyDown);

        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [visible, dismiss]);

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    key="oms-entry-overlay"
                    role="status"
                    aria-label="Open Minds Society"
                    initial={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.35, ease: 'easeOut' } }}
                    onClick={dismiss}
                    className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background/95 backdrop-blur-2xl text-foreground cursor-pointer px-6"
                >
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute h-[320px] w-[320px] rounded-full bg-primary/15 blur-[110px]"
                    />

                    <motion.div
                        initial={{ opacity: 0, scale: 0.94, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        className="relative flex flex-col items-center gap-7"
                    >
                        <OmsLogo size="xl" showFullName />

                        <div className="h-0.5 w-40 overflow-hidden rounded-full bg-current/15">
                            <motion.div
                                aria-hidden="true"
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: 1 }}
                                transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
                                style={{ transformOrigin: 'left center' }}
                                className="h-full w-full bg-primary"
                            />
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

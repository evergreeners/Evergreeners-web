import { useCallback, useEffect, useState } from 'react';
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
 * Uses pure CSS transitions/keyframes to avoid pulling framer-motion onto the critical path.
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
        const durationMs = prefersReducedMotion ? 150 : 350;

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

    if (!visible) return null;

    return (
        <div
            role="status"
            aria-label="Open Minds Society"
            onClick={dismiss}
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background/95 backdrop-blur-2xl text-foreground cursor-pointer px-6 animate-in fade-in duration-150"
        >
            <div
                aria-hidden="true"
                className="pointer-events-none absolute h-[320px] w-[320px] rounded-full bg-primary/15 blur-[110px]"
            />

            <div className="relative flex flex-col items-center gap-7 animate-in fade-in zoom-in-95 duration-200">
                <OmsLogo size="xl" showFullName />

                <div className="h-0.5 w-40 overflow-hidden rounded-full bg-current/15">
                    <div
                        aria-hidden="true"
                        style={{ transformOrigin: 'left center' }}
                        className="h-full w-full bg-primary animate-[oms-entry-bar_0.35s_cubic-bezier(0.22,1,0.36,1)_forwards]"
                    />
                </div>
            </div>
        </div>
    );
}

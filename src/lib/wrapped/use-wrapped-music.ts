import { useCallback, useEffect, useRef, useState } from 'react';
import { WrappedAmbience } from './music';

const STORAGE_KEY = 'evergreeners.wrapped.sound';

function readPreference(): boolean {
    if (typeof window === 'undefined') return true;
    try {
        return window.localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
        return true;
    }
}

/**
 * Sound for the story. Starts on the first tap/keypress (browser autoplay
 * rules), remembers the mute preference, and pauses when the tab is hidden.
 */
export function useWrappedMusic() {
    const [enabled, setEnabled] = useState<boolean>(readPreference);
    const [started, setStarted] = useState(false);
    const engineRef = useRef<WrappedAmbience | null>(null);
    const enabledRef = useRef(enabled);
    enabledRef.current = enabled;

    useEffect(() => {
        const engine = new WrappedAmbience();
        engineRef.current = engine;

        const unlock = () => {
            if (!enabledRef.current) return;
            void engine.start().then(() => setStarted(true)).catch(() => undefined);
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
        };

        window.addEventListener('pointerdown', unlock, { once: true });
        window.addEventListener('keydown', unlock, { once: true });

        const onVisibility = () => {
            if (document.visibilityState === 'hidden') engine.stop();
            else if (enabledRef.current) void engine.start().catch(() => undefined);
        };
        document.addEventListener('visibilitychange', onVisibility);

        return () => {
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
            document.removeEventListener('visibilitychange', onVisibility);
            engine.dispose();
            engineRef.current = null;
        };
    }, []);

    const toggle = useCallback(() => {
        setEnabled((current) => {
            const next = !current;
            try {
                window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
            } catch {
                // Storage is a nicety, not a requirement.
            }
            const engine = engineRef.current;
            if (!engine) return next;
            if (next) {
                void engine.start().then(() => setStarted(true)).catch(() => undefined);
            } else {
                engine.stop();
            }
            return next;
        });
    }, []);

    return { enabled, started, toggle };
}

import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOmsRealtimeSync } from '@/lib/omsQuery';

class MockEventSource {
    static instances: MockEventSource[] = [];
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    closed = false;
    private listeners = new Map<string, Array<() => void>>();

    constructor(public url: string) {
        MockEventSource.instances.push(this);
    }

    addEventListener(type: string, cb: () => void) {
        const list = this.listeners.get(type) ?? [];
        list.push(cb);
        this.listeners.set(type, list);
    }

    emit(type: string) {
        for (const cb of this.listeners.get(type) ?? []) {
            cb();
        }
    }

    close() {
        this.closed = true;
    }
}

function Harness({ enabled, onSync }: { enabled: boolean; onSync?: () => void }) {
    useOmsRealtimeSync(enabled, onSync);
    return null;
}

describe('useOmsRealtimeSync', () => {
    const originalEventSource = globalThis.EventSource;

    beforeEach(() => {
        vi.useFakeTimers();
        MockEventSource.instances = [];
        // @ts-expect-error test mock
        globalThis.EventSource = MockEventSource;
    });

    afterEach(() => {
        vi.useRealTimers();
        globalThis.EventSource = originalEventSource;
    });

    it('does not auto-refresh on a 30s interval and closes SSE after 3 consecutive errors', () => {
        const queryClient = new QueryClient();
        const onSync = vi.fn();

        render(
            <QueryClientProvider client={queryClient}>
                <Harness enabled onSync={onSync} />
            </QueryClientProvider>
        );

        expect(MockEventSource.instances).toHaveLength(1);
        const es = MockEventSource.instances[0];

        // Simulate 3 consecutive SSE errors (e.g. serverless proxy rejecting streaming)
        es.onerror?.();
        es.onerror?.();
        es.onerror?.();
        expect(es.closed).toBe(true);

        // Advance 2 minutes — should NOT trigger background polling refreshes
        vi.advanceTimersByTime(120_000);
        expect(onSync).not.toHaveBeenCalled();
    });

    it('debounces burst oms-update SSE events and does not recreate EventSource when onSync changes', () => {
        const queryClient = new QueryClient();
        const onSync1 = vi.fn();
        const onSync2 = vi.fn();

        const { rerender } = render(
            <QueryClientProvider client={queryClient}>
                <Harness enabled onSync={onSync1} />
            </QueryClientProvider>
        );

        rerender(
            <QueryClientProvider client={queryClient}>
                <Harness enabled onSync={onSync2} />
            </QueryClientProvider>
        );

        // Same EventSource instance retained across callback identity changes
        expect(MockEventSource.instances).toHaveLength(1);
        const es = MockEventSource.instances[0];
        es.onopen?.();

        // Advance past initial cooldown
        vi.advanceTimersByTime(4_000);

        // Burst of 3 updates should debounce into a single call to latest onSync2
        es.emit('oms-update');
        es.emit('oms-update');
        es.emit('oms-update');
        vi.advanceTimersByTime(600);

        expect(onSync1).not.toHaveBeenCalled();
        expect(onSync2).toHaveBeenCalledTimes(1);
    });
});

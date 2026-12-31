import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { omsApi } from '@/lib/omsApi';
import { getApiUrl } from '@/lib/api-config';

export const omsKeys = {
    all: ['oms'] as const,
    me: () => ['oms', 'me'] as const,
    niches: (seasonId?: number) => ['oms', 'niches', seasonId ?? 'active'] as const,
    season: (seasonId?: number) => ['oms', 'season', seasonId ?? 'active'] as const,
    xp: () => ['oms', 'xp'] as const,
    rewards: () => ['oms', 'rewards'] as const,
    admins: () => ['oms', 'admins'] as const,
    invites: () => ['oms', 'invites'] as const,
    holiday: () => ['oms', 'holiday'] as const,
};

export function prefetchOmsRoute(queryClient: QueryClient, path: string): void {
    if (path.includes('niches')) {
        void import('@/pages/OmsNiches').catch(() => {});
        void queryClient.prefetchQuery({
            queryKey: omsKeys.niches(),
            queryFn: () => omsApi.getNiches(),
            staleTime: 60_000,
        });
        return;
    }
    if (path.includes('rewards')) {
        void queryClient.prefetchQuery({
            queryKey: omsKeys.rewards(),
            queryFn: () => omsApi.getRewards(),
            staleTime: 60_000,
        });
        return;
    }
    if (path.includes('profile')) {
        void queryClient.prefetchQuery({
            queryKey: omsKeys.me(),
            queryFn: () => omsApi.getMe(),
            staleTime: 60_000,
        });
        return;
    }
    if (path.includes('admin')) {
        void queryClient.prefetchQuery({
            queryKey: omsKeys.season(),
            queryFn: () => omsApi.getSeason(),
            staleTime: 60_000,
        });
        void queryClient.prefetchQuery({
            queryKey: omsKeys.admins(),
            queryFn: () => omsApi.getAdmins(),
            staleTime: 60_000,
        });
        void queryClient.prefetchQuery({
            queryKey: omsKeys.invites(),
            queryFn: () => omsApi.getInvites(),
            staleTime: 60_000,
        });
        return;
    }
    void queryClient.prefetchQuery({
        queryKey: omsKeys.season(),
        queryFn: () => omsApi.getSeason(),
        staleTime: 60_000,
    });
}

const SSE_DEBOUNCE_MS = 500;
const MIN_SYNC_GAP_MS = 3_000;
const VISIBILITY_STALE_MS = 2 * 60_000;
const MAX_SSE_CONSECUTIVE_ERRORS = 3;

/**
 * Subscribes to /api/oms/stream SSE events and silently syncs cached OMS data
 * when another member mutates a battle, score, XP, invite, or reward.
 *
 * Avoids disruptive periodic polling and closes SSE cleanly if the server/proxy
 * does not support streaming, falling back to a gentle visibility-return check
 * only after > 2 minutes away.
 */
export function useOmsRealtimeSync(enabled = true, onSync?: () => void): void {
    const queryClient = useQueryClient();
    const onSyncRef = useRef(onSync);
    onSyncRef.current = onSync;

    useEffect(() => {
        if (!enabled || typeof window === 'undefined') return;

        let es: EventSource | null = null;
        let sseConnected = false;
        let consecutiveErrors = 0;
        let debounceTimer: number | null = null;
        let lastSyncAt = Date.now();
        let hiddenSince: number | null = null;

        const runSync = () => {
            if (document.visibilityState !== 'visible') return;
            const now = Date.now();
            if (now - lastSyncAt < MIN_SYNC_GAP_MS) return;
            lastSyncAt = now;
            if (onSyncRef.current) {
                onSyncRef.current();
            } else {
                void queryClient.invalidateQueries({ queryKey: omsKeys.all });
            }
        };

        const scheduleSync = () => {
            if (debounceTimer !== null) {
                window.clearTimeout(debounceTimer);
            }
            debounceTimer = window.setTimeout(() => {
                debounceTimer = null;
                runSync();
            }, SSE_DEBOUNCE_MS);
        };

        try {
            es = new EventSource(getApiUrl('/api/oms/stream'), { withCredentials: true });
            es.onopen = () => {
                sseConnected = true;
                consecutiveErrors = 0;
            };
            es.onerror = () => {
                sseConnected = false;
                consecutiveErrors += 1;
                if (consecutiveErrors >= MAX_SSE_CONSECUTIVE_ERRORS && es) {
                    es.close();
                    es = null;
                }
            };
            es.addEventListener('oms-update', scheduleSync);
        } catch {
            // EventSource unavailable in some environments; visibility fallback handles sync
        }

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                hiddenSince = Date.now();
                return;
            }
            if (
                document.visibilityState === 'visible' &&
                !sseConnected &&
                hiddenSince !== null &&
                Date.now() - hiddenSince >= VISIBILITY_STALE_MS
            ) {
                hiddenSince = null;
                runSync();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            es?.close();
            if (debounceTimer !== null) {
                window.clearTimeout(debounceTimer);
            }
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [enabled, queryClient]);
}

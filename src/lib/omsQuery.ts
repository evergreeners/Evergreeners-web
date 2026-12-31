import { useEffect } from 'react';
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
    void queryClient.prefetchQuery({
        queryKey: omsKeys.xp(),
        queryFn: () => omsApi.getMyXp(),
        staleTime: 60_000,
    });
}

/**
 * Subscribes to /api/oms/stream SSE events (with periodic fallback) and invalidates
 * cached OMS queries whenever any battle, score, XP, invite, or reward changes.
 */
export function useOmsRealtimeSync(enabled = true, onSync?: () => void): void {
    const queryClient = useQueryClient();

    useEffect(() => {
        if (!enabled || typeof window === 'undefined') return;

        let es: EventSource | null = null;
        let sseConnected = false;
        const triggerRefresh = () => {
            void queryClient.invalidateQueries({ queryKey: omsKeys.all });
            onSync?.();
        };

        try {
            es = new EventSource(getApiUrl('/api/oms/stream'), { withCredentials: true });
            es.onopen = () => {
                sseConnected = true;
            };
            es.onerror = () => {
                sseConnected = false;
            };
            es.addEventListener('oms-update', triggerRefresh);
        } catch {
            // EventSource unavailable in some environments; fallback interval handles sync
        }

        // Only poll as a fallback when SSE is not connected
        const interval = window.setInterval(() => {
            if (!sseConnected && document.visibilityState === 'visible') {
                triggerRefresh();
            }
        }, 30_000);

        return () => {
            es?.close();
            window.clearInterval(interval);
        };
    }, [enabled, queryClient, onSync]);
}

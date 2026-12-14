import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from '@/lib/api-config';
import { useSession } from '@/lib/auth-client';

export interface WrappedStatusResponse {
    year: number;
    isLive: boolean;
    launchedAt: string | null;
    isAdmin: boolean;
}

async function fetchWrappedStatus(token?: string): Promise<WrappedStatusResponse> {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE_URL}/api/wrapped/status`, {
        headers,
        credentials: 'include',
    });
    if (!res.ok) {
        throw new Error('Failed to load wrapped status');
    }
    return res.json();
}

/**
 * Real-time release status for Year Wrap. Subscribes to /api/wrapped/events
 * (SSE) so toggling live in AdminDashboard updates every client immediately.
 */
export function useWrappedStatus() {
    const { data: session } = useSession();
    const token = session?.session?.token;
    const queryClient = useQueryClient();

    const query = useQuery({
        queryKey: ['wrappedStatus', token],
        queryFn: () => fetchWrappedStatus(token),
        staleTime: 30 * 1000,
        retry: 1,
    });

    useEffect(() => {
        if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
        const source = new EventSource(`${API_BASE_URL}/api/wrapped/events`, {
            withCredentials: true,
        });

        const onRelease = (event: MessageEvent) => {
            try {
                const payload = JSON.parse(event.data) as {
                    year: number;
                    isLive: boolean;
                    launchedAt: string | null;
                };
                queryClient.setQueryData<WrappedStatusResponse | undefined>(
                    ['wrappedStatus', token],
                    (prev) => ({
                        year: payload.year,
                        isLive: payload.isLive,
                        launchedAt: payload.launchedAt,
                        isAdmin: prev?.isAdmin ?? false,
                    }),
                );
                if (payload.isLive) {
                    void queryClient.invalidateQueries({ queryKey: ['wrappedArchive'] });
                    void queryClient.invalidateQueries({ queryKey: ['wrapped'] });
                }
            } catch {
                // Ignore malformed SSE payload
            }
        };

        source.addEventListener('release-updated', onRelease);
        return () => {
            source.removeEventListener('release-updated', onRelease);
            source.close();
        };
    }, [queryClient, token]);

    const status = query.data;
    const canView = Boolean(status?.isLive || status?.isAdmin);

    return {
        ...query,
        isLive: Boolean(status?.isLive),
        isAdmin: Boolean(status?.isAdmin),
        canView,
        year: status?.year ?? new Date().getUTCFullYear(),
    };
}

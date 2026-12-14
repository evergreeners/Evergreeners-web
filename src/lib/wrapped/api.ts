// ─── Year Wrap API client ────────────────────────────────────────────────────

import { getApiUrl } from '@/lib/api-config';
import type {
    CommunityWrapped,
    WrappedArchiveResponse,
    WrappedPublicResponse,
    WrappedResponse,
    WrappedShareResponse,
} from './types';

function authHeaders(token?: string): Record<string, string> {
    return token ? { Authorization: `Bearer ${token}` } : {};
}

async function readError(res: Response, fallback: string): Promise<Error> {
    try {
        const body = await res.json();
        return new Error(body?.message || fallback);
    } catch {
        return new Error(fallback);
    }
}

export async function fetchWrappedArchive(token: string): Promise<WrappedArchiveResponse> {
    const res = await fetch(getApiUrl('/api/wrapped'), {
        credentials: 'include',
        headers: authHeaders(token),
    });
    if (!res.ok) throw await readError(res, 'Could not load your wraps');
    return res.json();
}

export async function fetchWrapped(year: number, token: string): Promise<WrappedResponse> {
    const res = await fetch(getApiUrl(`/api/wrapped/${year}`), {
        credentials: 'include',
        headers: authHeaders(token),
    });
    if (!res.ok) throw await readError(res, 'Could not load this wrap');
    return res.json();
}

export async function regenerateWrapped(year: number, token: string): Promise<WrappedResponse> {
    const res = await fetch(getApiUrl(`/api/wrapped/${year}/generate`), {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(token),
    });
    if (!res.ok) throw await readError(res, 'Could not regenerate this wrap');
    return res.json();
}

export async function createWrappedShare(year: number, token: string): Promise<WrappedShareResponse> {
    const res = await fetch(getApiUrl(`/api/wrapped/${year}/share`), {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(token),
    });
    if (!res.ok) throw await readError(res, 'Could not create a share link');
    return res.json();
}

export async function revokeWrappedShare(year: number, token: string): Promise<void> {
    const res = await fetch(getApiUrl(`/api/wrapped/${year}/share`), {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(token),
    });
    if (!res.ok) throw await readError(res, 'Could not revoke the share link');
}

export async function fetchPublicWrapped(slug: string): Promise<WrappedPublicResponse> {
    const res = await fetch(getApiUrl(`/api/wrapped/share/${encodeURIComponent(slug)}`), {
        credentials: 'omit',
    });
    if (!res.ok) throw await readError(res, 'This wrap is private or no longer shared');
    return res.json();
}

export async function fetchCommunityWrapped(year: number): Promise<CommunityWrapped> {
    const res = await fetch(getApiUrl(`/api/wrapped/community/${year}`), {
        credentials: 'omit',
    });
    if (!res.ok) throw await readError(res, 'Could not load the Community Garden');
    const body = await res.json();
    return body.community;
}

export interface OmsCachedIdentity {
    xpBalance: number | null;
    isAdmin: boolean;
}

const SEASON_SNAPSHOT_PREFIX = 'oms_season_snapshot_v1:';
const SEASON_SNAPSHOT_TTL_MS = 5 * 60_000;

function getSnapshotKey(seasonId?: number): string {
    return `${SEASON_SNAPSHOT_PREFIX}${seasonId ?? 'active'}`;
}

export function getCachedOmsSeasonSnapshot<T>(seasonId?: number): T | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(getSnapshotKey(seasonId));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { ts?: number; payload?: T };
        if (typeof parsed?.ts !== 'number' || !('payload' in parsed)) return null;
        if (Date.now() - parsed.ts > SEASON_SNAPSHOT_TTL_MS) {
            window.sessionStorage.removeItem(getSnapshotKey(seasonId));
            return null;
        }
        return parsed.payload ?? null;
    } catch {
        return null;
    }
}

export function setCachedOmsSeasonSnapshot<T>(seasonId: number | undefined, payload: T): void {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(
            getSnapshotKey(seasonId),
            JSON.stringify({ ts: Date.now(), payload })
        );
    } catch {
        // Ignore storage quota or private browsing errors
    }
}

export function clearCachedOmsSeasonSnapshots(): void {
    if (typeof window === 'undefined') return;
    try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.sessionStorage.length; i += 1) {
            const key = window.sessionStorage.key(i);
            if (key && key.startsWith(SEASON_SNAPSHOT_PREFIX)) {
                keysToRemove.push(key);
            }
        }
        for (const key of keysToRemove) {
            window.sessionStorage.removeItem(key);
        }
    } catch {
        // Ignore storage errors
    }
}

let cachedIdentity: OmsCachedIdentity = {
    xpBalance: null,
    isAdmin: false,
};

const listeners = new Set<(identity: OmsCachedIdentity) => void>();

export function getCachedOmsIdentity(): OmsCachedIdentity {
    return cachedIdentity;
}

export function setCachedOmsIdentity(next: Partial<OmsCachedIdentity>): void {
    const updated: OmsCachedIdentity = {
        xpBalance: next.xpBalance !== undefined ? next.xpBalance : cachedIdentity.xpBalance,
        isAdmin: next.isAdmin !== undefined ? next.isAdmin : cachedIdentity.isAdmin,
    };
    if (
        updated.xpBalance === cachedIdentity.xpBalance &&
        updated.isAdmin === cachedIdentity.isAdmin
    ) {
        return;
    }
    cachedIdentity = updated;
    for (const listener of listeners) {
        listener(cachedIdentity);
    }
}

export function clearCachedOmsIdentity(): void {
    clearCachedOmsSeasonSnapshots();
    cachedIdentity = {
        xpBalance: null,
        isAdmin: false,
    };
    for (const listener of listeners) {
        listener(cachedIdentity);
    }
}

export function subscribeOmsIdentity(
    listener: (identity: OmsCachedIdentity) => void
): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

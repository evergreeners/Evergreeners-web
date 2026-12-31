export interface OmsCachedIdentity {
    xpBalance: number | null;
    isAdmin: boolean;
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

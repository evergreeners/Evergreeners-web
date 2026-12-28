/**
 * Validates that a user-supplied URL uses an http: or https: scheme.
 * Returns the normalized URL string or null if invalid/unsafe (e.g. javascript:, data:).
 */
export function safeHttpUrl(raw?: string | null): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;

    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null;
        }
        return parsed.toString();
    } catch {
        return null;
    }
}

/**
 * Validates that a redirect path (e.g. ?next=...) stays on the same origin.
 * Rejects protocol-relative URLs (//evil.com), backslashes (/\evil.com), and control characters.
 */
export function safeRelativeRedirect(
    raw?: string | null,
    fallback: string = '/dashboard',
    baseOrigin: string = typeof window !== 'undefined' ? window.location.origin : 'https://evergreeners.dev'
): string {
    if (typeof raw !== 'string') return fallback;
    const trimmed = raw.trim();
    if (!trimmed || !trimmed.startsWith('/')) return fallback;
    if (trimmed.includes('\\') || /[\u0000-\u001F\u007F]/.test(trimmed)) {
        return fallback;
    }

    try {
        const parsed = new URL(trimmed, baseOrigin);
        if (parsed.origin !== baseOrigin) return fallback;
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
        return fallback;
    }
}


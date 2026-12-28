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


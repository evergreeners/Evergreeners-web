export const QUEST_POINTS_BY_DIFFICULTY: Record<string, number> = {
    Easy: 10,
    Medium: 30,
    Hard: 50,
};

/**
 * Validates that a user-supplied value is an http:// or https:// URL.
 * Returns the normalized URL string, or null if invalid/unsafe.
 */
export function validateHttpUrl(raw: unknown): string | null {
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
 * Validates that a user-supplied value is an https://github.com/<owner>/<repo> URL.
 */
export function validateGithubRepoUrl(raw: unknown): string | null {
    const normalized = validateHttpUrl(raw);
    if (!normalized) return null;

    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
        return null;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    return parsed.toString();
}


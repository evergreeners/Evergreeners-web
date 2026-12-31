/**
 * Replaces oversized inline `data:image/...;base64,...` strings with a cacheable
 * HTTP avatar endpoint URL so OMS JSON payloads stay ~10-20 KB instead of 8-15 MB.
 */
export function sanitizeOmsImageUrl(
    userId: string | null | undefined,
    image: string | null | undefined
): string | null {
    if (!image) return null;
    const trimmed = image.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('data:') || trimmed.length > 512) {
        return userId ? `/api/oms/avatar/${encodeURIComponent(userId)}` : null;
    }
    return trimmed;
}

export function parseDataImageUri(
    dataUri: string
): { contentType: string; buffer: Buffer } | null {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUri.trim());
    if (!match) return null;
    try {
        const contentType = match[1].toLowerCase();
        const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
        if (buffer.length === 0) return null;
        return { contentType, buffer };
    } catch {
        return null;
    }
}

const DEFAULT_TRUSTED_HOSTS = [
    'evergreeners.dev',
    'www.evergreeners.dev',
    'oms.evergreeners.dev',
    'evergreeners.vercel.app',
    'localhost',
    'localhost:3000',
    'localhost:5173',
    'localhost:8080',
    '127.0.0.1',
    '127.0.0.1:3000',
    '127.0.0.1:5173',
    '127.0.0.1:8080',
];

const SENSITIVE_HEADER_NAMES = new Set([
    'authorization',
    'proxy-authorization',
    'cookie',
    'set-cookie',
    'x-api-key',
    'x-auth-token',
    'x-hub-signature',
    'x-hub-signature-256',
]);

function extractHost(candidate: string): string | null {
    const trimmed = candidate.trim().replace(/^["']|["']$/g, '');
    if (!trimmed) return null;
    try {
        const parsed = trimmed.includes('://')
            ? new URL(trimmed)
            : new URL(`https://${trimmed}`);
        return parsed.host.toLowerCase();
    } catch {
        return null;
    }
}

export function buildTrustedHostAllowlist(extraOriginsOrHosts: string[] = []): Set<string> {
    const allowlist = new Set<string>(DEFAULT_TRUSTED_HOSTS);

    const envCandidates = [
        process.env.BETTER_AUTH_URL,
        process.env.APP_URL,
        ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
        ...(process.env.TRUSTED_HOSTS ? process.env.TRUSTED_HOSTS.split(',') : []),
        ...extraOriginsOrHosts,
    ];

    for (const candidate of envCandidates) {
        if (!candidate) continue;
        const host = extractHost(candidate);
        if (host) allowlist.add(host);
    }

    return allowlist;
}

/**
 * Validates an incoming Host / x-forwarded-host header value against an explicit
 * allowlist of trusted hosts. Rejects spoofed domains, userinfo, paths, and CRLF.
 */
export function resolveTrustedHost(
    rawHeader: string | string[] | undefined,
    allowlist: Set<string> = buildTrustedHostAllowlist()
): string | null {
    const raw = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (typeof raw !== 'string') return null;

    // Reverse proxies may send comma-separated lists; take the left-most client-facing host.
    const first = raw.split(',')[0]?.trim().toLowerCase() ?? '';
    if (!first) return null;

    // Reject whitespace, control chars, userinfo '@', paths '/', backslashes, or schemes.
    if (/[\s\r\n\0/@\\]/.test(first) || !/^[a-z0-9.-]+(?::\d{1,5})?$/.test(first)) {
        return null;
    }

    return allowlist.has(first) ? first : null;
}

/**
 * Returns a copy of request headers with Cookie, Authorization, and other
 * credential-bearing headers redacted so they are never logged in plaintext.
 */
export function redactSensitiveHeaders(
    headers: Record<string, unknown>
): Record<string, unknown> {
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(headers)) {
        if (SENSITIVE_HEADER_NAMES.has(key.toLowerCase())) {
            sanitized[key] = '[REDACTED]';
        } else {
            sanitized[key] = value;
        }
    }
    return sanitized;
}

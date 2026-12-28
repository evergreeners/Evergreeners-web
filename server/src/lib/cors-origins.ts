export function buildAllowedOrigins(env: {
    finalBaseURL?: string;
    allowedOriginsEnv?: string;
} = {}): string[] {
    const extra = env.allowedOriginsEnv
        ? env.allowedOriginsEnv
              .split(',')
              .map((o) => o.trim().replace(/["']/g, ''))
              .filter(Boolean)
        : [];

    return [
        'https://www.evergreeners.dev',
        'https://evergreeners.dev',
        'https://oms.evergreeners.dev',
        'https://evergreeners.vercel.app',
        'http://localhost:5173',
        'http://localhost:8080',
        'http://127.0.0.1:5173',
        'http://127.0.0.1:8080',
        ...(env.finalBaseURL ? [env.finalBaseURL] : []),
        ...extra,
    ].filter(Boolean);
}

/**
 * Checks whether an Origin header is permitted for credentialed CORS requests.
 * Rejects arbitrary third-party *.vercel.app origins; only exact configured origins,
 * evergreeners.dev subdomains (HTTPS), and localhost/127.0.0.1 are allowed.
 */
export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
    if (!origin) return false;
    const lowerOrigin = origin.toLowerCase();
    if (allowedOrigins.some((o) => o.toLowerCase() === lowerOrigin)) return true;
    if (/^https:\/\/([a-z0-9-]+\.)?evergreeners\.dev$/.test(lowerOrigin)) return true;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(lowerOrigin)) return true;
    return false;
}


const GITHUB_API_ORIGIN = 'https://api.github.com';

const OWNER_SEGMENT = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_SEGMENT = /^[A-Za-z0-9._-]{1,100}$/;
const REF_SEGMENT = /^[A-Za-z0-9._/-]{1,200}$/;
const FILE_PATH_SEGMENT = /^[A-Za-z0-9._-]{1,255}$/;

export type AllowedGitHubProxyMethod = 'GET' | 'POST' | 'PUT';

export type GitHubProxyValidationResult =
    | { ok: true; url: string; method: AllowedGitHubProxyMethod }
    | { ok: false; status: number; error: string };

function isSafeRepoPair(owner: string, repo: string): boolean {
    if (!OWNER_SEGMENT.test(owner) || !REPO_SEGMENT.test(repo)) return false;
    if (repo === '.' || repo === '..') return false;
    return true;
}

function isSafeFilePath(segments: string[]): boolean {
    if (segments.length === 0) return false;
    return segments.every((seg) => {
        if (!seg || seg === '.' || seg === '..') return false;
        return FILE_PATH_SEGMENT.test(seg);
    });
}

function isSafeRef(ref: string): boolean {
    if (!REF_SEGMENT.test(ref)) return false;
    if (ref.startsWith('/') || ref.endsWith('/') || ref.includes('..') || ref.includes('//')) {
        return false;
    }
    return true;
}

function isAllowedRoute(method: AllowedGitHubProxyMethod, pathname: string): boolean {
    const parts = pathname.split('/').filter(Boolean);

    if (method === 'GET') {
        // GET /user/repos
        if (parts.length === 2 && parts[0] === 'user' && parts[1] === 'repos') {
            return true;
        }

        if (parts[0] === 'repos' && parts.length >= 3) {
            const [, owner, repo, ...rest] = parts;
            if (!isSafeRepoPair(owner, repo)) return false;

            // GET /repos/:owner/:repo
            if (rest.length === 0) return true;

            // GET /repos/:owner/:repo/(languages|commits|readme)
            if (rest.length === 1 && (rest[0] === 'languages' || rest[0] === 'commits' || rest[0] === 'readme')) {
                return true;
            }

            // GET /repos/:owner/:repo/contents/:path...
            if (rest[0] === 'contents' && isSafeFilePath(rest.slice(1))) {
                return true;
            }

            // GET /repos/:owner/:repo/git/trees/:ref...
            if (rest[0] === 'git' && rest[1] === 'trees' && rest.length >= 3) {
                return isSafeRef(rest.slice(2).join('/'));
            }

            // GET /repos/:owner/:repo/git/ref/heads/:branch...
            if (rest[0] === 'git' && rest[1] === 'ref' && rest[2] === 'heads' && rest.length >= 4) {
                return isSafeRef(rest.slice(3).join('/'));
            }
        }

        return false;
    }

    if (method === 'POST') {
        if (parts[0] === 'repos' && parts.length >= 4) {
            const [, owner, repo, ...rest] = parts;
            if (!isSafeRepoPair(owner, repo)) return false;

            // POST /repos/:owner/:repo/git/refs
            if (rest.length === 2 && rest[0] === 'git' && rest[1] === 'refs') {
                return true;
            }

            // POST /repos/:owner/:repo/pulls
            if (rest.length === 1 && rest[0] === 'pulls') {
                return true;
            }
        }
        return false;
    }

    if (method === 'PUT') {
        if (parts[0] === 'repos' && parts.length >= 5) {
            const [, owner, repo, resource, ...fileParts] = parts;
            if (!isSafeRepoPair(owner, repo)) return false;

            // PUT /repos/:owner/:repo/contents/:path...
            if (resource === 'contents' && isSafeFilePath(fileParts)) {
                return true;
            }
        }
        return false;
    }

    return false;
}

/**
 * Strictly validates a GitHub proxy request to prevent SSRF, token exfiltration
 * via URL userinfo/scheme injection, path traversal, and arbitrary GitHub API writes.
 */
export function validateGitHubProxyRequest(
    rawPath: unknown,
    rawMethod: unknown = 'GET'
): GitHubProxyValidationResult {
    if (typeof rawPath !== 'string' || rawPath.length === 0 || rawPath.length > 2048) {
        return { ok: false, status: 400, error: 'Invalid GitHub API path' };
    }

    const method = (typeof rawMethod === 'string' ? rawMethod : 'GET').trim().toUpperCase();
    if (method !== 'GET' && method !== 'POST' && method !== 'PUT') {
        return { ok: false, status: 403, error: 'HTTP method not allowed on GitHub proxy' };
    }

    // Must be a clean root-relative path; reject control chars, whitespace, backslashes,
    // double slashes, userinfo '@', traversal '..', and encoded variants.
    if (!rawPath.startsWith('/')) {
        return { ok: false, status: 400, error: 'GitHub API path must start with "/"' };
    }

    const [pathPart] = rawPath.split('?');
    if (
        /[\s\r\n\0\\@#]/.test(rawPath) ||
        pathPart.includes('//') ||
        pathPart.includes('..') ||
        pathPart.includes(':') ||
        /%2e|%2f|%5c|%40|%00|%0d|%0a/i.test(pathPart)
    ) {
        return { ok: false, status: 400, error: 'Invalid characters in GitHub API path' };
    }

    let parsed: URL;
    try {
        parsed = new URL(rawPath, GITHUB_API_ORIGIN);
    } catch {
        return { ok: false, status: 400, error: 'Malformed GitHub API path' };
    }

    if (
        parsed.origin !== GITHUB_API_ORIGIN ||
        parsed.protocol !== 'https:' ||
        parsed.hostname !== 'api.github.com' ||
        parsed.username !== '' ||
        parsed.password !== '' ||
        parsed.port !== ''
    ) {
        return { ok: false, status: 400, error: 'Target URL must be on api.github.com' };
    }

    if (!isAllowedRoute(method, parsed.pathname)) {
        return { ok: false, status: 403, error: 'GitHub API endpoint is not permitted' };
    }

    return {
        ok: true,
        url: `${GITHUB_API_ORIGIN}${parsed.pathname}${parsed.search}`,
        method,
    };
}

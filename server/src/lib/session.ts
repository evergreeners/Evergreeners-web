import { FastifyRequest, FastifyReply } from 'fastify';
import { and, eq, gt } from 'drizzle-orm';
import { auth } from '../auth.js';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';

function extractBearerToken(req: FastifyRequest): string | null {
    const authHeader = req.headers['authorization'];
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        return null;
    }
    const token = authHeader.slice(7).trim();
    return token.length > 0 ? token : null;
}

function buildRequestHeaders(req: FastifyRequest): Headers {
    const headers = new Headers();
    Object.entries(req.headers).forEach(([key, value]) => {
        if (Array.isArray(value)) {
            value.forEach((v) => headers.append(key, v));
        } else if (typeof value === 'string') {
            headers.set(key, value);
        }
    });
    return headers;
}

/**
 * Helper function to get session from request.
 * Fast-paths Bearer token lookups when an Authorization header is present
 * (avoiding a wasted better-auth cookie lookup on cross-origin OMS requests),
 * then falls back to better-auth cookie-based session lookup.
 */
export async function getSessionFromRequest(
    req: FastifyRequest
): Promise<{ session: { userId: string } } | null> {
    // Try 1: Fast-path Bearer token lookup when Authorization header is provided
    const token = extractBearerToken(req);
    if (token) {
        try {
            const [sess] = await db
                .select({
                    userId: schema.sessions.userId,
                })
                .from(schema.sessions)
                .where(
                    and(
                        eq(schema.sessions.token, token),
                        gt(schema.sessions.expiresAt, new Date())
                    )
                )
                .limit(1);

            if (sess) {
                return { session: { userId: sess.userId } };
            }
        } catch {
            // Fall through to cookie-based lookup
        }
    }

    // Try 2: Standard better-auth session via cookies
    try {
        const session = await auth.api.getSession({ headers: buildRequestHeaders(req) });
        if (session) {
            return session;
        }
    } catch {
        return null;
    }

    return null;
}

export async function getAuthenticatedUser(req: FastifyRequest) {
    // Fast-path: single JOIN query for Bearer token requests (1 DB round-trip instead of 3)
    const token = extractBearerToken(req);
    if (token) {
        try {
            const [user] = await db
                .select({
                    id: schema.users.id,
                    name: schema.users.name,
                    email: schema.users.email,
                    username: schema.users.username,
                    image: schema.users.image,
                    role: schema.users.role,
                    isSuspended: schema.users.isSuspended,
                    suspendedReason: schema.users.suspendedReason,
                    suspendedAt: schema.users.suspendedAt,
                })
                .from(schema.sessions)
                .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
                .where(
                    and(
                        eq(schema.sessions.token, token),
                        gt(schema.sessions.expiresAt, new Date())
                    )
                )
                .limit(1);

            if (user) {
                return user;
            }
        } catch {
            // Fall through to cookie-based lookup
        }
    }

    // Fallback: cookie-based better-auth session
    let session: { session?: { userId?: string } } | null = null;
    try {
        session = await auth.api.getSession({ headers: buildRequestHeaders(req) });
    } catch {
        return null;
    }
    if (!session?.session?.userId) return null;

    const [user] = await db
        .select({
            id: schema.users.id,
            name: schema.users.name,
            email: schema.users.email,
            username: schema.users.username,
            image: schema.users.image,
            role: schema.users.role,
            isSuspended: schema.users.isSuspended,
            suspendedReason: schema.users.suspendedReason,
            suspendedAt: schema.users.suspendedAt,
        })
        .from(schema.users)
        .where(eq(schema.users.id, session.session.userId))
        .limit(1);

    return user ?? null;
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
    const user = await getAuthenticatedUser(req);
    if (!user) {
        return reply.status(401).send({ error: 'Authentication required' });
    }
    if (user.isSuspended) {
        return reply.status(403).send({
            error: 'ACCOUNT_SUSPENDED',
            message: 'Your Evergreeners account is suspended due to repeated streak backdating. Contact an admin to restore it.',
            reason: user.suspendedReason ?? null,
        });
    }
    (req as FastifyRequest & { authUser: typeof user }).authUser = user;
}

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
    const user = await getAuthenticatedUser(req);
    if (!user) {
        return reply.status(401).send({ error: 'Authentication required' });
    }
    if (user.isSuspended) {
        return reply.status(403).send({
            error: 'ACCOUNT_SUSPENDED',
            message: 'Your Evergreeners account is suspended.',
            reason: user.suspendedReason ?? null,
        });
    }
    if (user.role !== 'admin') {
        return reply.status(403).send({ error: 'Admin access required' });
    }
    (req as FastifyRequest & { authUser: typeof user }).authUser = user;
}


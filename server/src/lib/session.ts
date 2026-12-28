import { FastifyRequest, FastifyReply } from 'fastify';
import { eq } from 'drizzle-orm';
import { auth } from '../auth.js';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';

/**
 * Helper function to get session from request.
 * Tries multiple methods in order:
 * 1. Better-auth cookie-based session (works locally and when cookies are sent properly)
 * 2. Bearer token lookup in database (fallback for production cross-origin issues)
 */
export async function getSessionFromRequest(
    req: FastifyRequest
): Promise<{ session: { userId: string } } | null> {
    const headers = new Headers();
    Object.entries(req.headers).forEach(([key, value]) => {
        if (Array.isArray(value)) {
            value.forEach((v) => headers.append(key, v));
        } else if (typeof value === 'string') {
            headers.set(key, value);
        }
    });

    // Try 1: Standard better-auth session via cookies
    try {
        const session = await auth.api.getSession({ headers });
        if (session) {
            return session;
        }
    } catch {
        // Fall through to Bearer token lookup
    }

    // Try 2: Bearer token lookup in database
    const authHeader = req.headers['authorization'];
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split(' ')[1];
        try {
            const sessionRecord = await db
                .select()
                .from(schema.sessions)
                .where(eq(schema.sessions.token, token))
                .limit(1);

            if (sessionRecord.length > 0) {
                const sess = sessionRecord[0];
                if (sess.expiresAt && new Date(sess.expiresAt) > new Date()) {
                    return { session: { userId: sess.userId } };
                }
            }
        } catch {
            return null;
        }
    }

    return null;
}

export async function getAuthenticatedUser(req: FastifyRequest) {
    const session = await getSessionFromRequest(req);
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


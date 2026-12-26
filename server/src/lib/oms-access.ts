import type { FastifyReply, FastifyRequest } from 'fastify';

export interface OmsAuthUser {
    id: string;
    name: string;
    email: string;
    username: string | null;
    image: string | null;
    role: string | null;
}

export interface OmsAuthDeps {
    getAuthenticatedUser: (req: FastifyRequest) => Promise<OmsAuthUser | null>;
    hasOmsMembership: (userId: string) => Promise<boolean>;
}

export function getRequestAuthUser(req: FastifyRequest): OmsAuthUser {
    return (req as FastifyRequest & { authUser: OmsAuthUser }).authUser;
}

export function createOmsPreHandlers(deps: OmsAuthDeps) {
    async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
        const user = await deps.getAuthenticatedUser(req);
        if (!user) {
            return reply.status(401).send({ error: 'Authentication required' });
        }
        (req as FastifyRequest & { authUser: OmsAuthUser }).authUser = user;
    }

    async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
        const user = await deps.getAuthenticatedUser(req);
        if (!user) {
            return reply.status(401).send({ error: 'Authentication required' });
        }
        if (user.role !== 'admin') {
            return reply.status(403).send({ error: 'Admin access required' });
        }
        (req as FastifyRequest & { authUser: OmsAuthUser }).authUser = user;
    }

    async function requireOmsAccess(req: FastifyRequest, reply: FastifyReply) {
        const user = await deps.getAuthenticatedUser(req);
        if (!user) {
            return reply.status(401).send({ error: 'Authentication required' });
        }
        if (user.role !== 'admin') {
            const isMember = await deps.hasOmsMembership(user.id);
            if (!isMember) {
                return reply.status(403).send({
                    error: 'OMS access is restricted to members assigned by an admin.',
                    code: 'OMS_NOT_ASSIGNED',
                });
            }
        }
        (req as FastifyRequest & { authUser: OmsAuthUser }).authUser = user;
    }

    return { requireAuth, requireAdmin, requireOmsAccess };
}

export function getRosterLockError(
    season: { lockedAt: Date | string | null; status: string },
    action: 'add' | 'remove'
): string | null {
    if (season.lockedAt !== null || season.status !== 'draft') {
        return action === 'add'
            ? 'Roster is locked. Nobody can be added after the lock.'
            : 'Roster is locked and cannot be modified.';
    }
    return null;
}

export function buildRedemptionApproveXpEntry(redemption: {
    id: number;
    userId: string;
    xpCost: number;
}) {
    return {
        userId: redemption.userId,
        amount: -redemption.xpCost,
        reason: 'reward_redemption' as const,
        redemptionId: redemption.id,
        idempotencyKey: `redemption:${redemption.id}:approve`,
    };
}

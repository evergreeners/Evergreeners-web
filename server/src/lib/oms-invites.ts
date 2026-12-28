export type ActiveInviteStatus = 'accepted' | 'pending' | 'none';

export interface MinimalInviteRecord {
    userId: string;
    status: string;
    expiresAt: Date | string;
}

export const MAX_BULK_INVITE_BATCH = 50;

/**
 * Classifies each user's highest-priority active OMS invite state.
 * - 'accepted' always wins over 'pending'.
 * - 'pending' counts only while expiresAt is still in the future.
 * - 'revoked' or expired 'pending' invites do not block re-inviting.
 */
export function classifyUserInviteStatus(
    invites: ReadonlyArray<MinimalInviteRecord>,
    now: Date = new Date()
): Map<string, ActiveInviteStatus> {
    const nowMs = now.getTime();
    const statusByUser = new Map<string, ActiveInviteStatus>();

    for (const inv of invites) {
        if (inv.status === 'accepted') {
            statusByUser.set(inv.userId, 'accepted');
            continue;
        }
        if (inv.status === 'pending') {
            const expiresMs =
                inv.expiresAt instanceof Date
                    ? inv.expiresAt.getTime()
                    : new Date(inv.expiresAt).getTime();
            if (Number.isFinite(expiresMs) && expiresMs > nowMs) {
                if (statusByUser.get(inv.userId) !== 'accepted') {
                    statusByUser.set(inv.userId, 'pending');
                }
            }
        }
    }

    return statusByUser;
}

export type ParseBulkInviteResult =
    | { ok: true; userIds: string[] }
    | { ok: false; error: string };

export function parseBulkInviteUserIds(
    raw: unknown,
    maxBatch: number = MAX_BULK_INVITE_BATCH
): ParseBulkInviteResult {
    if (!Array.isArray(raw)) {
        return { ok: false, error: 'userIds must be an array of user IDs.' };
    }

    const seen = new Set<string>();
    const userIds: string[] = [];

    for (const entry of raw) {
        if (typeof entry !== 'string') continue;
        const trimmed = entry.trim();
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        userIds.push(trimmed);
    }

    if (userIds.length === 0) {
        return { ok: false, error: 'Select at least one Evergreeners member to invite.' };
    }
    if (userIds.length > maxBatch) {
        return {
            ok: false,
            error: `You can invite at most ${maxBatch} members at a time.`,
        };
    }

    return { ok: true, userIds };
}

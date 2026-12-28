export type MemberInviteStatus = 'accepted' | 'pending' | 'none';

export interface OmsInviteStatusSource {
    userId: string;
    status: 'pending' | 'accepted' | 'revoked';
    expiresAt: string;
}

/**
 * Computes each member's active OMS invite status from the invite history.
 * - 'accepted' always takes precedence over 'pending'.
 * - 'pending' counts as already invited while its expiration is in the future.
 * - 'revoked' or expired 'pending' invites do not mark a member as invited.
 */
export function getMemberInviteStatusMap(
    invites: ReadonlyArray<OmsInviteStatusSource>,
    now: Date = new Date()
): Map<string, MemberInviteStatus> {
    const nowMs = now.getTime();
    const statusByUser = new Map<string, MemberInviteStatus>();

    for (const inv of invites) {
        if (inv.status === 'accepted') {
            statusByUser.set(inv.userId, 'accepted');
            continue;
        }
        if (inv.status === 'pending') {
            const expiresMs = Date.parse(inv.expiresAt);
            if (Number.isFinite(expiresMs) && expiresMs > nowMs) {
                if (statusByUser.get(inv.userId) !== 'accepted') {
                    statusByUser.set(inv.userId, 'pending');
                }
            }
        }
    }

    return statusByUser;
}

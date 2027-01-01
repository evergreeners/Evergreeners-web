import type { OmsInviteDto, OmsMemberInfo } from './omsApi';
import type { OmsNicheChoice } from './omsNiches';

export type OmsRosterSituation =
    | 'ready'
    | 'needs_niches'
    | 'enrolled'
    | 'invite_pending'
    | 'invite_expired'
    | 'accepted_not_enrolled'
    | 'invite_revoked';

export interface OmsRosterEntry {
    userId: string;
    displayName: string;
    username: string | null;
    email?: string | null;
    memberId?: number;
    inviteId?: number;
    situation: OmsRosterSituation;
    nichesCount: number;
    primarySubNicheId?: string | null;
    invitedAt?: string | null;
    expiresAt?: string | null;
}

export interface OmsRosterCounts {
    total: number;
    enrolled: number;
    ready: number;
    needsNiches: number;
    pending: number;
    expired: number;
    acceptedNotEnrolled: number;
    revoked: number;
}

const SITUATION_ORDER: Record<OmsRosterSituation, number> = {
    ready: 0,
    enrolled: 0,
    needs_niches: 1,
    invite_pending: 2,
    accepted_not_enrolled: 3,
    invite_expired: 4,
    invite_revoked: 5,
};

function parseTimestamp(iso: string | null | undefined): number {
    if (!iso) return 0;
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) ? ms : 0;
}

export function buildSeasonRosterEntries(params: {
    seasonId: number;
    flowVersion?: number;
    members: ReadonlyArray<OmsMemberInfo>;
    invites: ReadonlyArray<OmsInviteDto>;
    memberNichesByUserId?: Record<string, OmsNicheChoice[]>;
    nowMs?: number;
}): { entries: OmsRosterEntry[]; counts: OmsRosterCounts } {
    const nowMs = params.nowMs ?? Date.now();
    const isV2 = params.flowVersion === 2;
    const entries: OmsRosterEntry[] = [];
    const enrolledUserIds = new Set<string>();

    const counts: OmsRosterCounts = {
        total: 0,
        enrolled: 0,
        ready: 0,
        needsNiches: 0,
        pending: 0,
        expired: 0,
        acceptedNotEnrolled: 0,
        revoked: 0,
    };

    for (const m of params.members) {
        if (enrolledUserIds.has(m.userId)) continue;
        enrolledUserIds.add(m.userId);
        const niches = params.memberNichesByUserId?.[m.userId] ?? [];
        const situation: OmsRosterSituation = isV2
            ? niches.length > 0
                ? 'ready'
                : 'needs_niches'
            : 'enrolled';

        counts.enrolled += 1;
        if (situation === 'ready') counts.ready += 1;
        if (situation === 'needs_niches') counts.needsNiches += 1;

        entries.push({
            userId: m.userId,
            displayName: m.displayName || m.name,
            username: m.username ?? null,
            memberId: m.id,
            situation,
            nichesCount: niches.length,
            primarySubNicheId: niches[0]?.subNicheId ?? null,
        });
    }

    // Keep only the newest invite per user for this season (for non-enrolled users)
    const latestInviteByUserId = new Map<string, OmsInviteDto>();
    for (const inv of params.invites) {
        if (inv.seasonId !== params.seasonId) continue;
        if (enrolledUserIds.has(inv.userId)) continue;

        const existing = latestInviteByUserId.get(inv.userId);
        if (!existing) {
            latestInviteByUserId.set(inv.userId, inv);
            continue;
        }
        const invTime = parseTimestamp(inv.createdAt);
        const existingTime = parseTimestamp(existing.createdAt);
        if (invTime > existingTime || (invTime === existingTime && inv.id > existing.id)) {
            latestInviteByUserId.set(inv.userId, inv);
        }
    }

    for (const inv of latestInviteByUserId.values()) {
        let situation: OmsRosterSituation;
        if (inv.status === 'pending') {
            const expiresMs = parseTimestamp(inv.expiresAt);
            if (expiresMs > 0 && expiresMs <= nowMs) {
                situation = 'invite_expired';
                counts.expired += 1;
            } else {
                situation = 'invite_pending';
                counts.pending += 1;
            }
        } else if (inv.status === 'accepted') {
            situation = 'accepted_not_enrolled';
            counts.acceptedNotEnrolled += 1;
        } else {
            situation = 'invite_revoked';
            counts.revoked += 1;
        }

        entries.push({
            userId: inv.userId,
            displayName: inv.userName,
            username: inv.userUsername ?? null,
            email: inv.email,
            inviteId: inv.id,
            situation,
            nichesCount: 0,
            primarySubNicheId: null,
            invitedAt: inv.createdAt,
            expiresAt: inv.expiresAt,
        });
    }

    entries.sort((a, b) => SITUATION_ORDER[a.situation] - SITUATION_ORDER[b.situation]);
    counts.total = entries.length;

    return { entries, counts };
}

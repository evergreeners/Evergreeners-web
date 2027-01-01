import { describe, expect, it } from 'vitest';
import { buildSeasonRosterEntries } from '@/lib/omsRoster';
import type { OmsInviteDto, OmsMemberInfo } from '@/lib/omsApi';

function makeMember(id: number, userId: string, name: string): OmsMemberInfo {
    return {
        id,
        seasonId: 8,
        userId,
        displayName: name,
        createdAt: '2027-01-01T10:00:00Z',
        name,
        username: userId,
        image: null,
        role: 'user',
    };
}

function makeInvite(
    id: number,
    userId: string,
    name: string,
    overrides: Partial<OmsInviteDto> = {}
): OmsInviteDto {
    return {
        id,
        userId,
        email: `${userId}@example.com`,
        seasonId: 8,
        status: 'pending',
        expiresAt: '2027-01-15T10:00:00Z',
        acceptedAt: null,
        createdAt: '2027-01-01T10:00:00Z',
        userName: name,
        userUsername: userId,
        seasonName: 'Season 1',
        ...overrides,
    };
}

describe('buildSeasonRosterEntries', () => {
    const nowMs = new Date('2027-01-05T10:00:00Z').getTime();

    it('splits enrolled v2 members into ready vs needs_niches and includes non-enrolled season invites', () => {
        const result = buildSeasonRosterEntries({
            seasonId: 8,
            flowVersion: 2,
            nowMs,
            members: [
                makeMember(1, 'alice', 'Alice'),
                makeMember(2, 'bob', 'Bob'),
            ],
            memberNichesByUserId: {
                alice: [{ focusId: 'tech_innovation', subNicheId: 'ai_ml', priority: 1 }],
            },
            invites: [
                // Alice is already enrolled — must not appear twice
                makeInvite(1, 'alice', 'Alice', { status: 'accepted' }),
                // Pending valid invite
                makeInvite(2, 'carol', 'Carol', { status: 'pending', expiresAt: '2027-01-10T00:00:00Z' }),
                // Expired pending invite
                makeInvite(3, 'dave', 'Dave', { status: 'pending', expiresAt: '2027-01-02T00:00:00Z' }),
                // Accepted invite but not yet in oms_members
                makeInvite(4, 'eve', 'Eve', { status: 'accepted' }),
                // Revoked invite
                makeInvite(5, 'frank', 'Frank', { status: 'revoked' }),
                // Other season / null season invites must be excluded
                makeInvite(6, 'grace', 'Grace', { seasonId: 99, status: 'pending' }),
                makeInvite(7, 'heidi', 'Heidi', { seasonId: null, status: 'accepted' }),
            ],
        });

        expect(result.entries.map((e) => [e.userId, e.situation])).toEqual([
            ['alice', 'ready'],
            ['bob', 'needs_niches'],
            ['carol', 'invite_pending'],
            ['eve', 'accepted_not_enrolled'],
            ['dave', 'invite_expired'],
            ['frank', 'invite_revoked'],
        ]);

        expect(result.counts).toEqual({
            total: 6,
            enrolled: 2,
            ready: 1,
            needsNiches: 1,
            pending: 1,
            expired: 1,
            acceptedNotEnrolled: 1,
            revoked: 1,
        });
    });

    it('deduplicates multiple invites for the same user to the newest invite', () => {
        const result = buildSeasonRosterEntries({
            seasonId: 8,
            flowVersion: 2,
            nowMs,
            members: [],
            invites: [
                makeInvite(10, 'zara', 'Zara', {
                    status: 'revoked',
                    createdAt: '2027-01-01T08:00:00Z',
                }),
                makeInvite(11, 'zara', 'Zara', {
                    status: 'pending',
                    createdAt: '2027-01-02T08:00:00Z',
                    expiresAt: '2027-01-20T08:00:00Z',
                }),
            ],
        });

        expect(result.entries).toHaveLength(1);
        expect(result.entries[0].inviteId).toBe(11);
        expect(result.entries[0].situation).toBe('invite_pending');
        expect(result.counts.revoked).toBe(0);
        expect(result.counts.pending).toBe(1);
    });
});

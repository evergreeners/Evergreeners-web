import { ilike, inArray, like, or } from 'drizzle-orm';
import type { db as dbInstance } from '../db/index.js';
import * as schema from '../db/schema.js';

export const OMS_MOCK_USER_ID_PREFIX = 'oms_seed_';
export const OMS_MOCK_EMAIL_SUFFIX = '@oms-test.evergreeners.dev';

export function isOmsMockUser(user: { id: string; email?: string | null }): boolean {
    if (user.id.startsWith(OMS_MOCK_USER_ID_PREFIX)) return true;
    const email = (user.email ?? '').trim().toLowerCase();
    return email.endsWith(OMS_MOCK_EMAIL_SUFFIX);
}

export interface OmsPurgeResult {
    purgedUsers: number;
    purgedSeasons: number;
}

/**
 * Idempotently purges OMS mock seed data (`oms_seed_*` / `*@oms-test.evergreeners.dev`
 * users and any OMS seasons containing those seeded mock members).
 * Safe no-op when no mock users exist — real seasons and real Evergreeners accounts
 * are never touched.
 */
export async function purgeOmsMockData(db: typeof dbInstance): Promise<OmsPurgeResult> {
    return db.transaction(async (tx) => {
        const mockUsers = await tx
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(
                or(
                    like(schema.users.id, `${OMS_MOCK_USER_ID_PREFIX}%`),
                    ilike(schema.users.email, `%${OMS_MOCK_EMAIL_SUFFIX}`)
                )
            );

        if (mockUsers.length === 0) {
            return { purgedUsers: 0, purgedSeasons: 0 };
        }

        const mockUserIds = mockUsers.map((u) => u.id);

        const mockMemberRows = await tx
            .select({ seasonId: schema.omsMembers.seasonId })
            .from(schema.omsMembers)
            .where(inArray(schema.omsMembers.userId, mockUserIds));

        const mockSeasonIds = Array.from(new Set(mockMemberRows.map((m) => m.seasonId)));

        if (mockSeasonIds.length > 0) {
            await tx
                .delete(schema.omsXpEntries)
                .where(inArray(schema.omsXpEntries.seasonId, mockSeasonIds));
            await tx
                .delete(schema.omsInvites)
                .where(inArray(schema.omsInvites.seasonId, mockSeasonIds));
            await tx
                .delete(schema.omsSeasons)
                .where(inArray(schema.omsSeasons.id, mockSeasonIds));
        }

        await tx
            .delete(schema.omsXpEntries)
            .where(inArray(schema.omsXpEntries.userId, mockUserIds));
        await tx
            .delete(schema.omsRedemptionRequests)
            .where(inArray(schema.omsRedemptionRequests.userId, mockUserIds));
        await tx
            .delete(schema.omsInvites)
            .where(inArray(schema.omsInvites.userId, mockUserIds));
        await tx
            .delete(schema.omsAdmins)
            .where(inArray(schema.omsAdmins.userId, mockUserIds));
        await tx.delete(schema.users).where(inArray(schema.users.id, mockUserIds));

        return {
            purgedUsers: mockUserIds.length,
            purgedSeasons: mockSeasonIds.length,
        };
    });
}

/**
 * Full admin reset of OMS season/test data so an admin can create a clean Season 1,
 * manually add real Evergreeners members, and lock the roster.
 * Preserves real Evergreeners user accounts, OMS admins, and the rewards catalogue.
 */
export async function resetAllOmsSeasonData(db: typeof dbInstance): Promise<OmsPurgeResult> {
    return db.transaction(async (tx) => {
        const mockUsers = await tx
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(
                or(
                    like(schema.users.id, `${OMS_MOCK_USER_ID_PREFIX}%`),
                    ilike(schema.users.email, `%${OMS_MOCK_EMAIL_SUFFIX}`)
                )
            );
        const mockUserIds = mockUsers.map((u) => u.id);

        const existingSeasons = await tx
            .select({ id: schema.omsSeasons.id })
            .from(schema.omsSeasons);

        await tx.delete(schema.omsXpEntries);
        await tx.delete(schema.omsRedemptionRequests);
        await tx.delete(schema.omsInvites);
        await tx.delete(schema.omsSeasons);

        if (mockUserIds.length > 0) {
            await tx
                .delete(schema.omsAdmins)
                .where(inArray(schema.omsAdmins.userId, mockUserIds));
            await tx.delete(schema.users).where(inArray(schema.users.id, mockUserIds));
        }

        return {
            purgedUsers: mockUserIds.length,
            purgedSeasons: existingSeasons.length,
        };
    });
}

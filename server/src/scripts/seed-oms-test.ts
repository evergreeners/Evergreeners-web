import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { generateSeasonDraw, OMS_CATEGORY_IDS } from '../lib/oms-draw.js';
import { computeFinalBattleResult } from '../lib/oms-battle.js';
import { planEpisodeXp, planScoredBattleXp } from '../lib/oms-xp.js';

const SEED_USERS = [
    { id: 'oms_seed_01', name: 'Zainab Bello', username: 'zainab', email: 'zainab@oms-test.evergreeners.dev' },
    { id: 'oms_seed_02', name: 'Tunde Adeyemi', username: 'tunde', email: 'tunde@oms-test.evergreeners.dev' },
    { id: 'oms_seed_03', name: 'Amina Yusuf', username: 'amina', email: 'amina@oms-test.evergreeners.dev' },
    { id: 'oms_seed_04', name: 'Chidi Okafor', username: 'chidi', email: 'chidi@oms-test.evergreeners.dev' },
    { id: 'oms_seed_05', name: 'Fatima Usman', username: 'fatima', email: 'fatima@oms-test.evergreeners.dev' },
    { id: 'oms_seed_06', name: 'Kelechi Eze', username: 'kelechi', email: 'kelechi@oms-test.evergreeners.dev' },
    { id: 'oms_seed_07', name: 'Mariam Danjuma', username: 'mariam', email: 'mariam@oms-test.evergreeners.dev' },
    { id: 'oms_seed_08', name: 'Ibrahim Musa', username: 'ibrahim', email: 'ibrahim@oms-test.evergreeners.dev' },
    { id: 'oms_seed_09', name: 'Sadiq Abdullahi', username: 'sadiq', email: 'sadiq@oms-test.evergreeners.dev' },
    { id: 'oms_seed_10', name: 'Ngozi Nwosu', username: 'ngozi', email: 'ngozi@oms-test.evergreeners.dev' },
];

const SAMPLE_TOPICS = [
    'Are AI coding agents making junior engineers stronger or weaker?',
    'Should African SaaS startups price in USD or local currency from day one?',
    'Is remote-first work quietly eroding mentorship and company culture?',
    'Does social media reward outrage more than nuance in public discourse?',
    'Why most productivity systems fail after week three',
    'Has algorithm-driven streaming flattened music and film culture?',
];

async function run() {
    console.log('Seeding 10 OMS test users + Season 1...');

    for (const u of SEED_USERS) {
        const now = new Date();
        await db
            .insert(schema.users)
            .values({
                id: u.id,
                name: u.name,
                username: u.username,
                email: u.email,
                emailVerified: true,
                role: 'user',
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoNothing();
    }

    // Find an existing admin user to be the 11th member alongside the 10 seeded users
    const [existingAdmin] = await db
        .select({ id: schema.users.id, name: schema.users.name })
        .from(schema.users)
        .where(eq(schema.users.role, 'admin'))
        .limit(1);

    const [existingSeason] = await db
        .select()
        .from(schema.omsSeasons)
        .where(eq(schema.omsSeasons.number, 1))
        .limit(1);

    if (existingSeason) {
        console.log(`Season 1 already exists (id=${existingSeason.id}, status=${existingSeason.status}).`);
        process.exit(0);
    }

    const [season] = await db
        .insert(schema.omsSeasons)
        .values({
            number: 1,
            name: 'Season 1',
            status: 'drawn',
            lockedAt: new Date(),
            lockedBy: existingAdmin?.id ?? null,
        })
        .returning();

    const rosterUsers = [
        ...(existingAdmin ? [{ id: existingAdmin.id, name: existingAdmin.name }] : []),
        ...SEED_USERS.slice(0, existingAdmin ? 10 : 10),
    ];

    const insertedMembers = await db
        .insert(schema.omsMembers)
        .values(
            rosterUsers.map((u) => ({
                seasonId: season.id,
                userId: u.id,
                displayName: u.name,
                addedBy: existingAdmin?.id ?? null,
            }))
        )
        .returning();

    const drawn = generateSeasonDraw(
        insertedMembers.map((m) => ({ memberId: m.id, userId: m.userId })),
        new Set<string>(),
        true
    );

    const pairings = await db
        .insert(schema.omsPairings)
        .values(
            drawn.map((d) => ({
                seasonId: season.id,
                memberAId: d.memberAId,
                memberBId: d.memberBId,
                topicPickerId: d.topicPickerId,
            }))
        )
        .returning();

    const battles = await db
        .insert(schema.omsBattles)
        .values(
            pairings.map((p, idx) => ({
                seasonId: season.id,
                pairingId: p.id,
                topic: idx < 12 ? SAMPLE_TOPICS[idx % SAMPLE_TOPICS.length] : null,
                category: idx < 12 ? OMS_CATEGORY_IDS[idx % OMS_CATEGORY_IDS.length] : null,
                topicStatus: idx < 8 ? 'approved' : idx < 12 ? 'submitted' : 'pending',
                status: 'scheduled' as const,
            }))
        )
        .returning();

    await db.insert(schema.omsJudgeAssignments).values(
        battles.flatMap((b, idx) => [
            { battleId: b.id, judgeMemberId: drawn[idx].judgeMemberIds[0] },
            { battleId: b.id, judgeMemberId: drawn[idx].judgeMemberIds[1] },
        ])
    );

    const memberById = new Map(insertedMembers.map((m) => [m.id, m]));

    // Complete the first 4 battles with realistic judge scores + XP entries
    for (let i = 0; i < Math.min(4, battles.length); i++) {
        const b = battles[i];
        const d = drawn[i];
        const s1 = { memberAScore: 82 + (i % 5), memberBScore: 76 + ((i * 3) % 7) };
        const s2 = { memberAScore: 85 - (i % 4), memberBScore: 79 + (i % 5) };

        await db.insert(schema.omsScores).values([
            {
                battleId: b.id,
                judgeMemberId: d.judgeMemberIds[0],
                memberAScore: s1.memberAScore,
                memberBScore: s1.memberBScore,
                feedback: 'Strong opening framing and concrete real-world examples.',
            },
            {
                battleId: b.id,
                judgeMemberId: d.judgeMemberIds[1],
                memberAScore: s2.memberAScore,
                memberBScore: s2.memberBScore,
                feedback: 'Great rebuttal pacing; sharp distinction between theory and practice.',
            },
        ]);

        const outcome = computeFinalBattleResult(
            [s1, s2],
            d.memberAId,
            d.memberBId
        );
        if (!outcome) continue;

        await db
            .update(schema.omsBattles)
            .set({
                status: 'completed',
                memberAAvgScore: outcome.memberAAvgScore,
                memberBAvgScore: outcome.memberBAvgScore,
                winnerMemberId: outcome.winnerMemberId,
                completedAt: new Date(),
            })
            .where(eq(schema.omsBattles.id, b.id));

        const xpDrafts = planScoredBattleXp({
            battleId: b.id,
            seasonId: season.id,
            memberAUserId: memberById.get(d.memberAId)!.userId,
            memberBUserId: memberById.get(d.memberBId)!.userId,
            memberAId: d.memberAId,
            memberBId: d.memberBId,
            winnerMemberId: outcome.winnerMemberId,
            judgeUserIds: [
                memberById.get(d.judgeMemberIds[0])!.userId,
                memberById.get(d.judgeMemberIds[1])!.userId,
            ],
        });

        await db.insert(schema.omsXpEntries).values(xpDrafts).onConflictDoNothing();
    }

    // Seed 1 finale episode
    if (insertedMembers.length >= 2) {
        const [ep] = await db
            .insert(schema.omsEpisodes)
            .values({
                seasonId: season.id,
                memberAId: insertedMembers[0].id,
                memberBId: insertedMembers[1].id,
                format: 'podcast',
                title: 'Consistency vs Intensity: Lessons from Season 1',
            })
            .returning();

        const epXp = planEpisodeXp({
            episodeId: ep.id,
            seasonId: season.id,
            userIds: [insertedMembers[0].userId, insertedMembers[1].userId],
        });
        await db.insert(schema.omsXpEntries).values(epXp).onConflictDoNothing();
    }

    console.log(`Seeded Season 1 (id=${season.id}) with ${insertedMembers.length} members and ${battles.length} battles.`);
    process.exit(0);
}

run().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
});

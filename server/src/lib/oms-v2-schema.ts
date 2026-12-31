import { sql } from 'drizzle-orm';
import type { db as dbInstance } from '../db/index.js';

/**
 * Idempotent DDL statements matching server/drizzle/0019_oms_v2_schema.sql.
 * Executed once on first OMS access so production containers started without
 * running drizzle-kit migrate still have all v2 tables, columns, and checks.
 */
export const OMS_V2_SCHEMA_SQL: ReadonlyArray<string> = [
    `ALTER TABLE "evergreeners"."oms_seasons"
        ADD COLUMN IF NOT EXISTS "flow_version" integer DEFAULT 1 NOT NULL,
        ADD COLUMN IF NOT EXISTS "stage1_ends_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "stage2_ends_at" timestamp with time zone`,

    `CREATE TABLE IF NOT EXISTS "evergreeners"."oms_member_niches" (
        "id" serial PRIMARY KEY NOT NULL,
        "season_id" integer NOT NULL REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE cascade,
        "user_id" text NOT NULL REFERENCES "evergreeners"."users"("id") ON DELETE cascade,
        "focus_id" text NOT NULL,
        "sub_niche_id" text NOT NULL,
        "priority" integer NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "oms_member_niches_season_user_priority_unique" UNIQUE("season_id", "user_id", "priority"),
        CONSTRAINT "oms_member_niches_season_user_niche_unique" UNIQUE("season_id", "user_id", "focus_id", "sub_niche_id"),
        CONSTRAINT "oms_member_niches_priority_check" CHECK ("priority" BETWEEN 1 AND 3)
    )`,

    `CREATE INDEX IF NOT EXISTS "oms_member_niches_season_niche_idx"
        ON "evergreeners"."oms_member_niches" USING btree ("season_id", "focus_id", "sub_niche_id")`,

    `ALTER TABLE "evergreeners"."oms_battles"
        ALTER COLUMN "pairing_id" DROP NOT NULL`,

    `ALTER TABLE "evergreeners"."oms_battles"
        ADD COLUMN IF NOT EXISTS "challenger_member_id" integer REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
        ADD COLUMN IF NOT EXISTS "host_member_id" integer REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
        ADD COLUMN IF NOT EXISTS "judge_member_id" integer REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
        ADD COLUMN IF NOT EXISTS "leg_number" integer DEFAULT 1 NOT NULL,
        ADD COLUMN IF NOT EXISTS "matched_focus_id" text,
        ADD COLUMN IF NOT EXISTS "matched_sub_niche_id" text,
        ADD COLUMN IF NOT EXISTS "match_tier" text,
        ADD COLUMN IF NOT EXISTS "suggested_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "verification_status" text DEFAULT 'pending' NOT NULL,
        ADD COLUMN IF NOT EXISTS "verified_by" text REFERENCES "evergreeners"."users"("id") ON DELETE set null,
        ADD COLUMN IF NOT EXISTS "verified_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "verification_note" text`,

    `CREATE INDEX IF NOT EXISTS "oms_battles_season_verification_idx"
        ON "evergreeners"."oms_battles" USING btree ("season_id", "verification_status")`,

    `DO $$
    BEGIN
        ALTER TABLE "evergreeners"."oms_battles"
            DROP CONSTRAINT IF EXISTS "oms_battles_distinct_opponents_check";
        ALTER TABLE "evergreeners"."oms_battles"
            ADD CONSTRAINT "oms_battles_distinct_opponents_check"
            CHECK ("challenger_member_id" IS NULL OR "host_member_id" IS NULL OR "challenger_member_id" <> "host_member_id");

        ALTER TABLE "evergreeners"."oms_battles"
            DROP CONSTRAINT IF EXISTS "oms_battles_judge_not_participant_check";
        ALTER TABLE "evergreeners"."oms_battles"
            ADD CONSTRAINT "oms_battles_judge_not_participant_check"
            CHECK (
                "judge_member_id" IS NULL OR (
                    ("challenger_member_id" IS NULL OR "judge_member_id" <> "challenger_member_id") AND
                    ("host_member_id" IS NULL OR "judge_member_id" <> "host_member_id")
                )
            );
    END $$`,

    `CREATE TABLE IF NOT EXISTS "evergreeners"."oms_open_sessions" (
        "id" serial PRIMARY KEY NOT NULL,
        "season_id" integer NOT NULL REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE cascade,
        "member_id" integer NOT NULL REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
        "topic" text NOT NULL,
        "focus_id" text,
        "sub_niche_id" text,
        "scheduled_at" timestamp with time zone,
        "resource_url" text,
        "status" text DEFAULT 'planned' NOT NULL,
        "verified_by" text REFERENCES "evergreeners"."users"("id") ON DELETE set null,
        "verified_at" timestamp with time zone,
        "verification_note" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "oms_open_sessions_season_member_unique" UNIQUE("season_id", "member_id")
    )`,

    `CREATE INDEX IF NOT EXISTS "oms_open_sessions_season_status_idx"
        ON "evergreeners"."oms_open_sessions" USING btree ("season_id", "status")`,

    `CREATE TABLE IF NOT EXISTS "evergreeners"."oms_open_dialogues" (
        "id" serial PRIMARY KEY NOT NULL,
        "season_id" integer NOT NULL REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE cascade,
        "title" text,
        "discussion_url" text,
        "status" text DEFAULT 'paired' NOT NULL,
        "verified_by" text REFERENCES "evergreeners"."users"("id") ON DELETE set null,
        "verified_at" timestamp with time zone,
        "verification_note" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
    )`,

    `CREATE INDEX IF NOT EXISTS "oms_open_dialogues_season_status_idx"
        ON "evergreeners"."oms_open_dialogues" USING btree ("season_id", "status")`,

    `CREATE TABLE IF NOT EXISTS "evergreeners"."oms_open_dialogue_participants" (
        "id" serial PRIMARY KEY NOT NULL,
        "dialogue_id" integer NOT NULL REFERENCES "evergreeners"."oms_open_dialogues"("id") ON DELETE cascade,
        "member_id" integer NOT NULL REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "oms_open_dialogue_participants_unique" UNIQUE("dialogue_id", "member_id")
    )`,

    `ALTER TABLE "evergreeners"."oms_xp_entries"
        ADD COLUMN IF NOT EXISTS "open_session_id" integer REFERENCES "evergreeners"."oms_open_sessions"("id") ON DELETE cascade,
        ADD COLUMN IF NOT EXISTS "open_dialogue_id" integer REFERENCES "evergreeners"."oms_open_dialogues"("id") ON DELETE cascade`,

    `DO $$
    BEGIN
        ALTER TABLE "evergreeners"."oms_xp_entries"
            DROP CONSTRAINT IF EXISTS "oms_xp_entries_single_source_check";
        ALTER TABLE "evergreeners"."oms_xp_entries"
            ADD CONSTRAINT "oms_xp_entries_single_source_check"
            CHECK (
                (
                    ("battle_id" IS NOT NULL)::int +
                    ("episode_id" IS NOT NULL)::int +
                    ("redemption_id" IS NOT NULL)::int +
                    ("open_session_id" IS NOT NULL)::int +
                    ("open_dialogue_id" IS NOT NULL)::int
                ) = 1
            );
    END $$`,

    `ALTER TABLE "evergreeners"."oms_battles"
        ADD COLUMN IF NOT EXISTS "session_url" text,
        ADD COLUMN IF NOT EXISTS "session_url_updated_at" timestamp with time zone`,

    `ALTER TABLE "evergreeners"."oms_open_sessions"
        ADD COLUMN IF NOT EXISTS "voting_opens_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "voting_closes_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "points_finalized_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "max_points_per_voter" integer DEFAULT 20 NOT NULL`,

    `CREATE TABLE IF NOT EXISTS "evergreeners"."oms_open_session_votes" (
        "id" serial PRIMARY KEY NOT NULL,
        "open_session_id" integer NOT NULL REFERENCES "evergreeners"."oms_open_sessions"("id") ON DELETE cascade,
        "voter_member_id" integer NOT NULL REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
        "points" integer NOT NULL,
        "note" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "oms_open_session_votes_session_voter_unique" UNIQUE("open_session_id", "voter_member_id"),
        CONSTRAINT "oms_open_session_votes_points_check" CHECK ("points" >= 0 AND "points" <= 20)
    )`,

    `CREATE INDEX IF NOT EXISTS "oms_open_session_votes_session_idx"
        ON "evergreeners"."oms_open_session_votes" USING btree ("open_session_id")`,

    `ALTER TABLE "evergreeners"."oms_reward_items"
        ADD COLUMN IF NOT EXISTS "position_min" integer,
        ADD COLUMN IF NOT EXISTS "position_max" integer,
        ADD COLUMN IF NOT EXISTS "position_label" text`,

    `CREATE TABLE IF NOT EXISTS "evergreeners"."oms_settings" (
        "key" text PRIMARY KEY,
        "bool_value" boolean DEFAULT false NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    )`,

    `INSERT INTO "evergreeners"."oms_settings" ("key", "bool_value")
        VALUES ('prizes_finalized', false)
        ON CONFLICT ("key") DO NOTHING`,

    `DO $$
    BEGIN
        ALTER TABLE "evergreeners"."oms_member_niches"
            DROP CONSTRAINT IF EXISTS "oms_member_niches_priority_check";
        ALTER TABLE "evergreeners"."oms_member_niches"
            ADD CONSTRAINT "oms_member_niches_priority_check"
            CHECK ("priority" BETWEEN 1 AND 50);
    END $$`,

    `ALTER TABLE "evergreeners"."oms_seasons"
        ADD COLUMN IF NOT EXISTS "is_closed_test" boolean DEFAULT false NOT NULL`,

    `ALTER TABLE "evergreeners"."oms_battles"
        ADD COLUMN IF NOT EXISTS "battle_format" text DEFAULT 'live_session' NOT NULL,
        ADD COLUMN IF NOT EXISTS "challenger_submission_url" text,
        ADD COLUMN IF NOT EXISTS "challenger_submission_note" text,
        ADD COLUMN IF NOT EXISTS "challenger_submitted_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "host_submission_url" text,
        ADD COLUMN IF NOT EXISTS "host_submission_note" text,
        ADD COLUMN IF NOT EXISTS "host_submitted_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "peer_voting_opens_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "peer_voting_closes_at" timestamp with time zone,
        ADD COLUMN IF NOT EXISTS "peer_votes_finalized_at" timestamp with time zone`,

    `DO $$
    BEGIN
        ALTER TABLE "evergreeners"."oms_battles"
            DROP CONSTRAINT IF EXISTS "oms_battles_format_check";
        ALTER TABLE "evergreeners"."oms_battles"
            ADD CONSTRAINT "oms_battles_format_check"
            CHECK ("battle_format" IN ('live_session', 'submission'));
    END $$`,

    `ALTER TABLE "evergreeners"."oms_scores"
        ALTER COLUMN "judge_member_id" DROP NOT NULL`,

    `CREATE TABLE IF NOT EXISTS "evergreeners"."oms_battle_votes" (
        "id" serial PRIMARY KEY NOT NULL,
        "battle_id" integer NOT NULL REFERENCES "evergreeners"."oms_battles"("id") ON DELETE cascade,
        "voter_member_id" integer NOT NULL REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
        "member_a_points" integer NOT NULL,
        "member_b_points" integer NOT NULL,
        "note" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "oms_battle_votes_battle_voter_unique" UNIQUE("battle_id", "voter_member_id"),
        CONSTRAINT "oms_battle_votes_points_check" CHECK (
            "member_a_points" >= 0 AND "member_a_points" <= 10 AND
            "member_b_points" >= 0 AND "member_b_points" <= 10 AND
            ("member_a_points" + "member_b_points") <= 10
        )
    )`,

    `CREATE INDEX IF NOT EXISTS "oms_battle_votes_battle_idx"
        ON "evergreeners"."oms_battle_votes" USING btree ("battle_id")`,
];

let schemaReadyPromise: Promise<void> | null = null;

export function ensureOmsV2Schema(db: typeof dbInstance): Promise<void> {
    if (!schemaReadyPromise) {
        schemaReadyPromise = (async () => {
            try {
                const checkRows = await db.execute(sql`
                    SELECT
                        EXISTS (
                            SELECT 1 FROM information_schema.columns
                            WHERE table_schema = 'evergreeners'
                              AND table_name = 'oms_seasons'
                              AND column_name = 'is_closed_test'
                        ) AS has_closed_test,
                        EXISTS (
                            SELECT 1 FROM information_schema.columns
                            WHERE table_schema = 'evergreeners'
                              AND table_name = 'oms_battles'
                              AND column_name = 'battle_format'
                        ) AS has_battle_format,
                        EXISTS (
                            SELECT 1 FROM information_schema.columns
                            WHERE table_schema = 'evergreeners'
                              AND table_name = 'oms_scores'
                              AND column_name = 'judge_member_id'
                              AND is_nullable = 'YES'
                        ) AS has_nullable_score_judge,
                        to_regclass('evergreeners.oms_open_session_votes') IS NOT NULL AS has_votes,
                        to_regclass('evergreeners.oms_battle_votes') IS NOT NULL AS has_battle_votes,
                        to_regclass('evergreeners.oms_settings') IS NOT NULL AS has_settings
                `);
                const row = (
                    checkRows as Array<{
                        has_closed_test?: boolean;
                        has_battle_format?: boolean;
                        has_nullable_score_judge?: boolean;
                        has_votes?: boolean;
                        has_battle_votes?: boolean;
                        has_settings?: boolean;
                    }>
                )?.[0];
                if (
                    row?.has_closed_test &&
                    row?.has_battle_format &&
                    row?.has_nullable_score_judge &&
                    row?.has_votes &&
                    row?.has_battle_votes &&
                    row?.has_settings
                ) {
                    return;
                }
            } catch {
                // Fall through to full idempotent DDL statements
            }

            for (const statement of OMS_V2_SCHEMA_SQL) {
                await db.execute(sql.raw(statement));
            }
        })().catch((err) => {
            console.error('[OMS] Failed to ensure v2 schema:', err);
            schemaReadyPromise = null;
            throw err;
        });
    }
    return schemaReadyPromise;
}

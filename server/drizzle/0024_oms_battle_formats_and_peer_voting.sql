-- OMS v2: Battle formats (live_session vs submission), participant submissions,
-- nullable judge_member_id on oms_scores for 2-member closed-test admin scoring,
-- and Option 1 10-XP split-budget peer battle voting.

ALTER TABLE "evergreeners"."oms_battles"
    ADD COLUMN IF NOT EXISTS "battle_format" text DEFAULT 'live_session' NOT NULL,
    ADD COLUMN IF NOT EXISTS "challenger_submission_url" text,
    ADD COLUMN IF NOT EXISTS "challenger_submission_note" text,
    ADD COLUMN IF NOT EXISTS "challenger_submitted_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "host_submission_url" text,
    ADD COLUMN IF NOT EXISTS "host_submission_note" text,
    ADD COLUMN IF NOT EXISTS "host_submitted_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "peer_voting_opens_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "peer_voting_closes_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "peer_votes_finalized_at" timestamp with time zone;

DO $$
BEGIN
    ALTER TABLE "evergreeners"."oms_battles"
        DROP CONSTRAINT IF EXISTS "oms_battles_format_check";
    ALTER TABLE "evergreeners"."oms_battles"
        ADD CONSTRAINT "oms_battles_format_check"
        CHECK ("battle_format" IN ('live_session', 'submission'));
END $$;

ALTER TABLE "evergreeners"."oms_scores"
    ALTER COLUMN "judge_member_id" DROP NOT NULL;

CREATE TABLE IF NOT EXISTS "evergreeners"."oms_battle_votes" (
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
);

CREATE INDEX IF NOT EXISTS "oms_battle_votes_battle_idx"
    ON "evergreeners"."oms_battle_votes" USING btree ("battle_id");

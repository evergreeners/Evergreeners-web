-- OMS v2 rewards, anonymous judging, 48h Open Session voting, and position-based prizes.
-- Idempotent so it can safely be applied alongside runtime oms-v2-schema.ts guards.

ALTER TABLE "evergreeners"."oms_battles"
    ADD COLUMN IF NOT EXISTS "session_url" text,
    ADD COLUMN IF NOT EXISTS "session_url_updated_at" timestamp with time zone;

ALTER TABLE "evergreeners"."oms_open_sessions"
    ADD COLUMN IF NOT EXISTS "voting_opens_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "voting_closes_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "points_finalized_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "max_points_per_voter" integer DEFAULT 20 NOT NULL;

CREATE TABLE IF NOT EXISTS "evergreeners"."oms_open_session_votes" (
    "id" serial PRIMARY KEY NOT NULL,
    "open_session_id" integer NOT NULL REFERENCES "evergreeners"."oms_open_sessions"("id") ON DELETE cascade,
    "voter_member_id" integer NOT NULL REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade,
    "points" integer NOT NULL,
    "note" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "oms_open_session_votes_session_voter_unique" UNIQUE("open_session_id", "voter_member_id"),
    CONSTRAINT "oms_open_session_votes_points_check" CHECK ("points" >= 0 AND "points" <= 20)
);

CREATE INDEX IF NOT EXISTS "oms_open_session_votes_session_idx"
    ON "evergreeners"."oms_open_session_votes" USING btree ("open_session_id");

ALTER TABLE "evergreeners"."oms_reward_items"
    ADD COLUMN IF NOT EXISTS "position_min" integer,
    ADD COLUMN IF NOT EXISTS "position_max" integer,
    ADD COLUMN IF NOT EXISTS "position_label" text;

CREATE TABLE IF NOT EXISTS "evergreeners"."oms_settings" (
    "key" text PRIMARY KEY,
    "bool_value" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

INSERT INTO "evergreeners"."oms_settings" ("key", "bool_value")
VALUES ('prizes_finalized', false)
ON CONFLICT ("key") DO NOTHING;

ALTER TABLE "evergreeners"."users" ADD COLUMN IF NOT EXISTS "is_suspended" boolean DEFAULT false NOT NULL;
ALTER TABLE "evergreeners"."users" ADD COLUMN IF NOT EXISTS "suspended_at" timestamp;
ALTER TABLE "evergreeners"."users" ADD COLUMN IF NOT EXISTS "suspended_reason" text;
ALTER TABLE "evergreeners"."users" ADD COLUMN IF NOT EXISTS "backdating_strike_month" text;
ALTER TABLE "evergreeners"."users" ADD COLUMN IF NOT EXISTS "backdating_strike_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "evergreeners"."users" ADD COLUMN IF NOT EXISTS "backdating_strikes" jsonb;

ALTER TABLE "evergreeners"."oms_seasons"
    ADD COLUMN IF NOT EXISTS "is_closed_test" boolean DEFAULT false NOT NULL;

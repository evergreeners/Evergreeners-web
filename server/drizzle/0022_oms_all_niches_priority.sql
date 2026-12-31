-- Expand OMS member niche priority check constraint to allow selecting all sub-niches.
DO $$
BEGIN
    ALTER TABLE "evergreeners"."oms_member_niches"
        DROP CONSTRAINT IF EXISTS "oms_member_niches_priority_check";
    ALTER TABLE "evergreeners"."oms_member_niches"
        ADD CONSTRAINT "oms_member_niches_priority_check"
        CHECK ("priority" BETWEEN 1 AND 50);
END $$;

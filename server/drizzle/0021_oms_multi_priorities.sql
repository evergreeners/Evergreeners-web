-- Expand OMS member niche priority limit from 3 to 10.
DO $$
BEGIN
    ALTER TABLE "evergreeners"."oms_member_niches"
        DROP CONSTRAINT IF EXISTS "oms_member_niches_priority_check";
    ALTER TABLE "evergreeners"."oms_member_niches"
        ADD CONSTRAINT "oms_member_niches_priority_check"
        CHECK ("priority" BETWEEN 1 AND 10);
END $$;

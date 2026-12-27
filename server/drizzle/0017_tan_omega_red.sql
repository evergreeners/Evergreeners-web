CREATE TABLE "evergreeners"."oms_admins" (
	"user_id" text PRIMARY KEY NOT NULL,
	"granted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_invites" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"email" text NOT NULL,
	"season_id" integer,
	"token_hash" text NOT NULL,
	"invited_by" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oms_invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_admins" ADD CONSTRAINT "oms_admins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "evergreeners"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_admins" ADD CONSTRAINT "oms_admins_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "evergreeners"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_invites" ADD CONSTRAINT "oms_invites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "evergreeners"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_invites" ADD CONSTRAINT "oms_invites_season_id_oms_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_invites" ADD CONSTRAINT "oms_invites_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "evergreeners"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oms_invites_user_idx" ON "evergreeners"."oms_invites" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oms_invites_status_idx" ON "evergreeners"."oms_invites" USING btree ("status");--> statement-breakpoint
CREATE INDEX "oms_battles_season_idx" ON "evergreeners"."oms_battles" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "oms_episodes_season_idx" ON "evergreeners"."oms_episodes" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "oms_members_user_idx" ON "evergreeners"."oms_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oms_redemption_requests_user_status_idx" ON "evergreeners"."oms_redemption_requests" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "oms_xp_entries_season_idx" ON "evergreeners"."oms_xp_entries" USING btree ("season_id");
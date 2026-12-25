CREATE TABLE "evergreeners"."oms_battles" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"pairing_id" integer NOT NULL,
	"topic" text,
	"category" text,
	"topic_status" text DEFAULT 'pending' NOT NULL,
	"topic_approved_by" integer,
	"scheduled_at" timestamp with time zone,
	"reschedule_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"forfeited_by_member_id" integer,
	"winner_member_id" integer,
	"member_a_avg_score" double precision,
	"member_b_avg_score" double precision,
	"completed_at" timestamp with time zone,
	CONSTRAINT "oms_battles_pairing_id_unique" UNIQUE("pairing_id")
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_episodes" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"member_a_id" integer NOT NULL,
	"member_b_id" integer NOT NULL,
	"format" text DEFAULT 'podcast' NOT NULL,
	"title" text NOT NULL,
	"recording_url" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_judge_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"battle_id" integer NOT NULL,
	"judge_member_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oms_judge_assignments_battle_judge_unique" UNIQUE("battle_id","judge_member_id")
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"display_name" text NOT NULL,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oms_members_season_user_unique" UNIQUE("season_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_pairings" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"member_a_id" integer NOT NULL,
	"member_b_id" integer NOT NULL,
	"topic_picker_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oms_pairings_season_pair_unique" UNIQUE("season_id","member_a_id","member_b_id"),
	CONSTRAINT "oms_pairings_canonical_check" CHECK ("evergreeners"."oms_pairings"."member_a_id" < "evergreeners"."oms_pairings"."member_b_id")
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_redemption_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"reward_id" text NOT NULL,
	"xp_cost" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_reward_items" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"category_label" text NOT NULL,
	"points_cost" integer NOT NULL,
	"availability" text DEFAULT 'available' NOT NULL,
	"image" text NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"spec" text,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_scores" (
	"id" serial PRIMARY KEY NOT NULL,
	"battle_id" integer NOT NULL,
	"judge_member_id" integer NOT NULL,
	"member_a_score" integer NOT NULL,
	"member_b_score" integer NOT NULL,
	"feedback" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oms_scores_battle_judge_unique" UNIQUE("battle_id","judge_member_id")
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_seasons" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oms_seasons_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."oms_xp_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"season_id" integer,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"battle_id" integer,
	"episode_id" integer,
	"redemption_id" integer,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oms_xp_entries_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "oms_xp_entries_single_source_check" CHECK ((
            ("evergreeners"."oms_xp_entries"."battle_id" IS NOT NULL)::int +
            ("evergreeners"."oms_xp_entries"."episode_id" IS NOT NULL)::int +
            ("evergreeners"."oms_xp_entries"."redemption_id" IS NOT NULL)::int
        ) = 1)
);
--> statement-breakpoint
CREATE TABLE "evergreeners"."wrapped_releases" (
	"year" integer PRIMARY KEY NOT NULL,
	"is_live" boolean DEFAULT false NOT NULL,
	"launched_at" timestamp,
	"email_subject" text,
	"email_body" text,
	"emailed_at" timestamp,
	"emailed_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_battles" ADD CONSTRAINT "oms_battles_season_id_oms_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_battles" ADD CONSTRAINT "oms_battles_pairing_id_oms_pairings_id_fk" FOREIGN KEY ("pairing_id") REFERENCES "evergreeners"."oms_pairings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_battles" ADD CONSTRAINT "oms_battles_topic_approved_by_oms_members_id_fk" FOREIGN KEY ("topic_approved_by") REFERENCES "evergreeners"."oms_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_battles" ADD CONSTRAINT "oms_battles_forfeited_by_member_id_oms_members_id_fk" FOREIGN KEY ("forfeited_by_member_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_battles" ADD CONSTRAINT "oms_battles_winner_member_id_oms_members_id_fk" FOREIGN KEY ("winner_member_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_episodes" ADD CONSTRAINT "oms_episodes_season_id_oms_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_episodes" ADD CONSTRAINT "oms_episodes_member_a_id_oms_members_id_fk" FOREIGN KEY ("member_a_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_episodes" ADD CONSTRAINT "oms_episodes_member_b_id_oms_members_id_fk" FOREIGN KEY ("member_b_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_judge_assignments" ADD CONSTRAINT "oms_judge_assignments_battle_id_oms_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "evergreeners"."oms_battles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_judge_assignments" ADD CONSTRAINT "oms_judge_assignments_judge_member_id_oms_members_id_fk" FOREIGN KEY ("judge_member_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_members" ADD CONSTRAINT "oms_members_season_id_oms_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_members" ADD CONSTRAINT "oms_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "evergreeners"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_members" ADD CONSTRAINT "oms_members_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "evergreeners"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_pairings" ADD CONSTRAINT "oms_pairings_season_id_oms_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_pairings" ADD CONSTRAINT "oms_pairings_member_a_id_oms_members_id_fk" FOREIGN KEY ("member_a_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_pairings" ADD CONSTRAINT "oms_pairings_member_b_id_oms_members_id_fk" FOREIGN KEY ("member_b_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_pairings" ADD CONSTRAINT "oms_pairings_topic_picker_id_oms_members_id_fk" FOREIGN KEY ("topic_picker_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_redemption_requests" ADD CONSTRAINT "oms_redemption_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "evergreeners"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_redemption_requests" ADD CONSTRAINT "oms_redemption_requests_reward_id_oms_reward_items_id_fk" FOREIGN KEY ("reward_id") REFERENCES "evergreeners"."oms_reward_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_redemption_requests" ADD CONSTRAINT "oms_redemption_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "evergreeners"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_scores" ADD CONSTRAINT "oms_scores_battle_id_oms_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "evergreeners"."oms_battles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_scores" ADD CONSTRAINT "oms_scores_judge_member_id_oms_members_id_fk" FOREIGN KEY ("judge_member_id") REFERENCES "evergreeners"."oms_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_seasons" ADD CONSTRAINT "oms_seasons_locked_by_users_id_fk" FOREIGN KEY ("locked_by") REFERENCES "evergreeners"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_xp_entries" ADD CONSTRAINT "oms_xp_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "evergreeners"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_xp_entries" ADD CONSTRAINT "oms_xp_entries_season_id_oms_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "evergreeners"."oms_seasons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_xp_entries" ADD CONSTRAINT "oms_xp_entries_battle_id_oms_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "evergreeners"."oms_battles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_xp_entries" ADD CONSTRAINT "oms_xp_entries_episode_id_oms_episodes_id_fk" FOREIGN KEY ("episode_id") REFERENCES "evergreeners"."oms_episodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evergreeners"."oms_xp_entries" ADD CONSTRAINT "oms_xp_entries_redemption_id_oms_redemption_requests_id_fk" FOREIGN KEY ("redemption_id") REFERENCES "evergreeners"."oms_redemption_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oms_xp_entries_user_idx" ON "evergreeners"."oms_xp_entries" USING btree ("user_id");
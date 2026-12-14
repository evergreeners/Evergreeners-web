CREATE TABLE "evergreeners"."wrapped_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"year" integer NOT NULL,
	"data" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"generated_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"share_slug" text,
	"shared_at" timestamp,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "wrapped_snapshots_share_slug_unique" UNIQUE("share_slug"),
	CONSTRAINT "wrapped_snapshots_user_year_unique" UNIQUE("user_id","year")
);
--> statement-breakpoint
ALTER TABLE "evergreeners"."wrapped_snapshots" ADD CONSTRAINT "wrapped_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "evergreeners"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wrapped_snapshots_year_idx" ON "evergreeners"."wrapped_snapshots" USING btree ("year");
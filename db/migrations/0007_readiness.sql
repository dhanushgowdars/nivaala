ALTER TABLE "profiles" ADD COLUMN "address_confirmed" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "evaluation_until" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "evaluation_users" ON "users" USING btree ("evaluation_until") WHERE "users"."evaluation_until" is not null;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "evaluation_has_no_account" CHECK ("users"."evaluation_until" is null or "users"."email" is null);
CREATE TYPE "public"."city" AS ENUM('Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune');--> statement-breakpoint
CREATE TYPE "public"."diet" AS ENUM('veg', 'jain', 'eggetarian', 'nonveg');--> statement-breakpoint
CREATE TABLE "evaluation_tokens" (
	"digest" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"address" text,
	"city" "city" NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"diet" "diet" NOT NULL,
	"allergens" text[] NOT NULL,
	"budget_paise" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "valid_location" CHECK ("profiles"."latitude" between -90 and 90 and "profiles"."longitude" between -180 and 180),
	CONSTRAINT "positive_budget" CHECK ("profiles"."budget_paise" > 0),
	CONSTRAINT "address_length" CHECK (length(trim("profiles"."address")) between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"digest" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"password_hash" text,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "credentials_pair" CHECK (("users"."email" is null) = ("users"."password_hash" is null)),
	CONSTRAINT "canonical_email" CHECK ("users"."email" = lower(trim("users"."email")))
);
--> statement-breakpoint
ALTER TABLE "evaluation_tokens" ADD CONSTRAINT "evaluation_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evaluation_tokens_user_id_index" ON "evaluation_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "evaluation_tokens_expires_at_index" ON "evaluation_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "sessions" USING btree ("expires_at");
ALTER TABLE "profiles" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "name_length" CHECK (length(trim("profiles"."name")) between 1 and 40);
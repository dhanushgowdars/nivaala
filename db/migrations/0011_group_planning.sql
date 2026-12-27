ALTER TABLE "group_orders" ADD COLUMN "plan" jsonb;--> statement-breakpoint
ALTER TABLE "group_people" ADD COLUMN "heat" text;--> statement-breakpoint
ALTER TABLE "group_people" ADD COLUMN "appetite" text;--> statement-breakpoint
ALTER TABLE "group_people" ADD COLUMN "proposal" jsonb;--> statement-breakpoint
ALTER TABLE "group_people" ADD COLUMN "ready" text;--> statement-breakpoint
ALTER TABLE "group_people" ADD CONSTRAINT "group_person_wishes" CHECK ("group_people"."heat" in ('hot','mild') and "group_people"."appetite" in ('light','filling'));
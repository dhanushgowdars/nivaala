CREATE TABLE "meal_plan_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"restaurant_id" text NOT NULL,
	"items" jsonb NOT NULL,
	"skipped" boolean DEFAULT false NOT NULL,
	"error" text,
	CONSTRAINT "meal_plan_parts_plan_id_position_unique" UNIQUE("plan_id","position"),
	CONSTRAINT "meal_plan_position" CHECK ("meal_plan_parts"."position" between 1 and 4)
);
--> statement-breakpoint
CREATE TABLE "meal_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"city" "city" NOT NULL,
	"people" integer NOT NULL,
	"budget_paise" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"closed" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meal_plan_limits" CHECK ("meal_plans"."people" between 1 and 20 and "meal_plans"."budget_paise" > 0 and "meal_plans"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "source_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"group_id" uuid,
	"part_id" uuid,
	"digest" text NOT NULL,
	"binding" text NOT NULL,
	"stage" integer NOT NULL,
	"version" integer NOT NULL,
	"revision" integer NOT NULL,
	"created" timestamp with time zone NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "source_approvals_group_id_unique" UNIQUE("group_id"),
	CONSTRAINT "source_approvals_part_id_unique" UNIQUE("part_id"),
	CONSTRAINT "source_approvals_digest_unique" UNIQUE("digest"),
	CONSTRAINT "source_approval_limits" CHECK ("source_approvals"."stage" in (1,2) and "source_approvals"."expires" > "source_approvals"."created" and num_nonnulls("source_approvals"."group_id", "source_approvals"."part_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_user_id_version_unique";--> statement-breakpoint
ALTER TABLE "group_orders" ADD COLUMN "authorized_paise" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "source" text DEFAULT 'cart' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "plan_part_id" uuid;--> statement-breakpoint
ALTER TABLE "meal_plan_parts" ADD CONSTRAINT "meal_plan_parts_plan_id_meal_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."meal_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plan_parts" ADD CONSTRAINT "meal_plan_parts_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plans" ADD CONSTRAINT "meal_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_approvals" ADD CONSTRAINT "source_approvals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_approvals" ADD CONSTRAINT "source_approvals_group_id_group_orders_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_approvals" ADD CONSTRAINT "source_approvals_part_id_meal_plan_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."meal_plan_parts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meal_plans_user_id_index" ON "meal_plans" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "source_approvals_user_id_index" ON "source_approvals" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_plan_part_id_meal_plan_parts_id_fk" FOREIGN KEY ("plan_part_id") REFERENCES "public"."meal_plan_parts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_cart_version" ON "orders" USING btree ("user_id","version") WHERE "orders"."source" = 'cart';--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_plan_part_id_unique" UNIQUE("plan_part_id");--> statement-breakpoint
ALTER TABLE "group_orders" ADD CONSTRAINT "group_authorized" CHECK ("group_orders"."authorized_paise" > 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_source" CHECK ("orders"."source" in ('cart','group','plan'));--> statement-breakpoint
-- A group is ordered from itself now. A copy of one that waits in a cart is taken out of it. The group keeps its food and stays locked.
DELETE FROM "cart_items" WHERE "user_id" IN (SELECT "user_id" FROM "carts" WHERE "group_id" IS NOT NULL);--> statement-breakpoint
UPDATE "carts" SET "group_id" = NULL, "cap_paise" = NULL, "version" = "version" + 1 WHERE "group_id" IS NOT NULL;

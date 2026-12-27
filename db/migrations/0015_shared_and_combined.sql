ALTER TABLE "source_approvals" DROP CONSTRAINT "source_approval_limits";--> statement-breakpoint
ALTER TABLE "group_items" ADD COLUMN "split" jsonb;--> statement-breakpoint
ALTER TABLE "group_orders" ADD COLUMN "settle" text DEFAULT 'individual' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_orders" ADD COLUMN "settle_parts" jsonb;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "budget_from" text;--> statement-breakpoint
ALTER TABLE "source_approvals" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "source_approvals" ADD CONSTRAINT "source_approvals_plan_id_meal_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."meal_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_approvals" ADD CONSTRAINT "source_approvals_plan_id_unique" UNIQUE("plan_id");--> statement-breakpoint
ALTER TABLE "group_items" ADD CONSTRAINT "group_split" CHECK ("group_items"."split" is null or "group_items"."shared");--> statement-breakpoint
ALTER TABLE "group_orders" ADD CONSTRAINT "group_settle" CHECK ("group_orders"."settle" in ('individual','equal','host','custom') and ("group_orders"."settle" = 'custom') = ("group_orders"."settle_parts" is not null));--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "budget_from" CHECK ("profiles"."budget_from" in ('start','person'));--> statement-breakpoint
ALTER TABLE "source_approvals" ADD CONSTRAINT "source_approval_limits" CHECK ("source_approvals"."stage" in (1,2) and "source_approvals"."expires" > "source_approvals"."created" and num_nonnulls("source_approvals"."group_id","source_approvals"."part_id","source_approvals"."plan_id") = 1);
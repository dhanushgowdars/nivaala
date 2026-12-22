CREATE TABLE "approvals" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"digest" text NOT NULL,
	"binding" text NOT NULL,
	"stage" integer NOT NULL,
	"version" integer NOT NULL,
	"revision" integer NOT NULL,
	"created" timestamp with time zone NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "approvals_digest_unique" UNIQUE("digest"),
	CONSTRAINT "approval_limits" CHECK ("approvals"."stage" in (1,2) and "approvals"."expires" > "approvals"."created")
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"order_id" uuid NOT NULL,
	"dish_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_paise" integer NOT NULL,
	"detail" jsonb NOT NULL,
	CONSTRAINT "order_items_order_id_dish_id_pk" PRIMARY KEY("order_id","dish_id"),
	CONSTRAINT "order_item_limits" CHECK ("order_items"."quantity" between 1 and 99 and "order_items"."unit_paise">0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"digest" text NOT NULL,
	"version" integer NOT NULL,
	"total_paise" integer NOT NULL,
	"summary" jsonb NOT NULL,
	"placed" timestamp with time zone NOT NULL,
	"observed" timestamp with time zone NOT NULL,
	"cancelled" timestamp with time zone,
	CONSTRAINT "orders_digest_unique" UNIQUE("digest"),
	CONSTRAINT "orders_user_id_version_unique" UNIQUE("user_id","version"),
	CONSTRAINT "order_limits" CHECK ("orders"."total_paise">0 and "orders"."observed">="orders"."placed" and
    ("orders"."cancelled" is null or ("orders"."cancelled"="orders"."observed" and "orders"."cancelled"<"orders"."placed"+interval '35 seconds')))
);
--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_user_id_carts_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."carts"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
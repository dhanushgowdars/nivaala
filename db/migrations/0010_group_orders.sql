CREATE TABLE "group_items" (
	"person_id" uuid NOT NULL,
	"dish_id" text NOT NULL,
	"shared" boolean NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "group_items_person_id_dish_id_shared_pk" PRIMARY KEY("person_id","dish_id","shared"),
	CONSTRAINT "group_quantity" CHECK ("group_items"."quantity" between 1 and 99)
);
--> statement-breakpoint
CREATE TABLE "group_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"title" text,
	"city" "city" NOT NULL,
	"restaurant_id" text NOT NULL,
	"budget_paise" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"invite_digest" text,
	"invite_expires" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_orders_invite_digest_unique" UNIQUE("invite_digest"),
	CONSTRAINT "group_title" CHECK (length(trim("group_orders"."title")) between 1 and 40),
	CONSTRAINT "group_limits" CHECK ("group_orders"."budget_paise" > 0 and "group_orders"."version" > 0),
	CONSTRAINT "group_status" CHECK ("group_orders"."status" in ('open','locked','ordered','cancelled')),
	CONSTRAINT "group_invite" CHECK (("group_orders"."invite_digest" is null) = ("group_orders"."invite_expires" is null))
);
--> statement-breakpoint
CREATE TABLE "group_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text,
	"diet" "diet",
	"allergens" text[] NOT NULL,
	"budget_paise" integer,
	"joined" timestamp with time zone DEFAULT now() NOT NULL,
	"removed" timestamp with time zone,
	CONSTRAINT "group_people_group_id_user_id_unique" UNIQUE("group_id","user_id"),
	CONSTRAINT "group_person_name" CHECK (length(trim("group_people"."name")) between 1 and 40),
	CONSTRAINT "group_person_budget" CHECK ("group_people"."budget_paise" > 0)
);
--> statement-breakpoint
ALTER TABLE "carts" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "group_items" ADD CONSTRAINT "group_items_person_id_group_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."group_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_items" ADD CONSTRAINT "group_items_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_orders" ADD CONSTRAINT "group_orders_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_orders" ADD CONSTRAINT "group_orders_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_people" ADD CONSTRAINT "group_people_group_id_group_orders_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_people" ADD CONSTRAINT "group_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_items_dish_id_index" ON "group_items" USING btree ("dish_id");--> statement-breakpoint
CREATE INDEX "group_orders_host_id_index" ON "group_orders" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "group_people_user_id_index" ON "group_people" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_group_id_group_orders_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_group_id_group_orders_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_group_id_unique" UNIQUE("group_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_group_id_unique" UNIQUE("group_id");
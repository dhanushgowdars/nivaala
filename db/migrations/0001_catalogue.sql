CREATE TABLE "dishes" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"name" text NOT NULL,
	"veg_type" text NOT NULL,
	"jain_friendly" boolean NOT NULL,
	"spice_level" integer NOT NULL,
	"allergens" text[] NOT NULL,
	"price_paise" integer NOT NULL,
	"prep_minutes" integer NOT NULL,
	"rating" double precision NOT NULL,
	CONSTRAINT "dish_fields" CHECK ("dishes"."id" ~ '^D[0-9]{4}$' and "dishes"."rating" between 0 and 5 and "dishes"."price_paise" > 0 and "dishes"."prep_minutes" > 0 and "dishes"."spice_level" between 0 and 5 and "dishes"."veg_type" in ('veg','egg','nonveg'))
);
--> statement-breakpoint
CREATE TABLE "restaurants" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"city" "city" NOT NULL,
	"cuisine" text NOT NULL,
	"description" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"rating" double precision NOT NULL,
	"open_hours" text NOT NULL,
	"is_open" boolean NOT NULL,
	"price_band" integer NOT NULL,
	CONSTRAINT "restaurant_fields" CHECK ("restaurants"."id" ~ '^R[0-9]{3}$' and "restaurants"."rating" between 0 and 5 and "restaurants"."lat" between -90 and 90 and "restaurants"."lng" between -180 and 180 and "restaurants"."price_band" between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_price" ON "dishes" USING btree ("restaurant_id","price_paise");--> statement-breakpoint
CREATE INDEX "restaurant_city" ON "restaurants" USING btree ("city","is_open");
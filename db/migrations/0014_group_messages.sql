CREATE TABLE "group_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "group_messages_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"group_id" uuid NOT NULL,
	"person_id" uuid,
	"name" text NOT NULL,
	"host" boolean NOT NULL,
	"text" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_messages_seq_unique" UNIQUE("seq"),
	CONSTRAINT "group_message_text" CHECK (length("group_messages"."text") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "group_messages" ADD CONSTRAINT "group_messages_group_id_group_orders_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."group_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_messages" ADD CONSTRAINT "group_messages_person_id_group_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."group_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_messages_group_id_seq_index" ON "group_messages" USING btree ("group_id","seq");--> statement-breakpoint
CREATE INDEX "group_messages_person_id_created_index" ON "group_messages" USING btree ("person_id","created");
CREATE TABLE "pix_keys" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"member_id" uuid NOT NULL,
	"kind" text,
	"key" text,
	"label" text,
	"set_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pix_keys" ADD CONSTRAINT "pix_keys_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pix_keys" ADD CONSTRAINT "pix_keys_set_by_members_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pix_keys_member_idx" ON "pix_keys" USING btree ("member_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "pix_keys_one_each" ON "pix_keys" USING btree ("member_id") WHERE "pix_keys"."key" is not null;
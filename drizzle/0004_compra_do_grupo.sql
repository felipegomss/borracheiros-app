DROP INDEX "purchase_items_unique";--> statement-breakpoint
ALTER TABLE "purchase_items" ADD COLUMN "member_id" uuid;--> statement-breakpoint
UPDATE "purchase_items" SET "member_id" = "purchases"."member_id" FROM "purchases" WHERE "purchases"."id" = "purchase_items"."purchase_id";--> statement-breakpoint
ALTER TABLE "purchase_items" ALTER COLUMN "member_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "closed_by" uuid;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_closed_by_members_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_items_person_unique" ON "purchase_items" USING btree ("purchase_id","item_id","member_id");
CREATE TABLE "sectors" (
	"name" text PRIMARY KEY NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "sector" text;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_sector_sectors_name_fk" FOREIGN KEY ("sector") REFERENCES "public"."sectors"("name") ON DELETE set null ON UPDATE cascade;
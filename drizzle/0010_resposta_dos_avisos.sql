ALTER TABLE "notice_devices" ADD COLUMN "last_status" integer;--> statement-breakpoint
ALTER TABLE "notice_devices" ADD COLUMN "last_reason" text;--> statement-breakpoint
ALTER TABLE "notice_devices" ADD COLUMN "last_at" timestamp with time zone;
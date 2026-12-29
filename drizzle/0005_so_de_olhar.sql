CREATE TABLE "loads" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_done_by_members_id_fk";
--> statement-breakpoint
DROP INDEX "meals_day_idx";--> statement-breakpoint
DROP INDEX "tasks_day_idx";--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "meals" DROP COLUMN "day";--> statement-breakpoint
ALTER TABLE "meals" DROP COLUMN "slot";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "day";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "done_at";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "done_by";
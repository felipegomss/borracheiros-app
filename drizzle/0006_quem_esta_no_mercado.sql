CREATE TABLE "purchase_people" (
	"purchase_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "purchase_people_purchase_id_member_id_pk" PRIMARY KEY("purchase_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "purchase_people" ADD CONSTRAINT "purchase_people_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."purchases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_people" ADD CONSTRAINT "purchase_people_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Quem abriu ou já marcou numa compra ainda aberta continua nela.
INSERT INTO "purchase_people" ("purchase_id", "member_id", "joined_at")
SELECT "id", "member_id", "created_at" FROM "purchases" WHERE "closed_at" IS NULL
UNION
SELECT i."purchase_id", i."member_id", min(i."created_at") FROM "purchase_items" i JOIN "purchases" p ON p."id" = i."purchase_id"
WHERE p."closed_at" IS NULL AND i."member_id" <> p."member_id" GROUP BY 1, 2;

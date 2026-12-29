ALTER TABLE "money_changes" ADD COLUMN "seq" bigserial NOT NULL;--> statement-breakpoint
CREATE FUNCTION "so_cresce"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'registro das contas não pode ser mudado nem apagado (%)', TG_TABLE_NAME;
END $$;
--> statement-breakpoint
CREATE TRIGGER "money_changes_so_cresce" BEFORE UPDATE OR DELETE ON "money_changes" FOR EACH ROW EXECUTE FUNCTION "so_cresce"();
--> statement-breakpoint
CREATE TRIGGER "expenses_nao_some" BEFORE DELETE ON "expenses" FOR EACH ROW EXECUTE FUNCTION "so_cresce"();
--> statement-breakpoint
CREATE TRIGGER "payments_nao_some" BEFORE DELETE ON "payments" FOR EACH ROW EXECUTE FUNCTION "so_cresce"();

-- Tira as duas pessoas de teste e as compras delas, criadas antes de o grupo entrar.
DELETE FROM "purchases" WHERE "member_id" IN (SELECT "id" FROM "members" WHERE "name" IN ('Teste', 'Teste Dois') AND "created_at" < '2026-12-29T15:20:00Z');--> statement-breakpoint
DELETE FROM "members" WHERE "name" IN ('Teste', 'Teste Dois') AND "created_at" < '2026-12-29T15:20:00Z';

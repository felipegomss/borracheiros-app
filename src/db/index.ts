import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { databaseUrl } from "./url.mjs";

export type Db = PostgresJsDatabase<typeof schema>;

const url = databaseUrl(process.env.DATABASE_URL || process.env.POSTGRES_URL);

/** Em produção só há banco depois que o Neon for conectado ao projeto na Vercel. */
export const hasDatabase = Boolean(url) || process.env.NODE_ENV !== "production";

// Guardado no globalThis para o hot reload não abrir uma conexão nova a cada mudança.
const store = globalThis as unknown as { __db?: Promise<Db> };

async function connect(): Promise<Db> {
  if (url) {
    // prepare: false por causa do pooler do Neon (PgBouncer em modo transação).
    return drizzle(postgres(url, { prepare: false, max: 5 }), { schema });
  }
  if (process.env.NODE_ENV !== "production") {
    const { createLocalDb } = await import("./local");
    return createLocalDb(".data/pg");
  }
  throw new Error("DATABASE_URL não definida.");
}

export function getDb(): Promise<Db> {
  store.__db ??= connect().catch((err) => {
    store.__db = undefined;
    throw err;
  });
  return store.__db;
}

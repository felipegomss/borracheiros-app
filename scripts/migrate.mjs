// Aplica as migrations no build da Vercel. Cada preview tem a sua cópia do banco
// (branch do Neon), então migra também. Um erro derruba o build e o deploy anterior
// segue no ar.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

if (!["production", "preview"].includes(process.env.VERCEL_ENV) && process.env.MIGRATE_ON_BUILD !== "1") {
  console.log(`[migrate] pulado (VERCEL_ENV=${process.env.VERCEL_ENV ?? "local"}).`);
  process.exit(0);
}

const url =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL;

if (!url) {
  console.warn("[migrate] banco ainda não conectado ao projeto; nada a aplicar.");
  process.exit(0);
}

/** Primeira carga, vinda de uma variável de ambiente pra não ficar no código. Só entra em banco vazio. */
async function seed({ items = [], events = [], meals = [] }) {
  await client.begin(async (tx) => {
    const [{ used }] = await tx`select exists(select 1 from items) or exists(select 1 from events) or exists(select 1 from meals) as used`;
    if (used) return;
    // O drizzle desliga a conversão de Date deste cliente, por isso o texto.
    const at = (i) => new Date(Date.now() + i).toISOString();
    for (const [i, name] of items.entries()) await tx`insert into items (name, created_at) values (${name}, ${at(i)})`;
    for (const [i, e] of events.entries()) await tx`insert into events (day, title, created_at) values (${e.day}, ${e.title}, ${at(i)})`;
    for (const [i, m] of meals.entries()) await tx`insert into meals (day, dish, created_at) values (${m.day ?? null}, ${m.dish}, ${at(i)})`;
    console.log(`[migrate] primeira carga: ${items.length} itens, ${events.length} na programação, ${meals.length} pratos.`);
  });
}

const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  console.log("[migrate] migrations em dia.");
  if (process.env.DADOS_INICIAIS) await seed(JSON.parse(process.env.DADOS_INICIAIS));
} catch (err) {
  console.error("[migrate] falhou:", err);
  process.exitCode = 1;
} finally {
  await client.end();
}

// Aplica as migrations no build da Vercel. A prévia tem o seu próprio banco, criado
// aqui na primeira vez. Um erro derruba o build e o deploy anterior segue no ar.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { syncGroup } from "../src/db/grupo.mjs";
import { databaseUrl, PREVIEW_DATABASE } from "../src/db/url.mjs";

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

/**
 * Dados do grupo que não podem ficar no código, vindos de uma variável de ambiente.
 * Cada `lote` entra uma vez só: o que o grupo mudar ou apagar depois não volta.
 */
async function load({ lote, items = [], events = [], meals = [], tasks = [] }) {
  await client.begin(async (tx) => {
    const [fresh] = await tx`insert into loads (id) values (${lote}) on conflict do nothing returning id`;
    if (!fresh) return;
    // O drizzle desliga a conversão de Date deste cliente, por isso o texto.
    const at = (i) => new Date(Date.now() + i).toISOString();
    for (const [i, name] of items.entries()) await tx`insert into items (name, created_at) values (${name}, ${at(i)}) on conflict do nothing`;
    for (const [i, e] of events.entries()) await tx`insert into events (day, title, created_at) values (${e.day}, ${e.title}, ${at(i)})`;
    for (const [i, dish] of meals.entries()) await tx`insert into meals (dish, created_at) values (${dish}, ${at(i)})`;
    for (const [i, title] of tasks.entries()) await tx`insert into tasks (title, created_at) values (${title}, ${at(i)})`;
    console.log(`[migrate] lote ${lote}: ${items.length} itens, ${events.length} na programação, ${meals.length} pratos, ${tasks.length} tarefas.`);
  });
}

const options = { max: 1, prepare: false, onnotice: () => {} };

async function createPreviewDatabase() {
  const main = postgres(url, options);
  try {
    const found = await main`select 1 from pg_database where datname = ${PREVIEW_DATABASE}`;
    if (found.length === 0) await main`create database ${main(PREVIEW_DATABASE)}`;
  } finally {
    await main.end();
  }
}

if (process.env.VERCEL_ENV === "preview") await createPreviewDatabase();

const client = postgres(databaseUrl(url), options);
try {
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("[migrate] migrations em dia.");
  if (process.env.GRUPO) await syncGroup(db, JSON.parse(process.env.GRUPO));
  if (process.env.DADOS_INICIAIS) await load(JSON.parse(process.env.DADOS_INICIAIS));
} catch (err) {
  console.error("[migrate] falhou:", err);
  process.exitCode = 1;
} finally {
  await client.end();
}

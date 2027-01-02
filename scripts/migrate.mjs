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
 * Conteúdo do grupo (lista, programação, cardápio, tarefas), que não pode ficar no
 * código e não se edita pelo app. Vem da variável DADOS_INICIAIS, que só o dono do
 * projeto muda: { "lote": "nome-único", "sql": ["insert ...", "update ..."] }.
 * Cada lote roda uma vez só, inteiro ou nada.
 */
async function load({ lote, sql }) {
  await client.begin(async (tx) => {
    const [fresh] = await tx`insert into loads (id) values (${lote}) on conflict do nothing returning id`;
    if (!fresh) return;
    const changed = [];
    for (const statement of sql) changed.push((await tx.unsafe(statement)).count);
    console.log(`[migrate] lote ${lote}: linhas mudadas por comando: ${changed.join(", ")}.`);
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

// Só nesta branch: olha a compra de hoje no banco principal, em transação só de leitura, sem nomes.
if (process.env.VERCEL_ENV === "preview") {
  const main = postgres(url, options);
  try {
    await main.begin("read only", async (tx) => {
      const show = (what, rows) => rows.forEach((row) => console.log(`[consulta] ${what} ${JSON.stringify(row)}`));
      show("compra", await tx`select left(id::text, 8) id, created_at, closed_at from purchases order by created_at desc limit 3`);
      show("pessoa", await tx`select left(id::text, 8) id, id::text inteiro, coalesce(nick, split_part(name, ' ', 1)) nick, left(settles_with::text, 8) par, exists (select 1 from pix_keys k where k.member_id = members.id and k.key is not null) tem_chave from members order by id`);
      show("gasto", await tx`select e.id::text id, left(e.paid_by::text, 8) pagou, left(e.created_by::text, 8) lancou, e.description, e.cents, e.split, e.turn, e.day::text, e.created_at, e.deleted_at, (select json_object_agg(left(s.member_id::text, 8), s.cents) from expense_shares s where s.expense_id = e.id) partes from expenses e order by e.created_at`);
      show("pagamento", await tx`select id::text id, left(from_id::text, 8) de, left(to_id::text, 8) pra, cents, left(created_by::text, 8) marcou, created_at, deleted_at from payments order by created_at`);
      show("mudanca", await tx`select seq, entity_id::text entity, action, left(member_id::text, 8) quem, created_at, before from money_changes order by seq`);
      show("agora", await tx`select now()`);
    });
  } finally {
    await main.end();
  }
}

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

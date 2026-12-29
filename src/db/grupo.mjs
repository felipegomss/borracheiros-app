import { sql } from "drizzle-orm";

/**
 * Deixa a lista de pessoas igual à variável GRUPO, que fica só na Vercel porque o
 * repo é público. É o único jeito de entrar gente nova. Pode rodar em todo deploy.
 *
 * - `era`: nomes antigos da mesma pessoa. Renomeia em vez de criar outra, pra não
 *   perder gastos nem compras.
 * - `esqueceu`: zera a senha criada antes de `em`. Depois disso a pessoa cria outra
 *   pelo convite, e a nova não é zerada de novo no próximo deploy.
 *
 * @typedef {{ nome: string, admin?: boolean, era?: string[] }} Pessoa
 * @param {{ transaction: Function }} db
 * @param {{ pessoas?: Pessoa[], esqueceu?: { nome: string, em: string }[] }} group
 */
export async function syncGroup(db, { pessoas = [], esqueceu = [] }) {
  await db.transaction(async (/** @type {{ execute: Function }} */ tx) => {
    for (const { nome, admin = false, era = [] } of pessoas) {
      for (const old of era) {
        await tx.execute(sql`update members set name = ${nome} where lower(name) = lower(${old})
          and not exists (select 1 from members where lower(name) = lower(${nome}))`);
      }
      await tx.execute(sql`insert into members (name) values (${nome}) on conflict do nothing`);
      await tx.execute(sql`update members set is_admin = ${admin} where lower(name) = lower(${nome})`);
    }
    for (const { nome, em } of esqueceu) {
      await tx.execute(sql`update members set password_hash = null, password_set_at = null, failed_logins = 0, locked_until = null
        where lower(name) = lower(${nome}) and password_set_at < ${em}::timestamptz`);
    }
    // Sem senha não há aparelho dentro.
    await tx.execute(sql`delete from sessions where member_id in (select id from members where password_hash is null)`);
  });
}

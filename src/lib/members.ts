import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { members, sessions } from "@/db/schema";
import { checkPassword, hashPassword, PASSWORD_MAX, PASSWORD_MIN } from "./password";

export const SESSION_DAYS = 365;
const FREE_TRIES = 5;
const LONGEST_WAIT_MIN = 15;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** O hash da senha nunca sai deste arquivo. */
const visible = {
  id: members.id,
  name: members.name,
  isAdmin: members.isAdmin,
  hasPassword: sql<boolean>`${members.passwordHash} is not null`,
};
export type Member = { id: string; name: string; isAdmin: boolean; hasPassword: boolean };

const WRONG = "Nome ou senha não batem. Confere e tenta de novo.";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const fail = (error: string) => ({ ok: false as const, error });
const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

export function listMembers(db: Db): Promise<Member[]> {
  return db.select(visible).from(members).orderBy(asc(members.name));
}

/** Acha pelo nome inteiro ou só pelo primeiro, sem ligar pra acento e maiúscula. Se der em duas pessoas, não escolhe. */
export async function findMember(db: Db, typed: string): Promise<Member | null> {
  const wanted = plain(typed);
  if (!wanted) return null;
  const all = await listMembers(db);
  const exact = all.find((m) => plain(m.name) === wanted);
  const first = all.filter((m) => plain(m.name).split(" ")[0] === wanted);
  return exact ?? (first.length === 1 ? first[0]! : null);
}

async function newSession(db: Db, memberId: string): Promise<string> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    tokenHash: hash(token),
    memberId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
  });
  return token;
}

/** Primeiro acesso, ou depois de a senha ser zerada. Quem já tem senha não é tomado por aqui. Devolve a sessão. */
export async function createPassword(db: Db, memberId: string, password: string): Promise<Result<string>> {
  if (password.length < PASSWORD_MIN) return fail(`A senha precisa de pelo menos ${PASSWORD_MIN} letras ou números.`);
  if (password.length > PASSWORD_MAX) return fail(`Usa uma senha de até ${PASSWORD_MAX} letras.`);
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const [mine] = await tx
      .update(members)
      .set({ passwordHash, passwordSetAt: new Date(), failedLogins: 0, lockedUntil: null })
      .where(and(eq(members.id, memberId), isNull(members.passwordHash)))
      .returning({ id: members.id });
    if (!mine) return fail("Esse nome já tem senha. Se for você, entra com ela.");
    await tx.delete(sessions).where(eq(sessions.memberId, memberId));
    return { ok: true as const, value: await newSession(tx as unknown as Db, memberId) };
  });
}

/** Entra com a senha. Depois de 5 erros seguidos, espera 1 minuto, depois 2, 4, até 15. Devolve a sessão. */
export function signInWith(db: Db, memberId: string, password: string): Promise<Result<string>> {
  return db.transaction(async (tx) => {
    // A linha fica presa até o fim: tentativas ao mesmo tempo entram em fila e contam todas.
    const [member] = await tx.select().from(members).where(eq(members.id, memberId)).for("update");
    if (!member?.passwordHash) return fail(WRONG);
    const wait = member.lockedUntil ? Math.ceil((member.lockedUntil.getTime() - Date.now()) / 60_000) : 0;
    if (wait > 0) return fail(`Muitas tentativas. Espera ${wait === 1 ? "1 minuto" : `${wait} minutos`} e tenta de novo.`);

    if (password.length > PASSWORD_MAX || !(await checkPassword(password, member.passwordHash))) {
      const failed = member.failedLogins + 1;
      const minutes = failed < FREE_TRIES ? 0 : Math.min(LONGEST_WAIT_MIN, 2 ** Math.min(failed - FREE_TRIES, 10));
      await tx
        .update(members)
        .set({ failedLogins: failed, lockedUntil: minutes ? new Date(Date.now() + minutes * 60_000) : null })
        .where(eq(members.id, memberId));
      return fail(WRONG);
    }
    await tx.update(members).set({ failedLogins: 0, lockedUntil: null }).where(eq(members.id, memberId));
    return { ok: true as const, value: await newSession(tx as unknown as Db, memberId) };
  });
}

/** Esqueceu a senha: apaga a senha e derruba os aparelhos. Gastos, compras e tarefas ficam como estão. */
export async function clearPassword(db: Db, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(members)
      .set({ passwordHash: null, passwordSetAt: null, failedLogins: 0, lockedUntil: null })
      .where(eq(members.id, memberId));
    await tx.delete(sessions).where(eq(sessions.memberId, memberId));
  });
}

export async function memberByToken(db: Db, token: string | undefined): Promise<Member | null> {
  if (!token) return null;
  const [row] = await db
    .select(visible)
    .from(sessions)
    .innerJoin(members, eq(members.id, sessions.memberId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date()), isNotNull(members.passwordHash)))
    .limit(1);
  return row ?? null;
}

export async function closeSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
}

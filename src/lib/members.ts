import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { members, sessions, type Member } from "@/db/schema";

export const SESSION_DAYS = 365;
const NAME_MAX = 30;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export function cleanName(raw: unknown): Result<string> {
  const name = typeof raw === "string" ? raw.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  if (name.length < 2) return { ok: false, error: "Escreve seu nome, com pelo menos 2 letras." };
  if (name.length > NAME_MAX) return { ok: false, error: `Usa um nome de até ${NAME_MAX} letras.` };
  return { ok: true, value: name };
}

export function listMembers(db: Db): Promise<Member[]> {
  return db.select().from(members).orderBy(asc(members.createdAt), asc(members.name));
}

/** Cria a pessoa. A primeira do grupo vira admin. */
export async function addMember(db: Db, rawName: unknown): Promise<Result<Member>> {
  const name = cleanName(rawName);
  if (!name.ok) return name;

  return db.transaction(async (tx) => {
    // Trava curta: duas pessoas entrando juntas não viram as duas admin.
    await tx.execute(sql`select pg_advisory_xact_lock(7001)`);
    const [someone] = await tx.select({ id: members.id }).from(members).limit(1);
    const [created] = await tx
      .insert(members)
      .values({ name: name.value, isAdmin: !someone })
      .onConflictDoNothing()
      .returning();
    if (!created) {
      return { ok: false as const, error: `Já tem alguém como ${name.value}. Se for você, toca no seu nome na lista.` };
    }
    return { ok: true as const, value: created };
  });
}

/** Abre uma sessão para o aparelho e devolve o token (só ele vai para o cookie). */
export async function openSession(db: Db, memberId: string): Promise<string | null> {
  const [member] = await db.select({ id: members.id }).from(members).where(eq(members.id, memberId)).limit(1);
  if (!member) return null;
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    tokenHash: hash(token),
    memberId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
  });
  return token;
}

export async function memberByToken(db: Db, token: string | undefined): Promise<Member | null> {
  if (!token) return null;
  const [row] = await db
    .select({ member: members })
    .from(sessions)
    .innerJoin(members, eq(members.id, sessions.memberId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row?.member ?? null;
}

export async function closeSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
}

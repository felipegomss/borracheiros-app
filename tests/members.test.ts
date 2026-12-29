import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { sessions } from "@/db/schema";
import { addMember, closeSession, listMembers, memberByToken, openSession } from "@/lib/members";

let db: Db;
beforeEach(async () => {
  db = await createLocalDb();
});

async function join(name: string) {
  const r = await addMember(db, name);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe("grupo", () => {
  it("só o primeiro a entrar vira admin", async () => {
    const all = [];
    for (const n of ["Ana", "Beto", "Caio", "Duda", "Edu", "Fabi", "Gui", "Hugo"]) all.push(await join(n));
    expect(all.map((m) => m.isAdmin)).toEqual([true, ...Array(7).fill(false)]);
    expect(await listMembers(db)).toHaveLength(8);
  });

  it("não repete nome, nem mudando maiúsculas ou espaços", async () => {
    await join("João Pedro");
    expect((await addMember(db, "  joão   pedro ")).ok).toBe(false);
    expect(await listMembers(db)).toHaveLength(1);
  });

  it("recusa nome vazio, curto, longo ou que não é texto", async () => {
    for (const bad of ["", " a ", "x".repeat(31), null, 7]) expect((await addMember(db, bad)).ok).toBe(false);
  });
});

describe("sessão", () => {
  it("reconhece o aparelho certo e guarda só o hash", async () => {
    const ana = await join("Ana");
    const beto = await join("Beto");
    const [ta, tb] = [await openSession(db, ana.id), await openSession(db, beto.id)];
    expect((await memberByToken(db, ta!))?.name).toBe("Ana");
    expect((await memberByToken(db, tb!))?.name).toBe("Beto");
    const stored = (await db.select().from(sessions)).map((s) => s.tokenHash);
    expect(stored).not.toContain(ta);
  });

  it("não aceita token inventado, vazio ou o próprio hash", async () => {
    const ana = await join("Ana");
    await openSession(db, ana.id);
    const [row] = await db.select().from(sessions);
    for (const t of [undefined, "", "qualquer", row!.tokenHash]) expect(await memberByToken(db, t)).toBeNull();
  });

  it("sair encerra só aquele aparelho", async () => {
    const ana = await join("Ana");
    const [phone, laptop] = [(await openSession(db, ana.id))!, (await openSession(db, ana.id))!];
    await closeSession(db, phone);
    expect(await memberByToken(db, phone)).toBeNull();
    expect(await memberByToken(db, laptop)).not.toBeNull();
  });

  it("sessão vencida não vale", async () => {
    const ana = await join("Ana");
    const token = (await openSession(db, ana.id))!;
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.memberId, ana.id));
    expect(await memberByToken(db, token)).toBeNull();
  });

  it("não abre sessão para quem não existe", async () => {
    expect(await openSession(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { syncGroup } from "@/db/grupo.mjs";
import { createLocalDb } from "@/db/local";
import { members, sessions } from "@/db/schema";
import {
  changePassword, clearPassword, closeSession, createPassword, findMember, listMembers, memberByToken, signInWith, type Result,
} from "@/lib/members";
import { join } from "./helpers";

let db: Db;
let ana: string, beto: string;
beforeEach(async () => {
  db = await createLocalDb();
  [ana, beto] = (await join(db, "Ana Lima", "Beto Souza")) as [string, string];
});

const token = (r: Result<string>) => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const row = async (id: string) => (await db.select().from(members).where(eq(members.id, id)))[0]!;

describe("senha", () => {
  it("cada um cria a sua e entra com ela em outro aparelho", async () => {
    const phone = token(await createPassword(db, ana, "praia1"));
    expect((await memberByToken(db, phone))?.name).toBe("Ana Lima");
    const laptop = token(await signInWith(db, ana, "praia1"));
    expect((await memberByToken(db, laptop))?.id).toBe(ana);
    expect((await signInWith(db, beto, "praia1")).ok).toBe(false);
  });

  it("acha a pessoa pelo apelido também", async () => {
    await db.update(members).set({ nick: "Aninha" }).where(eq(members.id, ana));
    expect((await findMember(db, " aninha "))?.id).toBe(ana);
    expect((await findMember(db, "Ana"))?.id).toBe(ana);
    await db.update(members).set({ nick: "Aninha" }).where(eq(members.id, beto));
    expect(await findMember(db, "aninha")).toBeNull();
  });

  it("trocar a própria senha pede a atual, mantém este aparelho e tira os outros", async () => {
    const phone = token(await createPassword(db, ana, "praia1"));
    const laptop = token(await signInWith(db, ana, "praia1"));
    const other = token(await createPassword(db, beto, "praia1"));
    expect((await changePassword(db, ana, "errada", "serra22", phone)).ok).toBe(false);
    expect((await changePassword(db, ana, "praia1", "abc", phone)).ok).toBe(false);
    expect((await changePassword(db, ana, "praia1", "serra22", phone)).ok).toBe(true);
    expect((await memberByToken(db, phone))?.id).toBe(ana);
    expect(await memberByToken(db, laptop)).toBeNull();
    expect((await memberByToken(db, other))?.id).toBe(beto);
    expect((await signInWith(db, ana, "praia1")).ok).toBe(false);
    expect((await signInWith(db, ana, "serra22")).ok).toBe(true);
  });

  it("chutar a senha atual na troca também trava", async () => {
    const phone = token(await createPassword(db, ana, "praia1"));
    for (let i = 0; i < 5; i++) await changePassword(db, ana, "chute", "serra22", phone);
    expect(await changePassword(db, ana, "praia1", "serra22", phone)).toMatchObject({ ok: false, error: expect.stringContaining("Muitas tentativas") });
  });

  it("nome que já tem senha não é tomado pelo convite", async () => {
    const phone = token(await createPassword(db, ana, "praia1"));
    expect((await createPassword(db, ana, "invasor")).ok).toBe(false);
    expect((await signInWith(db, ana, "invasor")).ok).toBe(false);
    expect(await memberByToken(db, phone)).not.toBeNull();
  });

  it("duas criações ao mesmo tempo: só uma vale", async () => {
    const both = await Promise.all([createPassword(db, ana, "primeira"), createPassword(db, ana, "segunda")]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });

  it("recusa senha curta ou enorme", async () => {
    expect((await createPassword(db, ana, "12345")).ok).toBe(false);
    expect((await createPassword(db, ana, "x".repeat(101))).ok).toBe(false);
    expect((await listMembers(db)).every((m) => !m.hasPassword)).toBe(true);
  });

  it("guarda só o hash, e ele não sai nas listas", async () => {
    await createPassword(db, ana, "praia1");
    await createPassword(db, beto, "praia1");
    const [a, b] = [await row(ana), await row(beto)];
    expect(a.passwordHash).not.toContain("praia1");
    expect(a.passwordHash).not.toBe(b.passwordHash);
    expect(JSON.stringify(await listMembers(db))).not.toContain("scrypt");
  });

  it("5 erros seguidos travam, até com a senha certa, e acertar zera a conta", async () => {
    await createPassword(db, ana, "praia1");
    for (let i = 0; i < 4; i++) await signInWith(db, ana, "errada");
    expect((await signInWith(db, ana, "praia1")).ok).toBe(true);
    for (let i = 0; i < 5; i++) await signInWith(db, ana, "errada");
    const locked = await signInWith(db, ana, "praia1");
    expect(!locked.ok && locked.error).toContain("Espera 1 minuto");
    await db.update(members).set({ lockedUntil: new Date(Date.now() - 1) }).where(eq(members.id, ana));
    expect((await signInWith(db, ana, "praia1")).ok).toBe(true);
    expect((await row(ana)).failedLogins).toBe(0);
  });

  it("zerar derruba os aparelhos só da pessoa, e ela cria outra", async () => {
    const old = token(await createPassword(db, ana, "praia1"));
    const other = token(await createPassword(db, beto, "outra1"));
    await clearPassword(db, ana);
    expect(await memberByToken(db, old)).toBeNull();
    expect(await memberByToken(db, other)).not.toBeNull();
    expect((await signInWith(db, ana, "praia1")).ok).toBe(false);
    token(await createPassword(db, ana, "novinha"));
    expect(await memberByToken(db, old)).toBeNull();
    expect((await signInWith(db, ana, "novinha")).ok).toBe(true);
  });
});

describe("nome escrito", () => {
  it("aceita inteiro ou só o primeiro, sem acento e sem maiúscula", async () => {
    await join(db, "João Vítor", "Ana Reis");
    expect((await findMember(db, "  joao   vitor "))?.name).toBe("João Vítor");
    expect((await findMember(db, "beto"))?.id).toBe(beto);
    for (const no of ["ana", "", "souza", "ninguém"]) expect(await findMember(db, no)).toBeNull();
    expect((await findMember(db, "ANA LIMA"))?.id).toBe(ana);
  });
});

describe("lista de pessoas", () => {
  const names = async () => (await listMembers(db)).map((m) => m.name);

  it("acrescenta quem falta, sem repetir, e roda de novo sem mudar nada", async () => {
    const group = { pessoas: [{ nome: "Ana Lima", admin: true }, { nome: "Beto Souza" }, { nome: "Caio Reis" }] };
    await syncGroup(db, group);
    token(await createPassword(db, ana, "praia1"));
    await syncGroup(db, group);
    expect(await names()).toEqual(["Ana Lima", "Beto Souza", "Caio Reis"]);
    expect((await listMembers(db)).map((m) => [m.isAdmin, m.hasPassword])).toEqual([[true, true], [false, false], [false, false]]);
  });

  it("renomeia a mesma pessoa em vez de criar outra", async () => {
    const [duda] = await join(db, "Duda");
    await syncGroup(db, { pessoas: [{ nome: "Eduarda Reis", era: ["duda"] }] });
    expect((await row(duda!)).name).toBe("Eduarda Reis");
    expect(await names()).toHaveLength(3);
  });

  it("zera a senha antiga de quem esqueceu, mas não a nova", async () => {
    const old = token(await createPassword(db, ana, "praia1"));
    const forgot = { esqueceu: [{ nome: "Ana Lima", em: new Date(Date.now() + 1).toISOString() }] };
    await new Promise((resolve) => setTimeout(resolve, 5));
    await syncGroup(db, forgot);
    expect(await memberByToken(db, old)).toBeNull();
    const fresh = token(await createPassword(db, ana, "novinha"));
    await syncGroup(db, forgot);
    expect(await memberByToken(db, fresh)).not.toBeNull();
  });
});

describe("sessão", () => {
  it("guarda só o hash e não aceita token inventado, vazio ou o próprio hash", async () => {
    const mine = token(await createPassword(db, ana, "praia1"));
    const [stored] = await db.select().from(sessions);
    expect(stored!.tokenHash).not.toBe(mine);
    for (const t of [undefined, "", "qualquer", stored!.tokenHash]) expect(await memberByToken(db, t)).toBeNull();
  });

  it("sair encerra só aquele aparelho", async () => {
    const phone = token(await createPassword(db, ana, "praia1"));
    const laptop = token(await signInWith(db, ana, "praia1"));
    await closeSession(db, phone);
    expect(await memberByToken(db, phone)).toBeNull();
    expect(await memberByToken(db, laptop)).not.toBeNull();
  });

  it("vencida não vale", async () => {
    const mine = token(await createPassword(db, ana, "praia1"));
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await memberByToken(db, mine)).toBeNull();
  });
});

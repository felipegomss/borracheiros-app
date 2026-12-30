import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { pixKeys } from "@/db/schema";
import { currentPix, pixChanges, savePix } from "@/lib/chaves";
import { parsePix, readablePix } from "@/lib/pix";
import { join } from "./helpers";

const read = (kind: string, typed: string) => {
  const parsed = parsePix(kind, typed);
  return parsed.ok ? parsed.value.key : null;
};

describe("chave Pix", () => {
  it("guarda no formato do Banco Central, do jeito que a pessoa digitar", () => {
    for (const typed of ["11987654321", "(11) 98765-4321", "+55 11 98765-4321", "5511987654321", "011 98765 4321"]) expect(read("celular", typed)).toBe("+5511987654321");
    expect(read("cpf", "529.982.247-25")).toBe("52998224725");
    expect(read("email", " Ana.Lima@Exemplo.com ")).toBe("ana.lima@exemplo.com");
    expect(read("aleatoria", "123E4567-E12B-12D1-A456-426655440000")).toBe("123e4567-e12b-12d1-a456-426655440000");
  });

  it("DDD 55 não perde o DDD", () => {
    expect(read("celular", "55987654321")).toBe("+5555987654321");
  });

  it("recusa o que não é chave daquele tipo", () => {
    for (const [kind, typed] of [
      ["celular", "987654321"], ["celular", "1133334444"], ["celular", "52998224725"], ["cpf", "52998224726"], ["cpf", "11111111111"],
      ["cpf", "+5511987654321"], ["email", "ana@exemplo"], ["email", "ana"], ["aleatoria", "123e4567"], ["outra", "x"], ["constructor", "x"],
    ] as const) expect(read(kind, typed), `${kind} ${typed}`).toBeNull();
  });

  it("mostra de um jeito que dá pra ler", () => {
    expect(readablePix({ kind: "celular", key: "+5511987654321" })).toBe("(11) 98765-4321");
    expect(readablePix({ kind: "cpf", key: "52998224725" })).toBe("529.982.247-25");
  });
});

describe("quem muda a chave", () => {
  let db: Db;
  let ana: string, beto: string, caio: string;
  const eu = (id: string, isAdmin = false) => ({ id, isAdmin });
  beforeEach(async () => {
    db = await createLocalDb();
    [ana, beto, caio] = (await join(db, "Ana", "Beto", "Caio")) as [string, string, string];
  });

  it("só o dono ou quem cuida do grupo, e fica registrado quem e quando, sem guardar a chave antiga", async () => {
    expect((await savePix(db, eu(ana), ana, "celular", "11987654321")).ok).toBe(true);
    expect((await savePix(db, eu(beto), ana, "email", "beto@exemplo.com")).ok).toBe(false);
    expect((await currentPix(db)).get(ana)).toEqual({ kind: "celular", key: "+5511987654321" });
    await savePix(db, eu(caio, true), ana, "cpf", "529.982.247-25");
    await savePix(db, eu(ana), ana, "email", "ana@exemplo.com");
    await savePix(db, eu(ana), ana, "email", "ANA@exemplo.com");
    expect((await pixChanges(db)).map((c) => [c.by, c.label])).toEqual([[ana, "e-mail an…@exemplo.com"], [caio, "CPF"], [ana, "celular final 4321"]]);
    expect((await pixChanges(db)).every((c) => Date.now() - c.at.getTime() < 60_000)).toBe(true);
    const saved = JSON.stringify(await db.select().from(pixKeys));
    expect(saved).not.toContain("52998224725");
    expect(saved).not.toContain("+5511987654321");
  });

  it("em branco tira a chave, e chave errada não apaga a que vale", async () => {
    await savePix(db, eu(ana), ana, "email", "ana@exemplo.com");
    expect((await savePix(db, eu(ana), ana, "email", "ana")).ok).toBe(false);
    expect((await currentPix(db)).has(ana)).toBe(true);
    await savePix(db, eu(ana), ana, "email", "  ");
    expect((await currentPix(db)).has(ana)).toBe(false);
    expect((await pixChanges(db))[0]).toMatchObject({ memberId: ana, by: ana, label: null });
  });

  it("duas mudanças ao mesmo tempo deixam uma chave só", async () => {
    await Promise.all([savePix(db, eu(ana), ana, "email", "a@exemplo.com"), savePix(db, eu(caio, true), ana, "email", "b@exemplo.com"), savePix(db, eu(beto), beto, "email", "c@exemplo.com")]);
    expect((await currentPix(db)).size).toBe(2);
    expect(await pixChanges(db)).toHaveLength(3);
  });
});

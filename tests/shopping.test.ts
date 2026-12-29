import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { items, purchaseItems, purchasePeople, purchases, sectors } from "@/db/schema";
import {
  closePurchase, currentPurchase, getSnapshot, listItems, listPurchases, openPurchase, reopenPurchase, saveOps,
} from "@/lib/shopping";
import { applyOps, bySector, enqueue, missingAmount, type Op, pickedWhen, stillMissing } from "@/lib/shopping-ops";
import { join } from "./helpers";

let db: Db;
let caio: string;
let duda: string;
let edu: string;
let agua: string;
let gelo: string;
const DAY = "2026-12-30";

const add = async (name: string, quantity: number, unit: string) => (await db.insert(items).values({ name, quantity, unit }).returning())[0]!.id;
const seen = async (purchase: string, who: string, item: string) => (await getSnapshot(db, purchase, who))!.items.find((i) => i.id === item)!;
const pick = (itemId: string, quantity: number | null): Op => ({ kind: "mark", itemId, status: "picked", quantity });
const skip = (itemId: string): Op => ({ kind: "mark", itemId, status: "skipped", quantity: 1 });
const missing = async (id: string) => (await listItems(db, DAY, edu)).find((i) => i.id === id)?.missing;

beforeEach(async () => {
  db = await createLocalDb();
  [caio, duda, edu] = (await join(db, "Caio", "Duda", "Edu")) as [string, string, string];
  agua = await add("Água", 12, "garrafa");
  gelo = await add("Gelo", 1.5, "kg");
});

describe("itens sem quantidade", () => {
  it("ficam resolvidos quando alguém pega, e dá pra dizer quanto depois", async () => {
    await db.insert(items).values([{ name: "Arroz" }, { name: "Pão" }]);
    const arroz = (await listItems(db, DAY, edu)).find((i) => i.name === "Arroz")!;
    expect(arroz.missing).toBeNull();
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, caio, [pick(arroz.id, null)]);
    expect(await missing(arroz.id)).toBe(0);
    expect((await seen(id, duda, arroz.id)).others).toEqual([{ name: "Caio", quantity: null, here: true }]);
    await saveOps(db, id, caio, [pick(arroz.id, 2)]);
    expect((await listItems(db, DAY, edu)).find((i) => i.id === arroz.id)!.last).toEqual({ day: DAY, people: ["Caio"] });
  });

  it("conta o que falta com e sem número", () => {
    expect(missingAmount(null, [])).toBeNull();
    expect(missingAmount(null, [{ quantity: 1 }])).toBe(0);
    expect(missingAmount(5, [{ quantity: 2 }])).toBe(3);
    expect(missingAmount(5, [{ quantity: 2 }, { quantity: null }])).toBe(0);
    expect(missingAmount(0.3, [{ quantity: 0.1 }, { quantity: 0.2 }])).toBe(0);
  });
});

describe("compra", () => {
  it("quem chega depois entra na mesma compra, mesmo chegando junto", async () => {
    const ids = await Promise.all([caio, duda, edu].map((who) => openPurchase(db, who, DAY)));
    expect(new Set(ids).size).toBe(1);
    expect(await currentPurchase(db, DAY, duda)).toMatchObject({ mine: true, others: expect.arrayContaining(["Caio", "Edu"]), stale: false });
    const other = await openPurchase(db, duda, DAY, true);
    expect(other).not.toBe(ids[0]);
  });

  it("cada um vê o que é seu e o que é dos outros", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, duda, [pick(agua, 8)]);
    expect(await seen(id, caio, agua)).toMatchObject({ others: [{ name: "Duda", quantity: 8, here: true }], mark: null });
    expect(await seen(id, duda, agua)).toMatchObject({ others: [], mark: { status: "picked", quantity: 8, by: null } });
    expect(stillMissing(await seen(id, caio, agua))).toBe(4);
    await saveOps(db, id, caio, [pick(agua, 4)]);
    expect(await missing(agua)).toBe(0);
    expect((await getSnapshot(db, id, edu))!.others.sort()).toEqual(["Caio", "Duda"]);
  });

  it("dois tocando no mesmo item ao mesmo tempo: os dois ficam, e devolver um não mexe no outro", async () => {
    const id = await openPurchase(db, caio, DAY);
    await Promise.all([caio, duda].map((who) => saveOps(db, id, who, [pick(gelo, 1.5)])));
    expect((await seen(id, caio, gelo))).toMatchObject({ others: [{ name: "Duda" }], mark: { status: "picked" } });
    await saveOps(db, id, caio, [{ kind: "unmark", itemId: gelo }]);
    expect(await seen(id, duda, gelo)).toMatchObject({ others: [], mark: { status: "picked", quantity: 1.5 } });
    expect(await missing(gelo)).toBe(0);
  });

  it("tirar vale pra todos na compra, e qualquer um volta atrás; a lista base não muda", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, caio, [skip(gelo)]);
    expect((await seen(id, duda, gelo)).mark).toMatchObject({ status: "skipped", by: "Caio" });
    expect(await missing(gelo)).toBe(1.5);
    await saveOps(db, id, duda, [{ kind: "unmark", itemId: gelo }]);
    expect((await seen(id, caio, gelo)).mark).toBeNull();
  });

  it("tirar atrasado não apaga o que alguém já pegou", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, duda, [pick(gelo, 1)]);
    await saveOps(db, id, caio, [skip(gelo)]);
    expect(await seen(id, caio, gelo)).toMatchObject({ others: [{ name: "Duda", quantity: 1 }], mark: null });
    await saveOps(db, id, caio, [skip(agua)]);
    await saveOps(db, id, duda, [pick(agua, 2)]);
    expect((await seen(id, caio, agua)).others).toMatchObject([{ name: "Duda", quantity: 2 }]);
  });

  it("repetir a mesma marca por causa de sinal ruim não soma duas vezes", async () => {
    const id = await openPurchase(db, caio, DAY);
    const extra: Op = { kind: "extra", id: randomUUID(), name: "Farofa", quantity: 2, unit: "pacote" };
    const ops = [pick(agua, 5), extra];
    await saveOps(db, id, caio, ops);
    await saveOps(db, id, caio, ops);
    expect(await missing(agua)).toBe(7);
    expect((await getSnapshot(db, id, caio))!.extras).toEqual([{ id: extra.id, name: "Farofa", quantity: 2, unit: "pacote", by: null }]);
    expect((await getSnapshot(db, id, duda))!.extras[0]!.by).toBe("Caio");
  });

  it("ninguém mexe no item de fora de outra pessoa", async () => {
    const id = await openPurchase(db, caio, DAY);
    const extra = randomUUID();
    await saveOps(db, id, caio, [{ kind: "extra", id: extra, name: "Farofa", quantity: 2, unit: "pacote" }]);
    await saveOps(db, id, duda, [{ kind: "extra", id: extra, name: "Outra", quantity: 9, unit: "un" }, { kind: "dropExtra", id: extra }]);
    expect((await getSnapshot(db, id, caio))!.extras[0]).toMatchObject({ name: "Farofa", quantity: 2 });
  });

  it("fechar não perde a marca que outra pessoa fez sem sinal, nem numa compra vazia", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, caio, [skip(agua)]);
    await closePurchase(db, id, caio);
    expect(await listPurchases(db, edu)).toEqual([]);
    expect(await saveOps(db, id, duda, [pick(agua, 1)])).toBe(true);
    expect((await listPurchases(db, edu))[0]).toMatchObject({ closed: true, people: ["Duda"], picked: [{ name: "Água", who: "Duda" }] });
    expect(await getSnapshot(db, id, duda)).toMatchObject({ closed: true, closedBy: "Caio" });
    expect((await getSnapshot(db, id, caio))!.closedBy).toBe("Você");
    await closePurchase(db, id, duda);
    expect((await getSnapshot(db, id, duda))!.closedBy).toBe("Caio");
  });

  it("duas compras no mesmo dia ficam separadas, e a esquecida de ontem não puxa ninguém", async () => {
    const first = await openPurchase(db, caio, DAY);
    await saveOps(db, first, caio, [pick(agua, 1), skip(gelo)]);
    await closePurchase(db, first, caio);
    const second = await openPurchase(db, duda, DAY);
    expect(second).not.toBe(first);
    await saveOps(db, second, duda, [{ kind: "extra", id: randomUUID(), name: "Isqueiro", quantity: 1, unit: "un" }]);
    expect(await seen(second, caio, agua)).toMatchObject({ others: [{ name: "você", quantity: 1, here: false }] });
    const third = await openPurchase(db, caio, "2026-12-31");
    expect(third).not.toBe(second);
    const all = await listPurchases(db, edu);
    expect(all.map((p) => [p.closed, p.picked.length, p.extras.length, p.skipped])).toEqual([[false, 0, 0, 0], [true, 0, 1, 0], [true, 1, 0, 1]]);
  });

  it("no outro dia o item volta pra lista, com a última vez que foi pego", async () => {
    const first = await openPurchase(db, caio, DAY);
    await saveOps(db, first, caio, [pick(gelo, 1.5), pick(agua, 12)]);
    await saveOps(db, first, duda, [pick(gelo, 1)]);
    await saveOps(db, first, caio, [{ kind: "unmark", itemId: agua }]);
    const next = await openPurchase(db, edu, "2026-12-31");
    expect(await seen(next, edu, gelo)).toMatchObject({ others: [], last: { day: DAY, people: ["Caio", "Duda"] } });
    expect(stillMissing(await seen(next, edu, gelo))).toBe(1.5);
    expect((await seen(next, edu, agua)).last).toBeNull();
    const list = await listItems(db, "2026-12-31", edu);
    const [water, ice] = [agua, gelo].map((id) => list.find((i) => i.id === id));
    expect([water!.last, ice!.missing]).toEqual([null, 1.5]);
    expect(["2026-12-30", "2026-12-31", "2027-01-02"].map((day) => pickedWhen(ice!.last!, day)))
      .toEqual(["Pego hoje, por Caio e Duda", "Pego ontem, por Caio e Duda", "Pego 30/12, por Caio e Duda"]);
  });

  it("sabe quem está no mercado: entrar, sair sem fechar e voltar", async () => {
    const id = await openPurchase(db, caio, DAY);
    expect(await currentPurchase(db, DAY, caio)).toEqual({ id, mine: true, others: [], stale: false });
    expect(await currentPurchase(db, DAY, duda)).toEqual({ id, mine: false, others: ["Caio"], stale: false });
    await openPurchase(db, duda, DAY);
    await saveOps(db, id, caio, [pick(agua, 1)], "out");
    expect(await currentPurchase(db, DAY, caio)).toMatchObject({ mine: false, others: ["Duda"] });
    // Marca antiga que sobe depois de sair não põe a pessoa de volta; estar com a compra na tela, sim.
    await saveOps(db, id, caio, [pick(agua, 2)]);
    expect((await currentPurchase(db, DAY, caio))!.mine).toBe(false);
    await saveOps(db, id, caio, [], "in");
    expect((await currentPurchase(db, DAY, caio))!.mine).toBe(true);
  });

  it("sem nada pego não fica registro: o último que sai fecha, e marca atrasada traz de volta", async () => {
    const id = await openPurchase(db, caio, DAY);
    await openPurchase(db, duda, DAY);
    await saveOps(db, id, caio, [skip(gelo), pick(agua, 1), { kind: "unmark", itemId: agua }], "out");
    expect((await currentPurchase(db, DAY, duda))!.id).toBe(id);
    await saveOps(db, id, duda, [], "out");
    expect(await currentPurchase(db, DAY, duda)).toBeNull();
    expect(await listPurchases(db, edu)).toEqual([]);
    expect(await closePurchase(db, id, caio)).toBe(false);
    await saveOps(db, id, caio, [pick(gelo, 1)]);
    expect(await listPurchases(db, caio)).toMatchObject([{ closed: true, people: ["você"], picked: [{ name: "Gelo", who: "você" }] }]);
  });

  it("com algo pego, o último a sair deixa a compra aberta", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, caio, [pick(agua, 1)], "out");
    expect(await currentPurchase(db, DAY, caio)).toEqual({ id, mine: false, others: [], stale: false });
    expect(await closePurchase(db, id, caio)).toBe(true);
  });

  it("compra parada há horas não leva ninguém pra lá, até alguém continuar", async () => {
    const id = await openPurchase(db, caio, DAY);
    const old = new Date(Date.now() - 4 * 3_600_000);
    await db.update(purchases).set({ createdAt: old });
    await db.update(purchasePeople).set({ joinedAt: old });
    expect((await currentPurchase(db, DAY, caio))!.stale).toBe(true);
    await saveOps(db, id, duda, [pick(agua, 1)]);
    expect((await currentPurchase(db, DAY, caio))!.stale).toBe(false);
    await db.update(purchaseItems).set({ createdAt: old });
    await openPurchase(db, caio, DAY);
    expect(await currentPurchase(db, DAY, caio)).toMatchObject({ id, stale: false });
  });

  it("mudar ou tirar da lista base não reescreve a compra guardada", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, caio, [pick(agua, 5)]);
    await saveOps(db, id, duda, [pick(agua, 1)]);
    await closePurchase(db, id, caio);
    await db.update(items).set({ name: "Água com gás", quantity: 3, unit: "caixa", archivedAt: new Date() }).where(eq(items.id, agua));
    expect((await listPurchases(db, edu))[0]!.picked[0]).toMatchObject({ name: "Água", quantity: 5, unit: "garrafa", who: "Caio" });
    await reopenPurchase(db, id, caio);
    const after = (await getSnapshot(db, id, caio))!.items.filter((i) => i.id === agua);
    expect(after).toHaveLength(1);
    expect(after[0]!.mark).toEqual({ status: "picked", quantity: 5, by: null });
  });

  it("a tela mostra na hora o mesmo que o servidor vai responder", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, duda, [pick(gelo, 1)]);
    const before = (await getSnapshot(db, id, caio))!;
    const extra = randomUUID();
    const ops: Op[] = [
      pick(agua, 3), skip(gelo), { kind: "extra", id: extra, name: "Farofa", quantity: 1, unit: "pacote" },
      pick(agua, 4), { kind: "unmark", itemId: gelo }, pick(gelo, 0.5), skip(gelo),
      { kind: "extra", id: extra, name: "Farofa", quantity: 3, unit: "pacote" },
    ];
    await saveOps(db, id, caio, ops);
    const { at, ...after } = (await getSnapshot(db, id, caio))!;
    expect(applyOps(before, ops)).toMatchObject(after);
    expect(applyOps(before, ops.reduce<Op[]>((q, op) => enqueue(q, op), []))).toMatchObject(after);
    expect(at).toBeGreaterThanOrEqual(before.at);
  });

  it("a fila guarda só a última decisão, sem mexer no que já está subindo", () => {
    const first = pick(agua, 1);
    expect(enqueue([first], pick(agua, 2))).toEqual([pick(agua, 2)]);
    expect(enqueue([first], pick(agua, 2), 1)).toEqual([first, pick(agua, 2)]);
  });
});

describe("setores", () => {
  const groups = async (id: string, who: string) => bySector((await getSnapshot(db, id, who))!.items).map((g) => [g.name, g.items.map((i) => i.name)]);

  beforeEach(async () => {
    await db.insert(sectors).values([{ name: "Padaria", position: 2 }, { name: "Bebidas", position: 1 }]);
    await db.insert(items).values([{ name: "Pão", sector: "Padaria" }, { name: "Suco", sector: "Bebidas" }, { name: "Bolo", sector: "Padaria" }]);
  });

  it("aparecem na ordem do mercado, e item sem setor fica no fim", async () => {
    const id = await openPurchase(db, caio, DAY);
    const inside = (await groups(id, caio)).map(([name, list]) => [name, [...list!].sort()]);
    expect(inside).toEqual([["Bebidas", ["Suco"]], ["Padaria", ["Bolo", "Pão"]], ["Outros", ["Gelo", "Água"]]]);
    expect(bySector(await listItems(db, DAY, caio)).map((g) => g.name)).toEqual(["Bebidas", "Padaria", "Outros"]);
  });

  it("marcar, devolver ou tirar não muda ninguém de lugar, com ou sem sinal", async () => {
    const id = await openPurchase(db, caio, DAY);
    const before = await groups(id, duda);
    const all = (await getSnapshot(db, id, caio))!.items;
    await saveOps(db, id, caio, [pick(all[0]!.id, null), skip(all[3]!.id), pick(all[2]!.id, 1)]);
    expect(await groups(id, duda)).toEqual(before);
    await saveOps(db, id, caio, [{ kind: "unmark", itemId: all[0]!.id }]);
    expect(await groups(id, duda)).toEqual(before);
    const offline = applyOps((await getSnapshot(db, id, duda))!, [pick(all[1]!.id, null)]);
    expect(bySector(offline.items).map((g) => [g.name, g.items.map((i) => i.name)])).toEqual(before);
  });

  it("sem setor nenhum, ou numa cópia velha do aparelho, a lista é corrida como antes", () => {
    expect(bySector([{ sector: null }, {}])).toEqual([{ name: null, items: [{ sector: null }, {}] }]);
    expect(bySector([])).toEqual([]);
  });

  it("mudar o nome de um setor leva os itens junto", async () => {
    await db.update(sectors).set({ name: "Pães" }).where(eq(sectors.name, "Padaria"));
    expect((await listItems(db, DAY, caio)).filter((i) => i.sector?.name === "Pães")).toHaveLength(2);
  });
});

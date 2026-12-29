import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import {
  addItem, addItems, archiveItem, closePurchase, editItem, getSnapshot, listItems, listPurchases, openPurchase, reopenPurchase, saveOps,
} from "@/lib/shopping";
import { applyOps, enqueue, missingAmount, type Op, stillMissing } from "@/lib/shopping-ops";
import { join } from "./helpers";

let db: Db;
let caio: string;
let duda: string;
let agua: string;
let gelo: string;
const DAY = "2026-12-30";

async function add(name: string, quantity: number, unit: string) {
  const r = await addItem(db, caio, { name, quantity, unit });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
const pick = (itemId: string, quantity: number): Op => ({ kind: "mark", itemId, status: "picked", quantity });
const skip = (itemId: string): Op => ({ kind: "mark", itemId, status: "skipped", quantity: 1 });
const missing = async (id: string) => (await listItems(db)).find((i) => i.id === id)?.missing;

beforeEach(async () => {
  db = await createLocalDb();
  [caio, duda] = (await join(db, "Caio", "Duda")) as [string, string];
  agua = await add("Água", 12, "garrafa");
  gelo = await add("Gelo", 1.5, "kg");
});

describe("lista base", () => {
  it("não repete item, nem mudando maiúscula, mas aceita de novo depois de tirar", async () => {
    expect((await addItem(db, duda, { name: "ÁGUA", quantity: 1, unit: "un" })).ok).toBe(false);
    expect((await editItem(db, gelo, { name: "água", quantity: 1, unit: "un" })).ok).toBe(false);
    expect((await editItem(db, agua, { name: "água", quantity: 6, unit: "garrafa" })).ok).toBe(true);
    await archiveItem(db, agua);
    expect((await addItem(db, duda, { name: "Água", quantity: 2, unit: "garrafa" })).ok).toBe(true);
  });
});

describe("itens sem quantidade", () => {
  it("várias linhas de uma vez entram na ordem, pulando o que já está na lista", async () => {
    expect(await addItems(db, caio, ["Arroz", "gelo", "Feijão"])).toBe(2);
    expect((await listItems(db)).map((i) => i.name)).toEqual(["Água", "Gelo", "Arroz", "Feijão"]);
    expect(await addItems(db, caio, ["Arroz"])).toBe(0);
  });

  it("ficam resolvidos quando alguém pega, e dá pra dizer quanto depois", async () => {
    await addItems(db, caio, ["Arroz", "Pão"]);
    const arroz = (await listItems(db)).find((i) => i.name === "Arroz")!;
    expect(arroz.missing).toBeNull();
    const [mine, hers] = [await openPurchase(db, caio, DAY), await openPurchase(db, duda, DAY)];
    await saveOps(db, mine, [{ kind: "mark", itemId: arroz.id, status: "picked", quantity: null }]);
    expect(await missing(arroz.id)).toBe(0);
    const seen = (await getSnapshot(db, hers))!.items.find((i) => i.id === arroz.id)!;
    expect(seen.others).toEqual([{ name: "Caio", quantity: null }]);
    await saveOps(db, mine, [pick(arroz.id, 2)]);
    expect((await listItems(db)).find((i) => i.id === arroz.id)!.taken).toEqual([{ name: "Caio", quantity: 2, day: DAY }]);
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
  it("puxa a lista inteira, e duas pessoas veem o que a outra pegou", async () => {
    const [mine, hers] = [await openPurchase(db, caio, DAY), await openPurchase(db, duda, DAY)];
    expect((await getSnapshot(db, mine))!.items.map((i) => i.name)).toEqual(["Água", "Gelo"]);
    await saveOps(db, hers, [pick(agua, 8)]);
    const item = (await getSnapshot(db, mine))!.items.find((i) => i.id === agua)!;
    expect(item.others).toEqual([{ name: "Duda", quantity: 8 }]);
    expect(stillMissing(item)).toBe(4);
    await saveOps(db, mine, [pick(agua, 6)]);
    expect(await missing(agua)).toBe(0);
  });

  it("tirar um item vale só pra aquela compra", async () => {
    const [mine, hers] = [await openPurchase(db, caio, DAY), await openPurchase(db, duda, DAY)];
    await saveOps(db, mine, [skip(gelo)]);
    expect((await getSnapshot(db, mine))!.items.find((i) => i.id === gelo)!.mark?.status).toBe("skipped");
    expect((await getSnapshot(db, hers))!.items.find((i) => i.id === gelo)!.mark).toBeNull();
    expect(await missing(gelo)).toBe(1.5);
  });

  it("repetir a mesma marca por causa de sinal ruim não soma duas vezes", async () => {
    const id = await openPurchase(db, caio, DAY);
    const extra: Op = { kind: "extra", id: randomUUID(), name: "Farofa", quantity: 2, unit: "pacote" };
    const ops = [pick(agua, 5), extra];
    await saveOps(db, id, ops);
    await saveOps(db, id, ops);
    expect(await missing(agua)).toBe(7);
    expect((await getSnapshot(db, id))!.extras).toEqual([{ id: extra.id, name: "Farofa", quantity: 2, unit: "pacote" }]);
  });

  it("ninguém mexe no item de fora de outra compra", async () => {
    const [mine, hers] = [await openPurchase(db, caio, DAY), await openPurchase(db, duda, DAY)];
    const id = randomUUID();
    await saveOps(db, mine, [{ kind: "extra", id, name: "Farofa", quantity: 2, unit: "pacote" }]);
    await saveOps(db, hers, [{ kind: "extra", id, name: "Outra", quantity: 9, unit: "un" }, { kind: "dropExtra", id }]);
    expect((await getSnapshot(db, mine))!.extras[0]).toMatchObject({ name: "Farofa", quantity: 2 });
  });

  it("duas compras no mesmo dia ficam separadas, e tocar duas vezes não abre duas", async () => {
    const first = await openPurchase(db, caio, DAY);
    expect(await openPurchase(db, caio, DAY)).toBe(first);
    await saveOps(db, first, [pick(agua, 1), skip(gelo)]);
    expect(await closePurchase(db, first)).toBe("closed");
    const second = await openPurchase(db, caio, DAY);
    expect(second).not.toBe(first);
    await saveOps(db, second, [{ kind: "extra", id: randomUUID(), name: "Isqueiro", quantity: 1, unit: "un" }]);
    await closePurchase(db, second);
    const all = await listPurchases(db);
    expect(all.map((p) => [p.picked.length, p.extras.length, p.skipped])).toEqual([[0, 1, 0], [1, 0, 1]]);
  });

  it("compra sem nada pego não fica guardada", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, [skip(agua)]);
    expect(await closePurchase(db, id)).toBe("discarded");
    expect(await listPurchases(db)).toEqual([]);
    expect(await saveOps(db, id, [pick(agua, 1)])).toBe(false);
    expect(await getSnapshot(db, id)).toBeNull();
  });

  it("mudar ou tirar da lista base não reescreve a compra guardada", async () => {
    const id = await openPurchase(db, caio, DAY);
    await saveOps(db, id, [pick(agua, 5)]);
    await closePurchase(db, id);
    await editItem(db, agua, { name: "Água com gás", quantity: 3, unit: "caixa" });
    await archiveItem(db, agua);
    expect((await listPurchases(db))[0]!.picked[0]).toMatchObject({ name: "Água", quantity: 5, unit: "garrafa" });
    await reopenPurchase(db, id);
    expect((await getSnapshot(db, id))!.items.find((i) => i.id === agua)!.mark).toEqual({ status: "picked", quantity: 5 });
  });

  it("a tela mostra na hora o mesmo que o servidor vai responder", async () => {
    const id = await openPurchase(db, caio, DAY);
    const before = (await getSnapshot(db, id))!;
    const extra = randomUUID();
    const ops: Op[] = [
      pick(agua, 3), skip(gelo), { kind: "extra", id: extra, name: "Farofa", quantity: 1, unit: "pacote" },
      pick(agua, 4), { kind: "unmark", itemId: gelo }, pick(gelo, 0.5),
      { kind: "extra", id: extra, name: "Farofa", quantity: 3, unit: "pacote" },
    ];
    await saveOps(db, id, ops);
    expect(applyOps(before, ops)).toEqual(await getSnapshot(db, id));
    expect(applyOps(before, ops.reduce<Op[]>((q, op) => enqueue(q, op), []))).toEqual(await getSnapshot(db, id));
  });

  it("a fila guarda só a última decisão, sem mexer no que já está subindo", () => {
    const first = pick(agua, 1);
    expect(enqueue([first], pick(agua, 2))).toEqual([pick(agua, 2)]);
    expect(enqueue([first], pick(agua, 2), 1)).toEqual([first, pick(agua, 2)]);
  });
});

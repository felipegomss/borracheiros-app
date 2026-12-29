import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { type ExpenseInput, getExpense, getMoney, nextTurn, payTransfer, removeExpense, saveExpense, undoPayment } from "@/lib/money";
import { join } from "./helpers";

let db: Db;
let ana: string;
let beto: string;
let caio: string;
const DAY = "2026-12-30";

beforeEach(async () => {
  db = await createLocalDb();
  [ana, beto, caio] = (await join(db, "Ana", "Beto", "Caio")) as [string, string, string];
});

const equal = (cents: number, paidBy: string, memberIds: string[], turn = 0): ExpenseInput =>
  ({ description: "Mercado", cents, paidBy, day: DAY, turn, split: "equal", memberIds });

async function spend(input: ExpenseInput) {
  const saved = await saveExpense(db, input.paidBy, input);
  if (!saved.ok) throw new Error(saved.error);
  return saved.value;
}
const total = async () => [...(await getMoney(db)).saldo.values()].reduce((a, b) => a + b, 0);

describe("gastos", () => {
  it("quem pagou pode ficar de fora da divisão", async () => {
    await spend(equal(5000, caio, [beto]));
    expect((await getMoney(db)).transfers).toEqual([{ from: beto, to: caio, cents: 5000 }]);
  });

  it("valores diferentes só salvam quando fecham o total", async () => {
    const input = (cents: number): ExpenseInput => ({
      description: "Jantar", cents, paidBy: caio, day: DAY, turn: 0, split: "custom",
      shares: [{ memberId: ana, cents: 6200 }, { memberId: beto, cents: 4800 }, { memberId: caio, cents: 0 }],
    });
    expect((await saveExpense(db, caio, input(15000))).ok).toBe(false);
    expect((await getMoney(db)).expenses).toEqual([]);
    const id = await spend(input(11000));
    expect((await getExpense(db, id))!.shares).toHaveLength(2);
    expect(await total()).toBe(0);
  });

  it("recusa pessoa que não é do grupo", async () => {
    expect((await saveExpense(db, caio, equal(1000, caio, ["00000000-0000-4000-8000-000000000000"]))).ok).toBe(false);
  });

  it("editar recalcula e guarda como era; apagar tira da conta", async () => {
    const id = await spend(equal(9000, caio, [ana, beto, caio]));
    await saveExpense(db, beto, equal(6000, caio, [ana, caio]), id);
    const after = (await getExpense(db, id))!;
    expect(after.history).toHaveLength(1);
    expect(after.history[0]).toMatchObject({ name: "Beto", before: { cents: 9000 } });
    expect(after.history[0]!.before.shares).toHaveLength(3);
    expect((await getMoney(db)).transfers).toEqual([{ from: ana, to: caio, cents: 3000 }]);
    await removeExpense(db, ana, id);
    expect((await getMoney(db)).transfers).toEqual([]);
    expect((await saveExpense(db, beto, equal(6000, caio, [ana, caio]), id)).ok).toBe(false);
    expect(await nextTurn(db)).toBe(1);
  });
});

describe("já paguei", () => {
  it("abate uma vez só, mesmo com toque duplo ao mesmo tempo", async () => {
    await spend(equal(5000, caio, [beto]));
    const due = { from: beto, to: caio, cents: 5000 };
    const results = await Promise.all([payTransfer(db, beto, due), payTransfer(db, caio, due)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const { transfers, payments } = await getMoney(db);
    expect(transfers).toEqual([]);
    expect(payments).toHaveLength(1);
  });

  it("não aceita valor velho nem gente de fora da transferência", async () => {
    await spend(equal(5000, caio, [beto]));
    expect((await payTransfer(db, ana, { from: beto, to: caio, cents: 5000 })).ok).toBe(false);
    await spend(equal(1000, caio, [beto]));
    expect((await payTransfer(db, beto, { from: beto, to: caio, cents: 5000 })).ok).toBe(false);
    expect((await payTransfer(db, beto, { from: beto, to: caio, cents: 6000 })).ok).toBe(true);
  });

  it("desfazer volta a dívida, e só quem participou desfaz", async () => {
    await spend(equal(5000, caio, [beto]));
    const paid = await payTransfer(db, beto, { from: beto, to: caio, cents: 5000 });
    if (!paid.ok) throw new Error(paid.error);
    expect((await undoPayment(db, ana, paid.value)).ok).toBe(false);
    expect((await undoPayment(db, caio, paid.value)).ok).toBe(true);
    expect((await undoPayment(db, caio, paid.value)).ok).toBe(true);
    expect((await getMoney(db)).transfers).toEqual([{ from: beto, to: caio, cents: 5000 }]);
  });

  it("gasto novo depois do pagamento entra na conta certa", async () => {
    await spend(equal(6000, caio, [beto, caio]));
    await payTransfer(db, beto, { from: beto, to: caio, cents: 3000 });
    await spend(equal(1000, beto, [caio]));
    expect((await getMoney(db)).transfers).toEqual([{ from: caio, to: beto, cents: 1000 }]);
    expect(await total()).toBe(0);
  });
});

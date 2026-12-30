import { inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { members } from "@/db/schema";
import { getAudit, linesOf } from "@/lib/audit";
import { announceChange, announcePayment, type Send, turnOn } from "@/lib/avisos";
import { joinBalances, walletsOf } from "@/lib/casal";
import { createPassword, listMembers } from "@/lib/members";
import { type ExpenseInput, getMoney, payTransfer, saveExpense, undoPayment } from "@/lib/money";
import { join } from "./helpers";

let db: Db;
let [ana, beto, caio, dora]: string[] = [];
let [a, b, c, d] = ["", "", "", ""];

beforeEach(async () => {
  db = await createLocalDb();
  [ana, beto, caio, dora] = await join(db, "Ana", "Beto", "Caio", "Dora");
  [a, b, c, d] = [ana!, beto!, caio!, dora!];
});

/** Ana e Beto acertam juntos, e Beto recebe os Pix. */
const marry = (receiver = b) => db.update(members).set({ settlesWith: receiver }).where(inArray(members.id, [a, b]));

async function spend(cents: number, paidBy: string, among: string[]) {
  const input: ExpenseInput = { description: "Mercado", cents, paidBy, day: "2026-12-30", turn: 0, split: "equal", memberIds: among };
  const saved = await saveExpense(db, paidBy, input);
  if (!saved.ok) throw new Error(saved.error);
}
const sum = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0);
const pay = async (by: string, from: string, to: string, cents: number) => {
  const paid = await payTransfer(db, by, { from, to, cents });
  if (!paid.ok) throw new Error(paid.error);
  return paid.value;
};

describe("acerto em casal", () => {
  it("a divisão segue por cabeça e só o acerto junta", async () => {
    await spend(40000, b, [a, b, c, d]);
    await spend(12000, c, [a, b, c, d]);
    const before = await getMoney(db);
    await marry();
    const { saldo, juntos, transfers } = await getMoney(db);
    expect(saldo).toEqual(before.saldo);
    expect(saldo.get(a)).toBe(-13000);
    expect(saldo.get(b)).toBe(27000);
    expect(juntos.get(b)).toBe(14000);
    expect(juntos.has(a)).toBe(false);
    expect([sum(saldo), sum(juntos)]).toEqual([0, 0]);
    expect(transfers).toEqual([{ from: d, to: b, cents: 13000 }, { from: c, to: b, cents: 1000 }]);
  });

  it("tanto faz qual dos dois pagou, e gasto só entre eles some na soma", async () => {
    await marry();
    await spend(40000, a, [a, b, c, d]);
    const byAna = (await getMoney(db)).transfers;
    await spend(10000, b, [a]);
    expect((await getMoney(db)).transfers).toEqual(byAna);
    expect(byAna.every((t) => t.to === b && t.cents === 10000)).toBe(true);
    await spend(40000, b, [a, b, c, d]);
    expect((await getMoney(db)).transfers.every((t) => t.to === b && t.cents === 20000)).toBe(true);
  });

  it("pagamento marcado antes de juntar continua valendo", async () => {
    await spend(40000, c, [a, b, c, d]);
    await pay(a, a, c, 10000);
    await marry();
    expect((await getMoney(db)).transfers).toEqual(expect.arrayContaining([{ from: b, to: c, cents: 10000 }, { from: d, to: c, cents: 10000 }]));
  });

  it("o que um pagou a mais antes vira crédito dos dois", async () => {
    await spend(40000, b, [a, b, c, d]);
    await spend(20000, c, [a]);
    // Sem juntar, Ana deve 300 e paga; juntos, o casal só devia 100 no fim das contas.
    const due = (await getMoney(db)).transfers.filter((t) => t.from === a);
    for (const t of due) await pay(a, a, t.to, t.cents);
    await marry();
    const { juntos } = await getMoney(db);
    expect(sum(juntos)).toBe(0);
    expect(juntos.get(b)).toBe((await getMoney(db)).saldo.get(a)! + (await getMoney(db)).saldo.get(b)!);
  });

  it("qualquer um dos dois marca, vale pros dois, e fica gravado quem foi", async () => {
    await spend(40000, c, [a, b, c, d]);
    await marry();
    const id = await pay(a, b, c, 20000);
    expect((await payTransfer(db, b, { from: b, to: c, cents: 20000 })).ok).toBe(false);
    const { payments, juntos } = await getMoney(db);
    expect(payments).toMatchObject([{ from: a, to: c, cents: 20000 }]);
    expect(juntos.get(b)).toBe(0);
    expect((await undoPayment(db, d, id)).ok).toBe(false);
    expect((await undoPayment(db, b, id)).ok).toBe(true);
    expect((await getMoney(db)).juntos.get(b)).toBe(-20000);
  });

  it("quem recebe também marca, e quem não tem nada com isso não marca", async () => {
    await spend(40000, b, [a, b, c, d]);
    await marry();
    expect((await payTransfer(db, d, { from: c, to: b, cents: 10000 })).ok).toBe(false);
    await pay(a, c, b, 10000);
    await pay(d, d, b, 10000);
    const { payments, transfers } = await getMoney(db);
    expect(payments.map((p) => p.to).sort()).toEqual([a, b].sort());
    expect(transfers).toEqual([]);
  });

  it("trocar quem recebe não muda valor nenhum", async () => {
    await spend(40000, b, [a, b, c, d]);
    await marry();
    const { transfers } = await getMoney(db);
    await marry(a);
    expect((await getMoney(db)).transfers).toEqual(transfers.map((t) => ({ ...t, to: a })));
  });

  it("sem casal nada muda", async () => {
    await spend(40000, b, [a, b, c, d]);
    const { saldo, juntos } = await getMoney(db);
    expect(juntos).toEqual(saldo);
  });

  it("quem recebe os Pix vem primeiro", async () => {
    await marry();
    const { together } = walletsOf(await listMembers(db));
    expect(together(a).map((p) => p.id)).toEqual([b, a]);
    expect(together(c).map((p) => p.id)).toEqual([c]);
  });

  it("em centenas de contas sorteadas fecha em zero e nunca pede Pix entre os dois", async () => {
    let seed = 7;
    const draw = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const all = [a, b, c, d];
    await marry();
    const { of } = walletsOf(await listMembers(db));
    for (let i = 0; i < 60; i++) {
      const among = all.filter(() => draw(3) > 0);
      if (among.length) await spend(1 + draw(90000), all[draw(4)]!, among);
      const { saldo, juntos, transfers } = await getMoney(db);
      if (transfers.length && draw(2)) {
        const t = transfers[draw(transfers.length)]!;
        await pay(t.from === b && draw(2) ? a : t.from, t.from, t.to, t.cents);
      }
      expect([sum(saldo), sum(juntos)]).toEqual([0, 0]);
      expect(juntos).toEqual(joinBalances(saldo, of));
      expect(transfers.some((t) => t.from === a || t.to === a || t.from === t.to)).toBe(false);
      // Refeito do registro, pessoa por pessoa, como na planilha.
      const byHand = new Map<string, number>();
      for (const e of (await getAudit(db)).filter((x) => x.status === "vale")) for (const l of linesOf(e.current)) byHand.set(of(l.memberId), (byHand.get(of(l.memberId)) ?? 0) + l.paid - l.owes);
      const { juntos: now } = await getMoney(db);
      for (const id of [b, c, d]) expect(byHand.get(id) ?? 0).toBe(now.get(id) ?? 0);
    }
  }, 30_000);
});

describe("avisos do casal", () => {
  let sent: string[];
  const send: Send = async (device, notice) => {
    sent.push(`${device.endpoint.split("/").at(-1)}: ${notice.title} / ${notice.body}`);
    return { status: 201 };
  };
  beforeEach(async () => {
    sent = [];
    for (const p of await listMembers(db)) {
      const session = await createPassword(db, p.id, `senha-${p.name}`);
      if (session.ok) await turnOn(db, session.value, { endpoint: `https://fcm.googleapis.com/fcm/send/${p.name}`, p256dh: "chave", auth: "segredo" });
    }
  });

  it("quem paga o casal avisa os dois", async () => {
    await spend(40000, b, [a, b, c, d]);
    await marry();
    const id = await pay(c, c, b, 10000);
    await announcePayment(db, id, send);
    expect(sent.sort()).toEqual(["Ana", "Beto"].map((n) => `${n}: Caio marcou que pagou vocês R$ 100,00 / Se não chegou, toca no pagamento em Contas pra desfazer.`));
  });

  it("se um dos dois marcou que recebeu, ninguém é avisado", async () => {
    await spend(40000, b, [a, b, c, d]);
    await marry();
    await announcePayment(db, await pay(a, c, b, 10000), send);
    expect(sent).toEqual([]);
  });

  it("quando o casal paga, só quem recebe é avisado, com o nome de quem pagou", async () => {
    await spend(40000, c, [a, b, c, d]);
    await marry();
    await announcePayment(db, await pay(a, b, c, 20000), send);
    expect(sent).toEqual(["Caio: Ana marcou que te pagou R$ 200,00 / Se não chegou, toca no pagamento em Contas pra desfazer."]);
  });

  it("desfazer avisa o outro do casal e o outro lado, menos quem desfez", async () => {
    await spend(40000, b, [a, b, c, d]);
    await marry();
    const undone = await undoPayment(db, a, await pay(c, c, b, 10000));
    await announceChange(db, undone.ok ? undone.value! : "", send);
    expect(sent.sort()).toEqual([
      "Beto: Pagamento de R$ 100,00 desfeito / Ana desmarcou o pagamento que vocês receberam.",
      "Caio: Pagamento de R$ 100,00 desfeito / Ana desmarcou o pagamento que você fez.",
    ]);
    sent = [];
    const again = await undoPayment(db, c, await pay(c, c, b, 10000));
    await announceChange(db, again.ok ? again.value! : "", send);
    expect(sent.sort()).toEqual(["Ana", "Beto"].map((n) => `${n}: Pagamento de R$ 100,00 desfeito / Caio desmarcou que pagou vocês.`));
  });
});

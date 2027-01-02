import { inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createLocalDb } from "@/db/local";
import { members } from "@/db/schema";
import { getAudit } from "@/lib/audit";
import { walletsOf } from "@/lib/casal";
import { listMembers } from "@/lib/members";
import { type ExpenseInput, getMoney, payTransfer, removeExpense, saveExpense, undoPayment } from "@/lib/money";
import { accountOf } from "@/lib/porque";
import { join } from "./helpers";

const DAY = "2026-12-30";

describe("por que esse valor", () => {
  it("abre a conta em partes, pagos e Pix, com o centavo que sobrou", async () => {
    const db = await createLocalDb();
    const [ana, beto, caio] = (await join(db, "Ana", "Beto", "Caio")) as [string, string, string];
    type Rest<T> = T extends ExpenseInput ? Omit<T, "day" | "turn"> : never;
    const spend = (input: Rest<ExpenseInput>) => saveExpense(db, input.paidBy, { day: DAY, turn: 0, ...input });
    await spend({ description: "Mercado", cents: 10000, paidBy: beto, split: "equal", memberIds: [ana, beto, caio] });
    await spend({ description: "Gelo", cents: 900, paidBy: ana, split: "custom", shares: [{ memberId: ana, cents: 400 }, { memberId: caio, cents: 500 }] });
    const gone = await spend({ description: "Engano", cents: 5000, paidBy: beto, split: "equal", memberIds: [ana] });
    if (gone.ok) await removeExpense(db, beto, gone.value.id);

    const { transfers } = await getMoney(db);
    const due = transfers.find((t) => t.from === ana)!;
    const before = accountOf(await getAudit(db), [ana]);
    expect(before.parts.map((p) => [p.description, p.cents, p.total, p.among, p.equal])).toEqual([["Mercado", before.parts[0]!.cents, 10000, 3, true], ["Gelo", 400, 900, 2, false]]);
    expect(before.paid.map((p) => [p.description, p.cents])).toEqual([["Gelo", 900]]);
    expect(before.balance).toBe(-due.cents);
    const entries = await getAudit(db);
    const shares = [ana, beto, caio].map((id) => accountOf(entries, [id]).parts[0]!);
    expect(shares.map((p) => p.cents).sort()).toEqual([3333, 3333, 3334]);
    expect(shares.filter((p) => p.extra.length).map((p) => p.cents)).toEqual([3334]);

    await payTransfer(db, ana, due);
    const after = accountOf(await getAudit(db), [ana]);
    expect(after.sent.map((p) => [p.to, p.cents])).toEqual([[beto, due.cents]]);
    expect(after.balance).toBe(0);
  });

  it("em centenas de contas sorteadas, os passos dão o Pix até o centavo", async () => {
    let seed = 11;
    const draw = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (const couple of [false, true]) {
      const db = await createLocalDb();
      const all = await join(db, "Ana", "Beto", "Caio", "Dora", "Edu");
      if (couple) await db.update(members).set({ settlesWith: all[1]! }).where(inArray(members.id, all.slice(0, 2)));
      const { together } = walletsOf(await listMembers(db));
      let seen = 0;
      for (let i = 0; i < 45; i++) {
        const among = all.filter(() => draw(3) > 0);
        if (among.length) {
          const cents = 1 + draw(90000);
          const custom = draw(3) === 0;
          const cut = draw(cents);
          const shares = among.length > 1 ? [{ memberId: among[0]!, cents: cut }, { memberId: among[1]!, cents: cents - cut }] : [{ memberId: among[0]!, cents }];
          await saveExpense(db, all[0]!, { description: "Gasto", cents, paidBy: all[draw(5)]!, day: DAY, turn: i, ...(custom ? { split: "custom", shares } : { split: "equal", memberIds: among }) } as ExpenseInput);
        }
        const money = await getMoney(db);
        const entries = await getAudit(db);
        for (const t of money.transfers) {
          const payer = accountOf(entries, together(t.from).map((p) => p.id));
          const payee = accountOf(entries, [t.to]);
          // A falta do par, quando existe, desconta do que esta pessoa recebe.
          const missing = together(t.to).reduce((s, p) => s + Math.min(0, money.saldo.get(p.id) ?? 0), 0);
          expect(payer.balance).toBe(money.juntos.get(t.from));
          expect(payee.balance).toBe(money.saldo.get(t.to));
          expect(payee.balance + missing).toBe(money.devido.get(t.to));
          const of = (key: "from" | "to") => money.transfers.filter((x) => x[key] === t[key]).reduce((s, x) => s + x.cents, 0);
          expect(of("from")).toBe(-payer.balance);
          expect(of("to")).toBe(money.devido.get(t.to));
          for (const p of payer.parts) expect(p.each.reduce((s, x) => s + x.cents, 0)).toBe(p.cents);
          seen++;
        }
        const t = money.transfers[0];
        if (t && draw(2)) await payTransfer(db, t.from, t);
        else if (money.payments[0] && draw(3) === 0) await undoPayment(db, money.payments[0].to, money.payments[0].id);
      }
      expect(seen).toBeGreaterThan(60);
    }
  }, 60_000);
});

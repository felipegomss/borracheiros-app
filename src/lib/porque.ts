import { type Entry, latestFirst, leftover } from "./audit";
import type { Cents, Share } from "./split";

type Item = { id: string; cents: Cents };

export type Account = {
  /** O que coube a estas pessoas em cada gasto. `among`: por quantos o gasto foi dividido. */
  parts: (Item & { description: string; total: Cents; paidBy: string; among: number; equal: boolean; each: Share[]; /** Quem daqui ficou com o centavo que sobrou. */ extra: string[] })[];
  /** Gastos que saíram do bolso delas. */
  paid: (Item & { description: string; by: string })[];
  /** Pix já marcados. */
  sent: (Item & { from: string; to: string })[];
  received: (Item & { from: string; to: string })[];
  totals: { parts: Cents; paid: Cents; sent: Cents; received: Cents };
  /** Positivo tem a receber, negativo tem a pagar. Sempre igual ao saldo usado no acerto. */
  balance: Cents;
};

const sum = (items: Item[]) => items.reduce((total, item) => total + item.cents, 0);

/**
 * A conta de uma pessoa, ou de um casal, aberta em passos. Sai dos mesmos registros
 * do histórico; nada é calculado à parte, só separado em grupos que somam na tela.
 */
export function accountOf(entries: Entry[], ids: string[]): Account {
  const ours = (id: string) => ids.includes(id);
  const account: Pick<Account, "parts" | "paid" | "sent" | "received"> = { parts: [], paid: [], sent: [], received: [] };
  for (const { id, current: v } of latestFirst(entries).reverse()) {
    if (v.kind === "transferencia") {
      const pix = { id, cents: v.cents, from: v.from, to: v.to };
      if (ours(v.from)) account.sent.push(pix);
      if (ours(v.to)) account.received.push(pix);
      continue;
    }
    const each = v.shares.filter((s) => ours(s.memberId)).sort((a, b) => ids.indexOf(a.memberId) - ids.indexOf(b.memberId));
    if (each.length) {
      account.parts.push({
        id, description: v.description, total: v.cents, paidBy: v.paidBy, among: v.shares.length, equal: v.split === "equal",
        each, cents: each.reduce((total, s) => total + s.cents, 0), extra: leftover(v)?.who.filter(ours) ?? [],
      });
    }
    if (ours(v.paidBy)) account.paid.push({ id, description: v.description, by: v.paidBy, cents: v.cents });
  }
  const totals = { parts: sum(account.parts), paid: sum(account.paid), sent: sum(account.sent), received: sum(account.received) };
  return { ...account, totals, balance: totals.paid + totals.sent - totals.parts - totals.received };
}

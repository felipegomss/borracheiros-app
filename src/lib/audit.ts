import { asc } from "drizzle-orm";
import type { Db } from "@/db";
import { expenses, expenseShares, moneyChanges, payments } from "@/db/schema";
import type { Day } from "./dates";
import { today } from "./dates";
import type { ExpenseRecord } from "./money";
import type { Cents, Share } from "./split";

/** Um gasto ou transferência como ficou numa das vezes em que foi gravado. */
export type Version =
  | ({ kind: "gasto" } & Omit<ExpenseRecord, "id" | "turn">)
  | { kind: "transferencia"; from: string; to: string; cents: Cents; day: Day };

export type AuditEvent = {
  key: string;
  /** O gasto ou transferência que mudou. */
  entity: string;
  at: Date;
  by: string;
  action: "lançou" | "mudou" | "apagou";
  before: Version | null;
  after: Version | null;
};

/** `number` segue a ordem em que foram lançados e nunca muda. */
export type Entry = { id: string; number: number; status: "vale" | "apagado"; current: Version; events: AuditEvent[] };

const expenseVersion = (e: Omit<ExpenseRecord, "id">): Version => ({
  kind: "gasto", description: e.description, cents: e.cents, paidBy: e.paidBy, split: e.split, day: e.day, shares: e.shares,
});

/**
 * Tudo o que já aconteceu com o dinheiro, inclusive o que foi mudado ou apagado.
 * Nada aqui é suposto: o lançamento está no próprio registro, e cada mudança
 * guardou como era antes. O "depois" de uma mudança é o "antes" da seguinte.
 */
export async function getAudit(db: Db): Promise<Entry[]> {
  const [spent, shares, paid, changes] = await Promise.all([
    db.select().from(expenses),
    db.select().from(expenseShares).orderBy(asc(expenseShares.memberId)),
    db.select().from(payments),
    db.select().from(moneyChanges).orderBy(asc(moneyChanges.seq)),
  ]);
  const entry = (row: { id: string; createdAt: Date; createdBy: string; deletedAt: Date | null }, current: Version, read: (before: unknown) => Version) => {
    const own = changes.filter((c) => c.entityId === row.id);
    const versions = [...own.map((c) => read(c.before)), current];
    const events: AuditEvent[] = [
      { key: row.id, entity: row.id, at: row.createdAt, by: row.createdBy, action: "lançou", before: null, after: versions[0]! },
      ...own.map((c, i) => ({
        key: c.id, entity: row.id, at: c.createdAt, by: c.memberId, before: versions[i]!,
        ...(c.action === "delete" ? { action: "apagou" as const, after: null } : { action: "mudou" as const, after: versions[i + 1]! }),
      })),
    ];
    return { id: row.id, createdAt: row.createdAt, status: row.deletedAt ? ("apagado" as const) : ("vale" as const), current, events };
  };

  return [
    ...spent.map((row) => {
      const own: Share[] = shares.filter((s) => s.expenseId === row.id).map(({ memberId, cents }) => ({ memberId, cents }));
      return entry(row, expenseVersion({ ...row, shares: own }), (before) => expenseVersion(before as ExpenseRecord));
    }),
    ...paid.map((row) => {
      const version: Version = { kind: "transferencia", from: row.fromId, to: row.toId, cents: row.cents, day: today(row.createdAt) };
      return entry(row, version, () => version);
    }),
  ]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
    .map(({ id, status, current, events }, i) => ({ id, number: i + 1, status, current, events }));
}

/** O que está valendo, do dia mais novo pro mais antigo. No mesmo dia, o último lançado vem primeiro. */
export const latestFirst = (entries: Entry[]): Entry[] =>
  entries.filter((e) => e.status === "vale").sort((a, b) => (a.current.day < b.current.day ? 1 : a.current.day > b.current.day ? -1 : b.number - a.number));

export type Line = { memberId: string; paid: Cents; owes: Cents };

/** O que um registro faz com cada pessoa: quanto pagou e quanto deve. O efeito no saldo é um menos o outro. */
export function linesOf(version: Version): Line[] {
  if (version.kind === "transferencia") {
    return [{ memberId: version.from, paid: version.cents, owes: 0 }, { memberId: version.to, paid: 0, owes: version.cents }];
  }
  const { paidBy, cents, shares } = version;
  return [
    { memberId: paidBy, paid: cents, owes: shares.find((s) => s.memberId === paidBy)?.cents ?? 0 },
    ...shares.filter((s) => s.memberId !== paidBy).map((s) => ({ memberId: s.memberId, paid: 0, owes: s.cents })),
  ];
}

export type StatementLine = { entry: Entry; paid: Cents; owes: Cents; balance: Cents };

/** Linha a linha, do primeiro ao último, só com o que está valendo. O último `balance` é o saldo da pessoa. */
export function statement(entries: Entry[], memberId: string): StatementLine[] {
  let balance = 0;
  return entries.filter((e) => e.status === "vale").flatMap((entry) => {
    const line = linesOf(entry.current).find((l) => l.memberId === memberId);
    if (!line) return [];
    balance += line.paid - line.owes;
    return [{ entry, paid: line.paid, owes: line.owes, balance }];
  });
}

/** Quem ficou com o centavo que sobrou da divisão igual. */
export function leftover(version: Version): { base: Cents; extra: Cents; who: string[] } | null {
  if (version.kind !== "gasto" || version.split !== "equal") return null;
  const base = Math.floor(version.cents / version.shares.length);
  return { base, extra: version.cents - base * version.shares.length, who: version.shares.filter((s) => s.cents > base).map((s) => s.memberId) };
}

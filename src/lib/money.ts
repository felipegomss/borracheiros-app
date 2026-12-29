import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { expenses, expenseShares, members, moneyChanges, payments } from "@/db/schema";
import type { Day } from "./dates";
import type { Result } from "./members";
import { assertExpense, balances, type Cents, settle, type Share, SplitError, splitEqually, type Transfer } from "./split";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type ExpenseRecord = {
  id: string;
  description: string;
  cents: Cents;
  paidBy: string;
  split: "equal" | "custom";
  turn: number;
  day: Day;
  shares: Share[];
};

export type ExpenseInput = {
  description: string;
  cents: Cents;
  paidBy: string;
  day: Day;
  turn: number;
} & ({ split: "equal"; memberIds: string[] } | { split: "custom"; shares: Share[] });

// Uma mudança de dinheiro por vez no grupo: o acerto é sempre conferido contra o que está valendo.
const lock = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(7003)`);

async function activeExpenses(db: Db | Tx): Promise<ExpenseRecord[]> {
  const rows = await db.select().from(expenses).where(isNull(expenses.deletedAt)).orderBy(desc(expenses.day), desc(expenses.createdAt));
  if (rows.length === 0) return [];
  const shares = await db.select().from(expenseShares).where(inArray(expenseShares.expenseId, rows.map((r) => r.id)));
  return rows.map(({ id, description, cents, paidBy, split, turn, day }) => ({
    id, description, cents, paidBy, split, turn, day,
    shares: shares.filter((s) => s.expenseId === id).map(({ memberId, cents }) => ({ memberId, cents })),
  }));
}

const activePayments = (db: Db | Tx) =>
  db.select().from(payments).where(isNull(payments.deletedAt)).orderBy(desc(payments.createdAt));

async function transfersNow(db: Db | Tx) {
  const [spent, paid] = [await activeExpenses(db), await activePayments(db)];
  const saldo = balances(spent, paid.map((p) => ({ from: p.fromId, to: p.toId, cents: p.cents })));
  return { spent, paid, saldo, transfers: settle(saldo) };
}

export async function getMoney(db: Db) {
  const { spent, paid, saldo, transfers } = await transfersNow(db);
  return {
    expenses: spent,
    payments: paid.map((p) => ({ id: p.id, from: p.fromId, to: p.toId, cents: p.cents, createdAt: p.createdAt })),
    saldo,
    transfers,
  };
}

export async function getExpense(db: Db, id: string) {
  const [row] = await db.select().from(expenses).where(and(eq(expenses.id, id), isNull(expenses.deletedAt))).limit(1);
  if (!row) return null;
  const [shares, history] = await Promise.all([
    db.select({ memberId: expenseShares.memberId, cents: expenseShares.cents }).from(expenseShares).where(eq(expenseShares.expenseId, id)),
    db
      .select({ id: moneyChanges.id, name: members.name, before: moneyChanges.before, createdAt: moneyChanges.createdAt })
      .from(moneyChanges)
      .innerJoin(members, eq(members.id, moneyChanges.memberId))
      .where(eq(moneyChanges.entityId, id))
      .orderBy(desc(moneyChanges.createdAt)),
  ]);
  return { ...row, shares, history: history.map((h) => ({ ...h, before: h.before as ExpenseRecord })) };
}

/** Vez do próximo gasto: conta também os apagados, pra não repetir quem fica com o centavo. */
export async function nextTurn(db: Db): Promise<number> {
  const [row] = await db.select({ n: count() }).from(expenses);
  return row?.n ?? 0;
}

function sharesOf(input: ExpenseInput): Share[] {
  if (input.split === "equal") return splitEqually(input.cents, input.memberIds, input.turn);
  return input.shares.filter((share) => share.cents !== 0);
}

/** Cria ou edita. A versão anterior de um gasto editado fica guardada. */
export async function saveExpense(db: Db, memberId: string, input: ExpenseInput, id?: string): Promise<Result<string>> {
  let shares: Share[];
  try {
    shares = sharesOf(input);
    assertExpense({ paidBy: input.paidBy, cents: input.cents, shares });
  } catch (err) {
    if (err instanceof SplitError) return { ok: false, error: `${err.message}.` };
    throw err;
  }
  const { description, cents, paidBy, split, turn, day } = input;
  const fields = { description, cents, paidBy, split, turn, day };

  return db.transaction(async (tx) => {
    await lock(tx);
    const people = [...new Set([paidBy, ...shares.map((s) => s.memberId)])];
    const known = await tx.select({ id: members.id }).from(members).where(inArray(members.id, people));
    if (known.length !== people.length) return { ok: false as const, error: "Não achei uma das pessoas. Atualiza a página." };

    let expenseId = id;
    if (expenseId) {
      const before = (await activeExpenses(tx)).find((e) => e.id === expenseId);
      if (!before) return { ok: false as const, error: "Esse gasto já foi apagado." };
      await tx.insert(moneyChanges).values({ entityId: expenseId, action: "edit", before, memberId });
      await tx.update(expenses).set(fields).where(eq(expenses.id, expenseId));
      await tx.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId));
    } else {
      const [row] = await tx.insert(expenses).values({ ...fields, createdBy: memberId }).returning({ id: expenses.id });
      expenseId = row!.id;
    }
    await tx.insert(expenseShares).values(shares.map((share) => ({ expenseId: expenseId!, ...share })));
    return { ok: true as const, value: expenseId };
  });
}

export async function removeExpense(db: Db, memberId: string, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lock(tx);
    const before = (await activeExpenses(tx)).find((e) => e.id === id);
    if (!before) return;
    await tx.insert(moneyChanges).values({ entityId: id, action: "delete", before, memberId });
    await tx.update(expenses).set({ deletedAt: new Date() }).where(eq(expenses.id, id));
  });
}

/**
 * O "já paguei". Só grava se a transferência ainda for exatamente a que o acerto
 * pede agora: tocar duas vezes, ou com a tela velha, não registra pagamento a mais.
 */
export async function payTransfer(db: Db, memberId: string, transfer: Transfer): Promise<Result<string>> {
  if (memberId !== transfer.from && memberId !== transfer.to) {
    return { ok: false, error: "Só quem paga ou quem recebe pode marcar." };
  }
  return db.transaction(async (tx) => {
    await lock(tx);
    const { transfers } = await transfersNow(tx);
    const due = transfers.some((t) => t.from === transfer.from && t.to === transfer.to && t.cents === transfer.cents);
    if (!due) return { ok: false as const, error: "As contas mudaram. Confere o valor novo antes de marcar." };
    const [row] = await tx
      .insert(payments)
      .values({ fromId: transfer.from, toId: transfer.to, cents: transfer.cents, createdBy: memberId })
      .returning({ id: payments.id });
    return { ok: true as const, value: row!.id };
  });
}

export async function undoPayment(db: Db, memberId: string, id: string): Promise<Result<null>> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const [before] = await tx.select().from(payments).where(and(eq(payments.id, id), isNull(payments.deletedAt))).limit(1);
    if (!before) return { ok: true as const, value: null };
    if (memberId !== before.fromId && memberId !== before.toId) {
      return { ok: false as const, error: "Só quem pagou ou quem recebeu pode desfazer." };
    }
    await tx.insert(moneyChanges).values({ entityId: id, action: "delete", before, memberId });
    await tx.update(payments).set({ deletedAt: new Date() }).where(eq(payments.id, id));
    return { ok: true as const, value: null };
  });
}

import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { expenses, expenseShares, members, moneyChanges, payments } from "@/db/schema";
import { dueBalances, joinBalances, walletsOf } from "./casal";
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

// Hora em que gravou, e não em que a pessoa entrou na fila da trava.
const now = sql`clock_timestamp()`;

// Uma mudança de dinheiro por vez no grupo: o acerto é sempre conferido contra o que está valendo.
const lock = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(7003)`);

async function record(tx: Tx, change: Omit<typeof moneyChanges.$inferInsert, "createdAt">): Promise<string> {
  const [row] = await tx.insert(moneyChanges).values({ ...change, createdAt: now }).returning({ id: moneyChanges.id });
  return row!.id;
}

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

const wallets = async (db: Db | Tx) => walletsOf(await db.select({ id: members.id, settlesWith: members.settlesWith }).from(members));

/** `saldo` é de cada pessoa. `juntos` soma os casais. `devido` diz quem do casal recebe, e é dele que saem as transferências. */
async function transfersNow(db: Db | Tx) {
  const [spent, paid, { of }] = [await activeExpenses(db), await activePayments(db), await wallets(db)];
  const saldo = balances(spent, paid.map((p) => ({ from: p.fromId, to: p.toId, cents: p.cents })));
  const juntos = joinBalances(saldo, of);
  const devido = dueBalances(saldo, of);
  return { spent, paid, saldo, juntos, devido, transfers: settle(devido), of };
}

export async function getMoney(db: Db) {
  const { spent, paid, saldo, juntos, devido, transfers } = await transfersNow(db);
  return {
    expenses: spent,
    payments: paid.map((p) => ({ id: p.id, from: p.fromId, to: p.toId, cents: p.cents, createdAt: p.createdAt })),
    saldo,
    juntos,
    devido,
    transfers,
  };
}

export async function getExpense(db: Db, id: string): Promise<ExpenseRecord | null> {
  return (await activeExpenses(db)).find((e) => e.id === id) ?? null;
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

/** Cria ou edita. A versão anterior de um gasto editado fica guardada em `change`. */
export async function saveExpense(
  db: Db, memberId: string, input: ExpenseInput, id?: string,
): Promise<Result<{ id: string; change: string | null }>> {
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
    let change: string | null = null;
    if (expenseId) {
      const before = (await activeExpenses(tx)).find((e) => e.id === expenseId);
      if (!before) return { ok: false as const, error: "Esse gasto já foi apagado." };
      change = await record(tx, { entityId: expenseId, action: "edit", before, memberId });
      await tx.update(expenses).set(fields).where(eq(expenses.id, expenseId));
      await tx.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId));
    } else {
      const [row] = await tx.insert(expenses).values({ ...fields, createdBy: memberId, createdAt: now }).returning({ id: expenses.id });
      expenseId = row!.id;
    }
    await tx.insert(expenseShares).values(shares.map((share) => ({ expenseId: expenseId!, ...share })));
    return { ok: true as const, value: { id: expenseId, change } };
  });
}

/** Devolve a mudança que ficou guardada. Vazio = já estava apagado. */
export async function removeExpense(db: Db, memberId: string, id: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const before = (await activeExpenses(tx)).find((e) => e.id === id);
    if (!before) return null;
    await tx.update(expenses).set({ deletedAt: now }).where(eq(expenses.id, id));
    return record(tx, { entityId: id, action: "delete", before, memberId });
  });
}

/**
 * O "já paguei". Só grava se a transferência ainda for exatamente a que o acerto
 * pede agora: tocar duas vezes, ou com a tela velha, não registra pagamento a mais.
 * Num casal, qualquer um dos dois marca e vale pros dois; fica gravado quem marcou, e
 * quem recebeu é sempre o dono do Pix, mesmo que o outro tenha marcado.
 */
export async function payTransfer(db: Db, memberId: string, transfer: Transfer): Promise<Result<string>> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const { transfers, of } = await transfersNow(tx);
    const mine = of(memberId);
    if (mine !== of(transfer.from) && mine !== of(transfer.to)) {
      return { ok: false as const, error: "Só quem paga ou quem recebe pode marcar." };
    }
    const due = transfers.some((t) => t.from === transfer.from && t.to === transfer.to && t.cents === transfer.cents);
    if (!due) return { ok: false as const, error: "As contas mudaram. Confere o valor novo antes de marcar." };
    const [row] = await tx
      .insert(payments)
      .values({
        fromId: mine === of(transfer.from) ? memberId : transfer.from,
        toId: transfer.to,
        cents: transfer.cents,
        createdBy: memberId,
        createdAt: now,
      })
      .returning({ id: payments.id });
    return { ok: true as const, value: row!.id };
  });
}

/** Devolve a mudança que ficou guardada. Vazio = já estava desfeito. */
export async function undoPayment(db: Db, memberId: string, id: string): Promise<Result<string | null>> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const [before] = await tx.select().from(payments).where(and(eq(payments.id, id), isNull(payments.deletedAt))).limit(1);
    if (!before) return { ok: true as const, value: null };
    const { of } = await wallets(tx);
    if (of(memberId) !== of(before.fromId) && of(memberId) !== of(before.toId)) {
      return { ok: false as const, error: "Só quem pagou ou quem recebeu pode desfazer." };
    }
    await tx.update(payments).set({ deletedAt: now }).where(eq(payments.id, id));
    return { ok: true as const, value: await record(tx, { entityId: id, action: "delete", before, memberId }) };
  });
}

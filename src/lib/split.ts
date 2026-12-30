/**
 * Conta da divisão de gastos. Sem banco e sem tela: só entra e sai número.
 *
 * Regras que nunca podem quebrar:
 * - dinheiro é sempre centavo inteiro, nunca número quebrado;
 * - as partes de um gasto somam exatamente o valor pago;
 * - o saldo nunca é guardado, sai sempre dos gastos e pagamentos;
 * - a soma dos saldos do grupo é sempre zero.
 */

export type Cents = number;

export type Share = { memberId: string; cents: Cents };

/** Quem pagou pode ou não estar em `shares`. */
export type Expense = { paidBy: string; cents: Cents; shares: Share[] };

/** O "já paguei": dinheiro que saiu de uma pessoa e chegou em outra. */
export type Payment = { from: string; to: string; cents: Cents };

export type Transfer = { from: string; to: string; cents: Cents };

export class SplitError extends Error {
  override name = "SplitError";
}

/** Um bilhão de reais: longe do limite de inteiro exato, mesmo somando muitos gastos. */
const MAX_CENTS = 100_000_000_000;

function assertAmount(cents: Cents, label: string, min = 1) {
  if (!Number.isSafeInteger(cents) || cents < min || cents > MAX_CENTS) {
    throw new SplitError(`${label} inválido`);
  }
}

function assertUnique(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new SplitError("Pessoa repetida na divisão");
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Lê um valor digitado em reais. Aceita "342,50", "342.50", "1.234,56" e "R$ 80".
 * Devolve null no que não der pra ler com certeza, em vez de chutar.
 */
export function parseReais(text: string): Cents | null {
  const clean = text.replace(/^\s*R\$/i, "").trim();
  const match =
    /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(clean) ?? /^(\d+)\.(\d{1,2})$/.exec(clean);
  if (!match) return null;
  const cents = Number(match[1]!.replaceAll(".", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

export function formatReais(cents: Cents): string {
  const abs = Math.abs(cents);
  const reais = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${cents < 0 ? "-" : ""}R$ ${reais},${String(abs % 100).padStart(2, "0")}`;
}

/** Saldo com o sinal na frente, que é o que diz se a pessoa recebe ou paga. */
export const signedReais = (cents: Cents): string => `${cents > 0 ? "+ " : cents < 0 ? "- " : ""}${formatReais(Math.abs(cents))}`;

/**
 * Divide em partes iguais. Centavo que sobra vai um pra cada pessoa, em ordem
 * fixa de id a partir de `turn`. Passar o número do gasto em `turn` faz a sobra
 * rodar pelo grupo, sem cair sempre nas mesmas pessoas.
 */
export function splitEqually(cents: Cents, memberIds: string[], turn = 0): Share[] {
  assertAmount(cents, "Valor");
  if (memberIds.length === 0) throw new SplitError("Marque quem divide");
  assertUnique(memberIds);
  if (!Number.isSafeInteger(turn) || turn < 0) throw new SplitError("Vez inválida");

  const ids = [...memberIds].sort(byId);
  const base = Math.floor(cents / ids.length);
  const extra = cents % ids.length;
  const start = turn % ids.length;
  return ids.map((memberId, i) => ({
    memberId,
    cents: base + ((i - start + ids.length) % ids.length < extra ? 1 : 0),
  }));
}

/** Quanto falta (positivo) ou sobra (negativo) pra divisão digitada fechar o total. */
export function missingCents(total: Cents, shares: Share[]): Cents {
  return total - shares.reduce((sum, share) => sum + share.cents, 0);
}

/** Barra qualquer gasto que não feche a conta. Usar antes de salvar e antes de somar. */
export function assertExpense(expense: Expense) {
  assertAmount(expense.cents, "Valor");
  if (!expense.paidBy) throw new SplitError("Diga quem pagou");
  if (expense.shares.length === 0) throw new SplitError("Marque quem divide");
  assertUnique(expense.shares.map((share) => share.memberId));
  for (const share of expense.shares) assertAmount(share.cents, "Parte", 0);
  if (missingCents(expense.cents, expense.shares) !== 0) {
    throw new SplitError("A soma das partes não bate com o total");
  }
}

/** Saldo de cada pessoa: positivo tem a receber, negativo tem a pagar. */
export function balances(expenses: Expense[], payments: Payment[] = []): Map<string, Cents> {
  const result = new Map<string, Cents>();
  const add = (id: string, cents: Cents) => result.set(id, (result.get(id) ?? 0) + cents);

  for (const expense of expenses) {
    assertExpense(expense);
    add(expense.paidBy, expense.cents);
    for (const share of expense.shares) add(share.memberId, -share.cents);
  }
  for (const payment of payments) {
    assertAmount(payment.cents, "Pagamento");
    if (!payment.from || !payment.to || payment.from === payment.to) {
      throw new SplitError("Pagamento precisa de duas pessoas");
    }
    add(payment.from, payment.cents);
    add(payment.to, -payment.cents);
  }
  return result;
}

type Entry = { id: string; cents: Cents };

/** Até aqui dá pra achar o menor número de transferências testando todos os grupos. */
const EXACT_LIMIT = 14;

/**
 * Separa as pessoas no maior número possível de grupos que se acertam sozinhos.
 * Cada grupo a mais é uma transferência a menos.
 */
function selfSettlingGroups(entries: Entry[]): Entry[][] {
  const n = entries.length;
  if (n === 0) return [];
  if (n > EXACT_LIMIT) return [entries];

  const size = 1 << n;
  const sum: number[] = [0];
  const best: number[] = [0];
  const last: number[] = [-1];
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sum[mask] = sum[mask & (mask - 1)]! + entries[low]!.cents;
    let most = -1;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const without = best[mask ^ (1 << i)]!;
      if (without > most) {
        most = without;
        last[mask] = i;
      }
    }
    best[mask] = sum[mask] === 0 ? most + 1 : most;
  }

  const groups: Entry[][] = [];
  let group: Entry[] = [];
  for (let mask = size - 1; mask > 0; mask ^= 1 << last[mask]!) {
    if (sum[mask] === 0 && group.length > 0) {
      groups.push(group);
      group = [];
    }
    group.push(entries[last[mask]!]!);
  }
  groups.push(group);
  return groups;
}

/**
 * Quem manda quanto pra quem. Usa o menor número de transferências possível até
 * 14 pessoas com saldo aberto, e nunca mais que pessoas menos uma.
 */
export function settle(saldo: Map<string, Cents>): Transfer[] {
  const entries = [...saldo]
    .filter(([, cents]) => cents !== 0)
    .map(([id, cents]) => ({ id, cents }))
    .sort((a, b) => byId(a.id, b.id));
  if (entries.some((entry) => !Number.isSafeInteger(entry.cents))) throw new SplitError("Saldo inválido");
  if (entries.reduce((total, entry) => total + entry.cents, 0) !== 0) {
    throw new SplitError("Os saldos não fecham em zero");
  }

  const largest = (a: Entry, b: Entry) => b.cents - a.cents || byId(a.id, b.id);
  const transfers: Transfer[] = [];
  for (const group of selfSettlingGroups(entries)) {
    const receive = group.filter((e) => e.cents > 0).map((e) => ({ ...e }));
    const pay = group.filter((e) => e.cents < 0).map((e) => ({ id: e.id, cents: -e.cents }));
    for (;;) {
      const to = receive.sort(largest)[0];
      const from = pay.sort(largest)[0];
      if (!to || !from) break;
      const cents = Math.min(to.cents, from.cents);
      transfers.push({ from: from.id, to: to.id, cents });
      to.cents -= cents;
      from.cents -= cents;
      if (to.cents === 0) receive.shift();
      if (from.cents === 0) pay.shift();
    }
  }
  return transfers.sort((a, b) => b.cents - a.cents || byId(a.from, b.from) || byId(a.to, b.to));
}

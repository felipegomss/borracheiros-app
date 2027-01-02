import type { Cents } from "./split";

type Person = { id: string; settlesWith: string | null };

/**
 * Quem acerta junto, como um casal com conta conjunta. Cada um continua com a sua
 * parte e o seu saldo; só na hora de ver quem paga quem os dois viram um. Quando o
 * casal deve, vai nas transferências o id de quem representa os dois. Quando tem a
 * receber, vai o de quem dos dois pagou mais do que gastou (ver `dueBalances`).
 */
export function walletsOf<P extends Person>(people: P[]) {
  const of = (id: string) => people.find((p) => p.id === id)?.settlesWith ?? id;
  return {
    /** Quem representa essa pessoa no acerto. Sem par, é ela mesma. */
    of,
    /** Todos que acertam com essa pessoa, ela inclusive, começando por quem representa. */
    together: (id: string) => people.filter((p) => of(p.id) === of(id)).sort((a, b) => Number(b.id === of(id)) - Number(a.id === of(id))),
  };
}

/** Os mesmos saldos com os de cada casal somados. O total do grupo não muda. */
export function joinBalances(saldo: Map<string, Cents>, of: (id: string) => string): Map<string, Cents> {
  const joined = new Map<string, Cents>();
  for (const [id, cents] of saldo) joined.set(of(id), (joined.get(of(id)) ?? 0) + cents);
  return joined;
}

/**
 * De quem o dinheiro sai e pra quem ele vai no acerto. Casal que deve conta como uma
 * pessoa só. Casal que tem a receber recebe na conta de quem pagou: cada um com saldo
 * a favor fica com o seu, menos o que o outro ainda deve. A soma é a de `joinBalances`.
 */
export function dueBalances(saldo: Map<string, Cents>, of: (id: string) => string): Map<string, Cents> {
  const due = new Map<string, Cents>();
  for (const [wallet, total] of joinBalances(saldo, of)) {
    if (total <= 0) {
      due.set(wallet, total);
      continue;
    }
    const ours = [...saldo].filter(([id]) => of(id) === wallet).sort((a, b) => b[1] - a[1]);
    let debt = ours.reduce((sum, [, cents]) => sum + Math.max(0, -cents), 0);
    for (const [id, cents] of ours) {
      if (cents <= 0) continue;
      const covers = Math.min(cents, debt);
      debt -= covers;
      if (cents > covers) due.set(id, cents - covers);
    }
  }
  return due;
}

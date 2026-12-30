import type { Cents } from "./split";

type Person = { id: string; settlesWith: string | null };

/**
 * Quem acerta junto, como um casal com conta conjunta. Cada um continua com a sua
 * parte e o seu saldo; só na hora de ver quem paga quem os dois viram um. Quem
 * representa o casal é quem recebe os Pix, e é o id dele que vai nas transferências.
 */
export function walletsOf<P extends Person>(people: P[]) {
  const of = (id: string) => people.find((p) => p.id === id)?.settlesWith ?? id;
  return {
    /** Quem representa essa pessoa no acerto. Sem par, é ela mesma. */
    of,
    /** Todos que acertam com essa pessoa, ela inclusive, começando por quem recebe os Pix. */
    together: (id: string) => people.filter((p) => of(p.id) === of(id)).sort((a, b) => Number(b.id === of(id)) - Number(a.id === of(id))),
  };
}

/** Os mesmos saldos com os de cada casal somados. O total do grupo não muda. */
export function joinBalances(saldo: Map<string, Cents>, of: (id: string) => string): Map<string, Cents> {
  const joined = new Map<string, Cents>();
  for (const [id, cents] of saldo) joined.set(of(id), (joined.get(of(id)) ?? 0) + cents);
  return joined;
}

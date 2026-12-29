import { z } from "zod";
import { daysBetween, shortDate, type Day } from "./dates";
import { names } from "./nomes";
import { round, UNITS } from "./units";

/** O que a tela da compra mostra. Vem do servidor e recebe por cima as marcas que ainda não subiram. */
export type Snapshot = {
  id: string;
  day: string;
  /** Hora do servidor, pra saber qual cópia é a mais nova. */
  at: number;
  owner: { id: string; name: string };
  /** Quem mais está nesta compra, ou já marcou algo nela. */
  others: string[];
  closed: boolean;
  closedBy: string | null;
  items: SnapshotItem[];
  extras: Extra[];
};

export type LastPick = { day: Day; people: string[] };

/** `place`: a posição do setor na lista. */
export type Sector = { name: string; place: number };

export type SnapshotItem = {
  id: string;
  name: string;
  /** Falta nas compras guardadas no aparelho antes de existir setor. */
  sector?: Sector | null;
  unit: string | null;
  /** Quanto o grupo precisa ao todo, se alguém disse. */
  quantity: number | null;
  /** A última vez que o item foi pego antes do dia desta compra. Não conta como resolvido: ele volta pra lista. */
  last: LastPick | null;
  /** O que os outros pegaram neste dia. `here`: nesta mesma compra. */
  others: { name: string; quantity: number | null; here: boolean }[];
  /** O que eu peguei, ou tirado da compra (por alguém, ou por mim quando `by` é null). */
  mark: { status: "picked" | "skipped"; quantity: number | null; by: string | null } | null;
};

/** `by`: quem pegou, quando não fui eu. */
export type Extra = { id: string; name: string; quantity: number | null; unit: string | null; by: string | null };

const quantity = z.number().positive().max(9999).transform(round).refine((value) => value > 0).nullable();

export const opSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("mark"), itemId: z.uuid(), status: z.enum(["picked", "skipped"]), quantity }),
  z.object({ kind: z.literal("unmark"), itemId: z.uuid() }),
  z.object({
    kind: z.literal("extra"), id: z.uuid(), name: z.string().trim().min(1).max(60), quantity, unit: z.enum(UNITS).nullable(),
  }),
  z.object({ kind: z.literal("dropExtra"), id: z.uuid() }),
]);

export type Op = z.input<typeof opSchema>;

/** Cada operação diz como fica, não o que muda. Por isso repetir a mesma por causa de sinal ruim não soma duas vezes. */
export function applyOps(snapshot: Snapshot, ops: Op[]): Snapshot {
  return ops.reduce<Snapshot>((state, op) => {
    switch (op.kind) {
      case "mark":
      case "unmark": {
        const next = (item: SnapshotItem) => {
          if (op.kind === "unmark") return null;
          // Se alguém já pegou, tirar da compra não vale: o item está no carrinho.
          if (op.status === "skipped" && item.others.some((o) => o.here)) return null;
          return { status: op.status, quantity: op.quantity, by: null };
        };
        return { ...state, items: state.items.map((item) => (item.id === op.itemId ? { ...item, mark: next(item) } : item)) };
      }
      case "extra": {
        const extra = { id: op.id, name: op.name, quantity: op.quantity, unit: op.unit, by: null };
        const known = state.extras.some((e) => e.id === op.id);
        return {
          ...state,
          extras: known ? state.extras.map((e) => (e.id === op.id ? extra : e)) : [...state.extras, extra],
        };
      }
      case "dropExtra":
        return { ...state, extras: state.extras.filter((e) => e.id !== op.id) };
    }
  }, snapshot);
}

const target = (op: Op) => (op.kind === "mark" || op.kind === "unmark" ? op.itemId : op.id);

/** Junta na fila sem acumular: só a última decisão de cada item importa. As que já estão subindo não mudam. */
export function enqueue(queue: Op[], op: Op, sending = 0): Op[] {
  return [...queue.slice(0, sending), ...queue.slice(sending).filter((old) => target(old) !== target(op)), op];
}

/** Junta quem pegou no dia mais recente. As linhas saem das compras, então marca desfeita não conta. */
export function lastPick(rows: { day: Day; name: string }[]): LastPick | null {
  const day = rows.reduce((max, row) => (row.day > max ? row.day : max), "");
  return day ? { day, people: [...new Set(rows.filter((row) => row.day === day).map((row) => row.name))] } : null;
}

/** "Pego hoje, por Ana e Beto", "Pego ontem, por Caio", "Pego 30/12, por Duda". */
export function pickedWhen({ day, people }: LastPick, today: Day): string {
  const ago = daysBetween(day, today);
  return `Pego ${ago === 0 ? "hoje" : ago === 1 ? "ontem" : shortDate(day)}, por ${names(people)}`;
}

type Taken = { quantity: number | null }[];

/** Soma do que já veio, ou null quando alguém pegou sem dizer quanto. */
export const totalTaken = (taken: Taken): number | null =>
  taken.reduce<number | null>((sum, t) => (sum === null || t.quantity === null ? null : round(sum + t.quantity)), 0);

/** Quanto falta. Null = falta, mas ninguém disse quanto. Item sem número está resolvido quando alguém pega. */
export function missingAmount(quantity: number | null, taken: Taken): number | null {
  if (quantity === null) return taken.length ? 0 : null;
  const total = totalTaken(taken);
  return total === null ? 0 : Math.max(0, round(quantity - total));
}

export const stillMissing = (item: SnapshotItem) => missingAmount(item.quantity, item.others);

const NO_SECTOR: Sector = { name: "Outros", place: Infinity };

/** Junta por setor, na ordem dos setores e sem mexer na ordem de dentro. Sem nenhum setor, é um grupo só, sem nome. */
export function bySector<T extends { sector?: Sector | null }>(items: T[]): { name: string | null; items: T[] }[] {
  if (!items.some((item) => item.sector)) return items.length ? [{ name: null, items }] : [];
  const groups = new Map<string, { place: number; name: string; items: T[] }>();
  for (const item of items) {
    const { name, place } = item.sector ?? NO_SECTOR;
    const group = groups.get(name) ?? { name, place, items: [] };
    group.items.push(item);
    groups.set(name, group);
  }
  return [...groups.values()].sort((a, b) => a.place - b.place).map(({ name, items }) => ({ name, items }));
}

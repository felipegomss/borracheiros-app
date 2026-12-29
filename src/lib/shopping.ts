import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import { items, members, purchaseItems, purchasePeople, purchases, sectors } from "@/db/schema";
import type { Day } from "./dates";
import { lastPick, missingAmount, type LastPick, type Op, type Sector, type Snapshot } from "./shopping-ops";

/** Compra aberta sem ninguém entrar nem marcar por esse tempo foi esquecida: o app para de levar as pessoas pra ela. */
export const STALE_HOURS = 3;
/** "in": a pessoa está com a compra na tela. "out": saiu do mercado sem fechar. */
export type Presence = "in" | "out";

export type ListItem = {
  id: string;
  name: string;
  sector: Sector | null;
  unit: string | null;
  quantity: number | null;
  /** Quanto falta pegar hoje. Null = falta, sem quantidade definida. Zero = já pego. */
  missing: number | null;
  /** A última vez que alguém pegou, em qualquer compra. */
  last: LastPick | null;
};

/** Na compra, cada um aparece pelo apelido. */
const called = (who: { nick: AnyPgColumn; name: AnyPgColumn }) => sql<string>`coalesce(${who.nick}, ${who.name})`;

/** `me` aparece como "você", nunca pelo nome. */
const nameFor = (me: string) => sql<string>`case when ${members.id} = ${me} then 'você' else ${called(members)} end`;

function pickedRows(db: Db, me: string, except?: string) {
  return db
    .select({
      itemId: purchaseItems.itemId, quantity: purchaseItems.quantity, day: purchases.day, name: nameFor(me),
    })
    .from(purchaseItems)
    .innerJoin(purchases, eq(purchases.id, purchaseItems.purchaseId))
    .innerJoin(members, eq(members.id, purchaseItems.memberId))
    .where(and(eq(purchaseItems.status, "picked"), except ? ne(purchases.id, except) : undefined))
    .orderBy(asc(purchases.createdAt), asc(purchaseItems.createdAt));
}

const activeItems = (db: Db) =>
  db
    .select({
      id: items.id, name: items.name, unit: items.unit, quantity: items.quantity,
      sector: { name: sectors.name, place: sectors.position },
    })
    .from(items)
    .leftJoin(sectors, eq(sectors.name, items.sector))
    .where(isNull(items.archivedAt)).orderBy(asc(items.createdAt), asc(items.name));

/** A lista vale pra viagem toda: o que foi pego num dia volta a faltar no outro, com o aviso de quando foi. */
export async function listItems(db: Db, today: Day, me: string): Promise<ListItem[]> {
  const [all, picked] = await Promise.all([activeItems(db), pickedRows(db, me)]);
  return all.map(({ id, name, sector, unit, quantity }) => {
    const taken = picked.filter((p) => p.itemId === id);
    return { id, name, sector, unit, quantity, missing: missingAmount(quantity, taken.filter((p) => p.day === today)), last: lastPick(taken) };
  });
}

/** A compra aberta hoje. Se houver mais de uma, a que a pessoa está fazendo; senão, a mais nova. */
const openToday = (db: Db, day: Day, me: string) =>
  db
    .select({ id: purchases.id, createdAt: purchases.createdAt })
    .from(purchases)
    .leftJoin(purchasePeople, and(eq(purchasePeople.purchaseId, purchases.id), eq(purchasePeople.memberId, me), isNull(purchasePeople.leftAt)))
    .where(and(isNull(purchases.closedAt), eq(purchases.day, day)))
    .orderBy(sql`${purchasePeople.memberId} is null`, desc(purchases.createdAt))
    .limit(1);

/** Quem está no mercado agora, na ordem em que chegou. */
const peopleIn = (db: Db, purchaseId: string) =>
  db
    .select({ id: members.id, name: called(members), joinedAt: purchasePeople.joinedAt })
    .from(purchasePeople)
    .innerJoin(members, eq(members.id, purchasePeople.memberId))
    .where(and(eq(purchasePeople.purchaseId, purchaseId), isNull(purchasePeople.leftAt)))
    .orderBy(asc(purchasePeople.joinedAt), asc(members.name));

async function join(db: Db, purchaseId: string, me: string): Promise<void> {
  const now = { joinedAt: new Date(), leftAt: null };
  await db
    .insert(purchasePeople)
    .values({ purchaseId, memberId: me, ...now })
    .onConflictDoUpdate({ target: [purchasePeople.purchaseId, purchasePeople.memberId], set: now });
}

/**
 * Vai ao mercado. Se já tem compra aberta hoje, entra nela junto com os outros;
 * `separate` abre outra. Compra esquecida aberta em outro dia é fechada.
 */
export async function openPurchase(db: Db, memberId: string, day: Day, separate = false): Promise<string> {
  return db.transaction(async (trx) => {
    const tx = trx as unknown as Db;
    // Trava curta: duas pessoas chegando juntas entram na mesma compra.
    await tx.execute(sql`select pg_advisory_xact_lock(7002)`);
    await tx.update(purchases).set({ closedAt: new Date() }).where(and(isNull(purchases.closedAt), lt(purchases.day, day)));
    const [open] = separate ? [] : await openToday(tx, day, memberId);
    const id = open?.id ?? (await tx.insert(purchases).values({ memberId, day }).returning({ id: purchases.id }))[0]!.id;
    // Quem abre outra separada sai da que estava.
    if (separate) await tx.update(purchasePeople).set({ leftAt: new Date() }).where(and(eq(purchasePeople.memberId, memberId), isNull(purchasePeople.leftAt)));
    await join(tx, id, memberId);
    return id;
  });
}

export type Market = {
  id: string;
  /** Eu estou nessa compra. */
  mine: boolean;
  /** Os outros que estão nela agora. */
  others: string[];
  /** Parada há horas: pergunta se quer fechar em vez de levar pra lá. */
  stale: boolean;
};

/** A compra aberta hoje, do ponto de vista de `me`. */
export async function currentPurchase(db: Db, day: Day, me: string): Promise<Market | null> {
  const [open] = await openToday(db, day, me);
  if (!open) return null;
  const [people, [last]] = await Promise.all([
    peopleIn(db, open.id),
    db.select({ at: purchaseItems.createdAt }).from(purchaseItems).where(eq(purchaseItems.purchaseId, open.id)).orderBy(desc(purchaseItems.createdAt)).limit(1),
  ]);
  const moved = Math.max(...[open.createdAt, last?.at, ...people.map((p) => p.joinedAt)].flatMap((at) => at?.getTime() ?? []));
  return {
    id: open.id,
    mine: people.some((p) => p.id === me),
    others: people.filter((p) => p.id !== me).map((p) => p.name),
    stale: Date.now() - moved > STALE_HOURS * 3_600_000,
  };
}

/** A compra vista por `me`: o que é meu fica em `mark`, o dos outros em `others`. */
export async function getSnapshot(db: Db, purchaseId: string, me: string): Promise<Snapshot | null> {
  const closer = alias(members, "closer");
  const [purchase] = await db
    .select({
      id: purchases.id, day: purchases.day, closedAt: purchases.closedAt, ownerId: members.id, owner: called(members),
      closedBy: sql<string | null>`case when ${purchases.closedBy} = ${me} then 'Você' else ${called(closer)} end`,
    })
    .from(purchases)
    .innerJoin(members, eq(members.id, purchases.memberId))
    .leftJoin(closer, eq(closer.id, purchases.closedBy))
    .where(eq(purchases.id, purchaseId))
    .limit(1);
  if (!purchase) return null;

  const at = Date.now();
  const [base, before, inside, rows] = await Promise.all([
    activeItems(db),
    pickedRows(db, me, purchaseId),
    peopleIn(db, purchaseId),
    db
      .select({ row: purchaseItems, who: called(members) })
      .from(purchaseItems)
      .innerJoin(members, eq(members.id, purchaseItems.memberId))
      .where(eq(purchaseItems.purchaseId, purchaseId))
      .orderBy(asc(purchaseItems.createdAt), asc(purchaseItems.id)),
  ]);
  const here = rows.map(({ row, who }) => ({ ...row, by: row.memberId === me ? null : who }));
  const active = new Set(base.map((item) => item.id));
  // Item que saiu da lista base depois de pego continua no registro desta compra.
  const gone = new Map(
    here
      .filter((row) => row.itemId && !active.has(row.itemId) && row.status === "picked")
      .map((row) => [row.itemId!, { id: row.itemId!, name: row.name, sector: null, unit: row.unit, quantity: row.quantity }]),
  );

  return {
    id: purchase.id,
    at,
    day: purchase.day,
    owner: { id: purchase.ownerId, name: purchase.owner },
    others: [...new Set([...inside.filter((p) => p.id !== me).map((p) => p.name), ...here.flatMap((row) => row.by ?? [])])],
    closed: purchase.closedAt !== null,
    closedBy: purchase.closedBy,
    items: [...base, ...gone.values()].map(({ id, name, sector, unit, quantity }) => {
      const mine = here.filter((row) => row.itemId === id);
      const picks = mine.filter((row) => row.status === "picked");
      const mark = picks.find((row) => row.by === null) ?? (picks.length ? undefined : mine[0]);
      return {
        id, name, sector, unit, quantity,
        last: lastPick(before.filter((o) => o.itemId === id && o.day < purchase.day)),
        others: [
          ...before.filter((o) => o.itemId === id && o.day === purchase.day).map((o) => ({ name: o.name, quantity: o.quantity, here: false })),
          ...picks.filter((row) => row.by !== null).map((row) => ({ name: row.by!, quantity: row.quantity, here: true })),
        ],
        mark: mark ? { status: mark.status, quantity: mark.quantity, by: mark.by } : null,
      };
    }),
    extras: here
      .filter((row) => !row.itemId)
      .map(({ id, name, quantity, unit, by }) => ({ id, name, quantity, unit, by })),
  };
}

/**
 * Aplica as marcas de uma pessoa, na ordem. Ela só mexe no que é dela; tirar da
 * compra e devolver pra lista valem pra todos. Vale também em compra fechada: quem
 * marcou sem sinal não pode perder o que pegou porque outra pessoa fechou antes.
 */
export async function saveOps(db: Db, purchaseId: string, me: string, ops: Op[], presence?: Presence): Promise<boolean> {
  return db.transaction(async (trx) => {
    const tx = trx as unknown as Db;
    // Com a compra presa, os toques de todo mundo entram um de cada vez.
    const [purchase] = await tx
      .select({ closedAt: purchases.closedAt })
      .from(purchases)
      .where(eq(purchases.id, purchaseId))
      .for("update");
    if (!purchase) return false;

    for (const op of ops) {
      if (op.kind === "dropExtra") {
        await tx.delete(purchaseItems).where(
          and(eq(purchaseItems.purchaseId, purchaseId), eq(purchaseItems.id, op.id), isNull(purchaseItems.itemId), eq(purchaseItems.memberId, me)),
        );
        continue;
      }
      if (op.kind === "extra") {
        const change = { name: op.name, quantity: op.quantity, unit: op.unit };
        await tx
          .insert(purchaseItems)
          .values({ id: op.id, purchaseId, itemId: null, memberId: me, status: "picked", ...change })
          .onConflictDoUpdate({
            target: purchaseItems.id,
            set: change,
            setWhere: and(eq(purchaseItems.purchaseId, purchaseId), isNull(purchaseItems.itemId), eq(purchaseItems.memberId, me)),
          });
        continue;
      }

      const thisItem = and(eq(purchaseItems.purchaseId, purchaseId), eq(purchaseItems.itemId, op.itemId));
      const [item] = await tx.select().from(items).where(eq(items.id, op.itemId)).limit(1);
      if (!item) continue;
      // Qualquer decisão nova desfaz o "tirado", de quem quer que seja.
      const picked = op.kind === "mark" && op.status === "picked";
      await tx.delete(purchaseItems).where(
        and(thisItem, or(eq(purchaseItems.status, "skipped"), picked ? undefined : eq(purchaseItems.memberId, me))),
      );
      if (op.kind === "unmark") continue;
      if (!picked) {
        const [taken] = await tx.select({ id: purchaseItems.id }).from(purchaseItems).where(thisItem).limit(1);
        if (taken) continue;
      }
      const change = { status: op.status, quantity: op.quantity, name: item.name, unit: item.unit };
      await tx
        .insert(purchaseItems)
        .values({ purchaseId, itemId: item.id, memberId: me, ...change })
        .onConflictDoUpdate({ target: [purchaseItems.purchaseId, purchaseItems.itemId, purchaseItems.memberId], set: change });
    }
    if (presence === "in" && !purchase.closedAt) await join(tx, purchaseId, me);
    if (presence === "out") await leave(tx, purchaseId, me);
    return true;
  });
}

const hasPicks = async (db: Db, purchaseId: string) =>
  (await db.select({ id: purchaseItems.id }).from(purchaseItems).where(and(eq(purchaseItems.purchaseId, purchaseId), eq(purchaseItems.status, "picked"))).limit(1)).length > 0;

/** Sai sem fechar. Quando o último sai e ninguém pegou nada, a compra fecha vazia e some do registro. */
async function leave(db: Db, purchaseId: string, me: string): Promise<void> {
  await db.update(purchasePeople).set({ leftAt: new Date() }).where(and(eq(purchasePeople.purchaseId, purchaseId), eq(purchasePeople.memberId, me)));
  if ((await peopleIn(db, purchaseId)).length === 0 && !(await hasPicks(db, purchaseId))) await closePurchase(db, purchaseId, me);
}

/**
 * Fecha pra todos e diz se ficou algo no registro. Compra vazia só some das telas
 * (listPurchases): se chegar uma marca feita sem sinal, ela volta com a marca.
 */
export async function closePurchase(db: Db, purchaseId: string, me: string): Promise<boolean> {
  await db
    .update(purchases)
    .set({ closedAt: new Date(), closedBy: me })
    .where(and(eq(purchases.id, purchaseId), isNull(purchases.closedAt)));
  return hasPicks(db, purchaseId);
}

export async function reopenPurchase(db: Db, purchaseId: string, me: string): Promise<void> {
  await db.update(purchases).set({ closedAt: null, closedBy: null }).where(eq(purchases.id, purchaseId));
  await join(db, purchaseId, me);
}

export type PurchaseSummary = {
  id: string;
  day: Day;
  /** Quem pegou alguma coisa, ou quem abriu se ninguém pegou ainda. */
  people: string[];
  closed: boolean;
  skipped: number;
  picked: PickedRow[];
  extras: PickedRow[];
};
export type PickedRow = { id: string; name: string; quantity: number | null; unit: string | null; who: string };

/** As compras, da mais nova pra mais velha. Compra fechada sem nada pego não aparece. */
export async function listPurchases(db: Db, me: string): Promise<PurchaseSummary[]> {
  const all = await db
    .select({ id: purchases.id, day: purchases.day, owner: nameFor(me), closedAt: purchases.closedAt })
    .from(purchases)
    .innerJoin(members, eq(members.id, purchases.memberId))
    .orderBy(desc(purchases.day), desc(purchases.createdAt));
  if (all.length === 0) return [];
  const rows = await db
    .select({ row: purchaseItems, who: nameFor(me) })
    .from(purchaseItems)
    .innerJoin(members, eq(members.id, purchaseItems.memberId))
    .where(inArray(purchaseItems.purchaseId, all.map((p) => p.id)))
    .orderBy(asc(purchaseItems.createdAt), asc(purchaseItems.id));
  return all
    .map(({ id, day, owner, closedAt }) => {
      const own = rows.filter(({ row }) => row.purchaseId === id);
      const picked = own.filter(({ row }) => row.status === "picked");
      const plain = (list: typeof own) =>
        list.map(({ row, who }) => ({ id: row.id, name: row.name, quantity: row.quantity, unit: row.unit, who }));
      const people = [...new Set(picked.map(({ who }) => who))];
      return {
        id, day,
        people: people.length ? people : [owner],
        closed: closedAt !== null,
        skipped: own.length - picked.length,
        picked: plain(picked.filter(({ row }) => row.itemId)),
        extras: plain(picked.filter(({ row }) => !row.itemId)),
      };
    })
    .filter((p) => !p.closed || p.picked.length > 0 || p.extras.length > 0);
}

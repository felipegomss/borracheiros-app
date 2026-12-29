import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import { items, members, purchaseItems, purchases } from "@/db/schema";
import type { Day } from "./dates";
import type { Result } from "./members";
import { missingAmount, type Op, type Snapshot } from "./shopping-ops";

export type ListItem = {
  id: string;
  name: string;
  unit: string | null;
  quantity: number | null;
  /** Null = falta, sem quantidade definida. Zero = resolvido. */
  missing: number | null;
  taken: { name: string; quantity: number | null; day: Day }[];
};

export type ItemInput = { name: string; quantity: number | null; unit: string | null };

const DUPLICATE = "Esse item já está na lista.";

function pickedRows(db: Db, except?: string) {
  return db
    .select({
      itemId: purchaseItems.itemId, quantity: purchaseItems.quantity, day: purchases.day, name: members.name,
    })
    .from(purchaseItems)
    .innerJoin(purchases, eq(purchases.id, purchaseItems.purchaseId))
    .innerJoin(members, eq(members.id, purchaseItems.memberId))
    .where(and(eq(purchaseItems.status, "picked"), except ? ne(purchases.id, except) : undefined))
    .orderBy(asc(purchases.createdAt), asc(purchaseItems.createdAt));
}

const activeItems = (db: Db) =>
  db.select().from(items).where(isNull(items.archivedAt)).orderBy(asc(items.createdAt), asc(items.name));

export async function listItems(db: Db): Promise<ListItem[]> {
  const [all, picked] = await Promise.all([activeItems(db), pickedRows(db)]);
  return all.map(({ id, name, unit, quantity }) => {
    const taken = picked.filter((p) => p.itemId === id).map(({ name, quantity, day }) => ({ name, quantity, day }));
    return { id, name, unit, quantity, missing: missingAmount(quantity, taken), taken };
  });
}

export async function addItem(db: Db, memberId: string, input: ItemInput): Promise<Result<string>> {
  const [row] = await db.insert(items).values({ ...input, createdBy: memberId }).onConflictDoNothing().returning();
  return row ? { ok: true, value: row.id } : { ok: false, error: DUPLICATE };
}

/** Várias linhas de uma vez, na ordem em que foram escritas. Pula o que já está na lista e devolve quantos entraram. */
export async function addItems(db: Db, memberId: string, names: string[]): Promise<number> {
  const now = Date.now();
  const rows = names.map((name, i) => ({ name, quantity: null, unit: null, createdBy: memberId, createdAt: new Date(now + i) }));
  return (await db.insert(items).values(rows).onConflictDoNothing().returning({ id: items.id })).length;
}

export async function editItem(db: Db, id: string, input: ItemInput): Promise<Result<string>> {
  const [same] = await db
    .select({ id: items.id })
    .from(items)
    .where(and(sql`lower(${items.name}) = lower(${input.name})`, isNull(items.archivedAt), ne(items.id, id)))
    .limit(1);
  if (same) return { ok: false, error: DUPLICATE };
  const [row] = await db.update(items).set(input).where(and(eq(items.id, id), isNull(items.archivedAt))).returning();
  return row ? { ok: true, value: row.id } : { ok: false, error: "Esse item não está mais na lista." };
}

export async function archiveItem(db: Db, id: string): Promise<void> {
  await db.update(items).set({ archivedAt: new Date() }).where(and(eq(items.id, id), isNull(items.archivedAt)));
}

const openToday = (db: Db, day: Day) =>
  db
    .select({ id: purchases.id })
    .from(purchases)
    .where(and(isNull(purchases.closedAt), eq(purchases.day, day)))
    .orderBy(desc(purchases.createdAt))
    .limit(1);

/**
 * Vai ao mercado. Se já tem compra aberta hoje, entra nela junto com os outros;
 * `separate` abre outra. Compra esquecida aberta em outro dia é fechada.
 */
export async function openPurchase(db: Db, memberId: string, day: Day, separate = false): Promise<string> {
  return db.transaction(async (tx) => {
    // Trava curta: duas pessoas chegando juntas entram na mesma compra.
    await tx.execute(sql`select pg_advisory_xact_lock(7002)`);
    await tx.update(purchases).set({ closedAt: new Date() }).where(and(isNull(purchases.closedAt), lt(purchases.day, day)));
    const [open] = separate ? [] : await openToday(tx as unknown as Db, day);
    if (open) return open.id;
    const [created] = await tx.insert(purchases).values({ memberId, day }).returning({ id: purchases.id });
    return created!.id;
  });
}

/** Compra aberta hoje e quem está nela, pra tela da lista chamar pra entrar. */
export async function currentPurchase(db: Db, day: Day): Promise<{ id: string; people: string[] } | null> {
  const [open] = await openToday(db, day);
  const [purchase] = open ? (await listPurchases(db)).filter((p) => p.id === open.id) : [];
  return purchase ? { id: purchase.id, people: purchase.people } : null;
}

/** A compra vista por `me`: o que é meu fica em `mark`, o dos outros em `others`. */
export async function getSnapshot(db: Db, purchaseId: string, me: string): Promise<Snapshot | null> {
  const closer = alias(members, "closer");
  const [purchase] = await db
    .select({
      id: purchases.id, day: purchases.day, closedAt: purchases.closedAt, ownerId: members.id, owner: members.name, closedBy: closer.name,
    })
    .from(purchases)
    .innerJoin(members, eq(members.id, purchases.memberId))
    .leftJoin(closer, eq(closer.id, purchases.closedBy))
    .where(eq(purchases.id, purchaseId))
    .limit(1);
  if (!purchase) return null;

  const at = Date.now();
  const [base, before, rows] = await Promise.all([
    activeItems(db),
    pickedRows(db, purchaseId),
    db
      .select({ row: purchaseItems, who: members.name })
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
      .map((row) => [row.itemId!, { id: row.itemId!, name: row.name, unit: row.unit, quantity: row.quantity }]),
  );

  return {
    id: purchase.id,
    at,
    day: purchase.day,
    owner: { id: purchase.ownerId, name: purchase.owner },
    others: [...new Set(here.flatMap((row) => row.by ?? []))],
    closed: purchase.closedAt !== null,
    closedBy: purchase.closedBy,
    items: [...base, ...gone.values()].map(({ id, name, unit, quantity }) => {
      const mine = here.filter((row) => row.itemId === id);
      const picks = mine.filter((row) => row.status === "picked");
      const mark = picks.find((row) => row.by === null) ?? (picks.length ? undefined : mine[0]);
      return {
        id, name, unit, quantity,
        others: [
          ...before.filter((o) => o.itemId === id).map((o) => ({ name: o.name, quantity: o.quantity, here: false })),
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
export async function saveOps(db: Db, purchaseId: string, me: string, ops: Op[]): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Com a compra presa, os toques de todo mundo entram um de cada vez.
    const [purchase] = await tx
      .select({ id: purchases.id })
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
    return true;
  });
}

/** Fecha pra todos. Nada é apagado: marca que alguém fez sem sinal ainda pode chegar depois. */
export async function closePurchase(db: Db, purchaseId: string, me: string): Promise<void> {
  await db
    .update(purchases)
    .set({ closedAt: new Date(), closedBy: me })
    .where(and(eq(purchases.id, purchaseId), isNull(purchases.closedAt)));
}

export async function reopenPurchase(db: Db, purchaseId: string): Promise<void> {
  await db.update(purchases).set({ closedAt: null, closedBy: null }).where(eq(purchases.id, purchaseId));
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
export async function listPurchases(db: Db): Promise<PurchaseSummary[]> {
  const all = await db
    .select({ id: purchases.id, day: purchases.day, owner: members.name, closedAt: purchases.closedAt })
    .from(purchases)
    .innerJoin(members, eq(members.id, purchases.memberId))
    .orderBy(desc(purchases.day), desc(purchases.createdAt));
  if (all.length === 0) return [];
  const rows = await db
    .select({ row: purchaseItems, who: members.name })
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

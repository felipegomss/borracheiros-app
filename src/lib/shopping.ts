import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { items, members, purchaseItems, purchases } from "@/db/schema";
import type { Day } from "./dates";
import type { Result } from "./members";
import { missingAmount, type Extra, type Op, type Snapshot } from "./shopping-ops";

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
    .innerJoin(members, eq(members.id, purchases.memberId))
    .where(and(eq(purchaseItems.status, "picked"), except ? ne(purchases.id, except) : undefined))
    .orderBy(asc(purchases.createdAt));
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

/** Abre uma compra. Quem já está com uma aberta volta pra ela, então tocar duas vezes não cria duas. */
export async function openPurchase(db: Db, memberId: string, day: Day): Promise<string> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7002, hashtext(${memberId}))`);
    const [open] = await tx
      .select({ id: purchases.id })
      .from(purchases)
      .where(and(eq(purchases.memberId, memberId), isNull(purchases.closedAt)))
      .limit(1);
    if (open) return open.id;
    const [created] = await tx.insert(purchases).values({ memberId, day }).returning({ id: purchases.id });
    return created!.id;
  });
}

export async function getSnapshot(db: Db, purchaseId: string): Promise<Snapshot | null> {
  const [purchase] = await db
    .select({ id: purchases.id, day: purchases.day, closedAt: purchases.closedAt, ownerId: members.id, owner: members.name })
    .from(purchases)
    .innerJoin(members, eq(members.id, purchases.memberId))
    .where(eq(purchases.id, purchaseId))
    .limit(1);
  if (!purchase) return null;

  const [base, others, own] = await Promise.all([
    activeItems(db),
    pickedRows(db, purchaseId),
    db.select().from(purchaseItems).where(eq(purchaseItems.purchaseId, purchaseId)).orderBy(asc(purchaseItems.createdAt)),
  ]);
  const active = new Set(base.map((item) => item.id));
  // Item que saiu da lista base depois de pego continua no registro desta compra.
  const gone = own
    .filter((row) => row.itemId && !active.has(row.itemId) && row.status === "picked")
    .map((row) => ({ id: row.itemId!, name: row.name, unit: row.unit, quantity: row.quantity }));

  return {
    id: purchase.id,
    day: purchase.day,
    owner: { id: purchase.ownerId, name: purchase.owner },
    closed: purchase.closedAt !== null,
    items: [...base, ...gone].map(({ id, name, unit, quantity }) => {
      const mark = own.find((row) => row.itemId === id);
      return {
        id, name, unit, quantity,
        others: others.filter((o) => o.itemId === id).map(({ name, quantity }) => ({ name, quantity })),
        mark: mark ? { status: mark.status, quantity: mark.quantity } : null,
      };
    }),
    extras: own
      .filter((row) => !row.itemId)
      .map(({ id, name, quantity, unit }) => ({ id, name, quantity, unit })),
  };
}

/**
 * Aplica as marcas na ordem. Vale também em compra fechada: quem marcou sem sinal
 * não pode perder o que pegou só porque a compra foi fechada antes de subir.
 */
export async function saveOps(db: Db, purchaseId: string, ops: Op[]): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [purchase] = await tx
      .select({ id: purchases.id })
      .from(purchases)
      .where(eq(purchases.id, purchaseId))
      .for("update");
    if (!purchase) return false;

    for (const op of ops) {
      if (op.kind === "unmark") {
        await tx.delete(purchaseItems).where(and(eq(purchaseItems.purchaseId, purchaseId), eq(purchaseItems.itemId, op.itemId)));
      } else if (op.kind === "dropExtra") {
        await tx.delete(purchaseItems).where(
          and(eq(purchaseItems.purchaseId, purchaseId), eq(purchaseItems.id, op.id), isNull(purchaseItems.itemId)),
        );
      } else if (op.kind === "mark") {
        const [item] = await tx.select().from(items).where(eq(items.id, op.itemId)).limit(1);
        if (!item) continue;
        const change = { status: op.status, quantity: op.quantity, name: item.name, unit: item.unit };
        await tx
          .insert(purchaseItems)
          .values({ purchaseId, itemId: item.id, ...change })
          .onConflictDoUpdate({ target: [purchaseItems.purchaseId, purchaseItems.itemId], set: change });
      } else {
        const change = { name: op.name, quantity: op.quantity, unit: op.unit };
        await tx
          .insert(purchaseItems)
          .values({ id: op.id, purchaseId, itemId: null, status: "picked", ...change })
          .onConflictDoUpdate({
            target: purchaseItems.id,
            set: change,
            setWhere: and(eq(purchaseItems.purchaseId, purchaseId), isNull(purchaseItems.itemId)),
          });
      }
    }
    return true;
  });
}

/** Fecha a compra. Se nada foi pego, some: não vale guardar uma ida vazia. */
export async function closePurchase(db: Db, purchaseId: string): Promise<"closed" | "discarded"> {
  return db.transaction(async (tx) => {
    await tx.select({ id: purchases.id }).from(purchases).where(eq(purchases.id, purchaseId)).for("update");
    const [some] = await tx
      .select({ id: purchaseItems.id })
      .from(purchaseItems)
      .where(and(eq(purchaseItems.purchaseId, purchaseId), eq(purchaseItems.status, "picked")))
      .limit(1);
    if (!some) {
      await tx.delete(purchases).where(eq(purchases.id, purchaseId));
      return "discarded";
    }
    await tx.update(purchases).set({ closedAt: new Date() }).where(and(eq(purchases.id, purchaseId), isNull(purchases.closedAt)));
    return "closed";
  });
}

export async function reopenPurchase(db: Db, purchaseId: string): Promise<void> {
  await db.update(purchases).set({ closedAt: null }).where(eq(purchases.id, purchaseId));
}

export type PurchaseSummary = {
  id: string;
  day: Day;
  owner: string;
  closed: boolean;
  skipped: number;
  picked: Extra[];
  extras: Extra[];
};

export async function listPurchases(db: Db): Promise<PurchaseSummary[]> {
  const all = await db
    .select({ id: purchases.id, day: purchases.day, owner: members.name, closedAt: purchases.closedAt })
    .from(purchases)
    .innerJoin(members, eq(members.id, purchases.memberId))
    .orderBy(desc(purchases.day), desc(purchases.createdAt));
  if (all.length === 0) return [];
  const rows = await db
    .select()
    .from(purchaseItems)
    .where(inArray(purchaseItems.purchaseId, all.map((p) => p.id)))
    .orderBy(asc(purchaseItems.createdAt));
  return all.map(({ id, day, owner, closedAt }) => {
    const own = rows.filter((row) => row.purchaseId === id);
    const picked = own.filter((row) => row.status === "picked");
    return {
      id, day, owner,
      closed: closedAt !== null,
      skipped: own.length - picked.length,
      picked: picked.filter((row) => row.itemId),
      extras: picked.filter((row) => !row.itemId),
    };
  });
}

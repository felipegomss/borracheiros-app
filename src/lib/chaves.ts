import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import type { Db } from "@/db";
import { members, pixKeys } from "@/db/schema";
import type { Result } from "./members";
import { parsePix, type Pix } from "./pix";

export type PixChange = { memberId: string; label: string | null; by: string; at: Date };

/** A chave que vale de cada um. Sem linha = não tem. */
export async function currentPix(db: Db): Promise<Map<string, Pix>> {
  const rows = await db.select().from(pixKeys).where(isNotNull(pixKeys.key)).orderBy(asc(pixKeys.seq));
  return new Map(rows.map((r) => [r.memberId, { kind: r.kind!, key: r.key! }]));
}

/** Tudo o que já mudou, do mais novo pro mais antigo, sem as chaves. */
export async function pixChanges(db: Db): Promise<PixChange[]> {
  return db.select({ memberId: pixKeys.memberId, label: pixKeys.label, by: pixKeys.setBy, at: pixKeys.createdAt }).from(pixKeys).orderBy(desc(pixKeys.seq));
}

/** Só o dono da chave ou quem cuida do grupo. Campo vazio tira a chave. */
export async function savePix(db: Db, by: { id: string; isAdmin: boolean }, memberId: string, kind: string, typed: string): Promise<Result<null>> {
  if (by.id !== memberId && !by.isAdmin) return { ok: false, error: "Só a própria pessoa pode mudar essa chave." };
  const parsed = typed.trim() ? parsePix(kind, typed) : null;
  if (parsed && !parsed.ok) return parsed;
  const next = parsed?.value ?? null;
  return db.transaction(async (tx) => {
    // Segura a pessoa: duas mudanças juntas entram em fila e nunca sobram duas chaves valendo.
    const [person] = await tx.select({ id: members.id }).from(members).where(eq(members.id, memberId)).for("update");
    if (!person) return { ok: false as const, error: "Não achei essa pessoa. Atualiza a página." };
    const mine = and(eq(pixKeys.memberId, memberId), isNotNull(pixKeys.key));
    const [now] = await tx.select().from(pixKeys).where(mine);
    if (now?.key === next?.key && now?.kind === next?.kind) return { ok: true as const, value: null };
    await tx.update(pixKeys).set({ key: null }).where(mine);
    await tx.insert(pixKeys).values({ memberId, kind: next?.kind, key: next?.key, label: next?.label, setBy: by.id, createdAt: new Date() });
    return { ok: true as const, value: null };
  });
}

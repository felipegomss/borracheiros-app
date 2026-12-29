"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/folha";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { today } from "@/lib/dates";
import * as f from "@/lib/forms";
import { addItem, addItems, archiveItem, closePurchase, editItem, openPurchase, reopenPurchase } from "@/lib/shopping";

const itemForm = z.object({
  id: f.optionalId,
  nome: f.text(60, "Escreve o nome do item."),
  quantidade: f.quantity,
  unidade: f.unit,
});

export async function saveItem(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requireMember();
  const db = await getDb();
  const id = f.optionalId.safeParse(form.get("id"));

  if (form.get("apagar")) {
    if (id.data) await archiveItem(db, id.data);
  } else {
    const lines = String(form.get("nome") ?? "").split("\n").map((line) => line.replace(/^\s*[*•-]\s*/, "").trim()).filter(Boolean);
    if (!id.data && lines.length > 1) {
      const names = z.array(f.text(60, "Escreve o nome do item.")).max(200, "Põe até 200 itens por vez.").safeParse(lines);
      if (!names.success) return f.failure(names.error);
      if ((await addItems(db, me.id, names.data)) === 0) return { ok: false, error: "Todos esses já estão na lista." };
      revalidatePath("/", "layout");
      return { ok: true };
    }
    const parsed = itemForm.safeParse(Object.fromEntries(form));
    if (!parsed.success) return f.failure(parsed.error);
    const input = { name: parsed.data.nome, quantity: parsed.data.quantidade, unit: parsed.data.quantidade === null ? null : parsed.data.unidade };
    const saved = parsed.data.id ? await editItem(db, parsed.data.id, input) : await addItem(db, me.id, input);
    if (!saved.ok) return saved;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Entra na compra que já está aberta hoje, ou abre uma. */
export async function goShopping(form: FormData): Promise<void> {
  const me = await requireMember();
  const id = await openPurchase(await getDb(), me.id, today(), form.has("separada"));
  revalidatePath("/", "layout");
  redirect(`/compras/${id}`);
}

export async function finishPurchase(id: string): Promise<void> {
  const me = await requireMember();
  if (z.uuid().safeParse(id).success) await closePurchase(await getDb(), id, me.id);
  revalidatePath("/", "layout");
  redirect("/compras");
}

export async function continuePurchase(form: FormData): Promise<void> {
  await requireMember();
  const id = z.uuid().parse(form.get("id"));
  await reopenPurchase(await getDb(), id);
  revalidatePath("/", "layout");
  redirect(`/compras/${id}`);
}

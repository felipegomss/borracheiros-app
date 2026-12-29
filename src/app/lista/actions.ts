"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { today } from "@/lib/dates";
import { closePurchase, openPurchase, reopenPurchase } from "@/lib/shopping";

/** Entra na compra que já está aberta hoje, ou abre uma. */
export async function goShopping(form: FormData): Promise<void> {
  const me = await requireMember();
  const id = await openPurchase(await getDb(), me.id, today(), form.has("separada"));
  revalidatePath("/", "layout");
  redirect(`/compras/${id}`);
}

/** Quem fecha agora é a rota da compra. Fica pras telas abertas antes disso. */
export async function finishPurchase(id: string): Promise<void> {
  const me = await requireMember();
  const kept = z.uuid().safeParse(id).success && (await closePurchase(await getDb(), id, me.id));
  revalidatePath("/", "layout");
  redirect(kept ? "/compras" : "/lista");
}

export async function continuePurchase(form: FormData): Promise<void> {
  const me = await requireMember();
  const id = z.uuid().parse(form.get("id"));
  await reopenPurchase(await getDb(), id, me.id);
  revalidatePath("/", "layout");
  redirect(`/compras/${id}`);
}

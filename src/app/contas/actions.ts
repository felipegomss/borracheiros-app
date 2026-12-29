"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import * as f from "@/lib/forms";
import { payTransfer, removeExpense, saveExpense, undoPayment } from "@/lib/money";

export type MoneyState = { error: string } | null;

const share = z.object({ memberId: z.uuid(), cents: z.number().int().min(0) });
const base = {
  id: z.uuid().optional(),
  description: f.text(60, "Escreve o que foi."),
  cents: z.number().int().positive("Coloca o valor."),
  paidBy: z.uuid("Diz quem pagou."),
  day: f.day,
  turn: z.number().int().min(0).max(1_000_000),
};
const expense = z.discriminatedUnion("split", [
  z.object({ ...base, split: z.literal("equal"), memberIds: z.array(z.uuid()).max(100) }),
  z.object({ ...base, split: z.literal("custom"), shares: z.array(share).max(100) }),
]);

export async function submitExpense(input: z.input<typeof expense>): Promise<MoneyState> {
  const me = await requireMember();
  const parsed = expense.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confere os campos." };
  const { id, ...fields } = parsed.data;
  const saved = await saveExpense(await getDb(), me.id, fields, id);
  if (!saved.ok) return { error: saved.error };
  revalidatePath("/", "layout");
  redirect(id ? `/contas/gastos/${id}` : "/contas");
}

export async function deleteExpense(id: string): Promise<void> {
  const me = await requireMember();
  await removeExpense(await getDb(), me.id, z.uuid().parse(id));
  revalidatePath("/", "layout");
  redirect("/contas/gastos");
}

const transfer = z.object({ from: z.uuid(), to: z.uuid(), cents: z.coerce.number().int().positive() });

export async function markPaid(_prev: MoneyState, form: FormData): Promise<MoneyState> {
  const me = await requireMember();
  const parsed = transfer.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Atualiza a página e tenta de novo." };
  const paid = await payTransfer(await getDb(), me.id, parsed.data);
  revalidatePath("/", "layout");
  return paid.ok ? null : { error: paid.error };
}

export async function undoPaid(_prev: MoneyState, form: FormData): Promise<MoneyState> {
  const me = await requireMember();
  const undone = await undoPayment(await getDb(), me.id, z.uuid().parse(form.get("id")));
  revalidatePath("/", "layout");
  return undone.ok ? null : { error: undone.error };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/components/folha";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import * as f from "@/lib/forms";
import { markTask, removeEvent, removeMeal, removeTask, saveEvent, saveMeal, saveTask, SLOTS, type Slot } from "@/lib/plans";

const eventForm = z.object({ id: f.optionalId, dia: f.day, hora: f.time, titulo: f.text(60, "Escreve o que vai rolar."), nota: f.optionalText(120) });
const mealForm = z.object({
  id: f.optionalId, dia: f.optionalDay,
  refeicao: z.preprocess((v) => v || null, z.enum(Object.keys(SLOTS) as [Slot, ...Slot[]], "Escolhe a refeição.").nullable()),
  prato: f.text(60, "Escreve o que vão comer."), nota: f.optionalText(120),
});
const taskForm = z.object({ id: f.optionalId, dia: f.day, titulo: f.text(80, "Escreve a tarefa."), quem: z.array(z.uuid()).max(100) });

/** Mesma forma pras três folhas: ou apaga, ou confere os campos e salva. */
async function submit<S extends z.ZodType<{ id?: string }>>(
  form: FormData,
  schema: S,
  save: (input: z.output<S>, memberId: string) => Promise<unknown>,
  remove: (id: string) => Promise<unknown>,
): Promise<FormState> {
  const me = await requireMember();
  if (form.get("apagar")) {
    const id = z.uuid().safeParse(form.get("id"));
    if (id.success) await remove(id.data);
  } else {
    const parsed = schema.safeParse({ ...Object.fromEntries(form), quem: form.getAll("quem") });
    if (!parsed.success) return f.failure(parsed.error);
    await save(parsed.data, me.id);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function submitEvent(_prev: FormState, form: FormData): Promise<FormState> {
  const db = await getDb();
  return submit(form, eventForm, (v, me) => saveEvent(db, me, { day: v.dia, time: v.hora, title: v.titulo, note: v.nota }, v.id), (id) => removeEvent(db, id));
}

export async function submitMeal(_prev: FormState, form: FormData): Promise<FormState> {
  const db = await getDb();
  return submit(form, mealForm, (v, me) => saveMeal(db, me, { day: v.dia, slot: v.refeicao, dish: v.prato, note: v.nota }, v.id), (id) => removeMeal(db, id));
}

export async function submitTask(_prev: FormState, form: FormData): Promise<FormState> {
  const db = await getDb();
  return submit(form, taskForm, (v, me) => saveTask(db, me, { day: v.dia, title: v.titulo, memberIds: v.quem }, v.id), (id) => removeTask(db, id));
}

export async function toggleTask(form: FormData): Promise<void> {
  const me = await requireMember();
  await markTask(await getDb(), me.id, z.uuid().parse(form.get("id")), form.get("feita") === "1");
  revalidatePath("/", "layout");
}

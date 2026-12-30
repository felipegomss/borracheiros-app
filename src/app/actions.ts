"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import type { FormState } from "@/components/folha";
import { currentMember, remember, requireMember, sessionToken, signOut } from "@/lib/auth";
import { isValidInvite } from "@/lib/invite";
import { savePix } from "@/lib/chaves";
import { changePassword, clearPassword, createPassword, findMember, signInWith } from "@/lib/members";

export type EnterState = { error: string } | null;

const BAD_INVITE = "Esse convite não vale mais. Pede o link novo pro grupo.";
const text = (form: FormData, name: string) => String(form.get(name) ?? "");

/** Pelo convite: a pessoa escolhe o nome na lista e entra, ou cria a senha se ainda não tem. */
export async function enter(_prev: EnterState, form: FormData): Promise<EnterState> {
  if (!isValidInvite(form.get("codigo"))) return { error: BAD_INVITE };
  const id = z.uuid().safeParse(form.get("memberId"));
  if (!id.success) return { error: "Escolhe seu nome na lista." };

  const db = await getDb();
  const password = text(form, "senha");
  const session = form.get("nova") ? await createPassword(db, id.data, password) : await signInWith(db, id.data, password);
  if (!session.ok) return { error: session.error };
  await remember(session.value);
  redirect("/");
}

/** Sem o convite: só entra quem já tem senha, e a lista de nomes não aparece. */
export async function login(_prev: EnterState, form: FormData): Promise<EnterState> {
  const db = await getDb();
  const member = await findMember(db, text(form, "nome").slice(0, 100));
  if (member && !member.hasPassword) return { error: "Falta criar a sua senha. Abre o link de convite do grupo." };
  // Mesmo recado pra nome e pra senha errada: não entrega quem é do grupo.
  const session = member ? await signInWith(db, member.id, text(form, "senha")) : null;
  if (!session?.ok) return { error: session?.error ?? "Nome ou senha não batem. Confere e tenta de novo." };
  await remember(session.value);
  redirect("/");
}

export async function changeMyPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requireMember();
  const result = await changePassword(await getDb(), me.id, text(form, "atual"), text(form, "nova"), (await sessionToken())!);
  return result.ok ? { ok: true } : result;
}

/** A própria pessoa ou quem cuida do grupo. Quem não pode é barrado em savePix. */
export async function changePix(memberId: string, form: FormData): Promise<FormState> {
  const me = await requireMember();
  // Em branco tira a chave; campo que nem veio é tela com defeito, e não pode apagar nada.
  if (!z.uuid().safeParse(memberId).success || form.get("chave") === null) return { ok: false, error: "Atualiza a página e tenta de novo." };
  const saved = await savePix(await getDb(), me, memberId, text(form, "tipo"), text(form, "chave").slice(0, 200));
  if (!saved.ok) return saved;
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function resetPassword(memberId: string): Promise<void> {
  const me = await currentMember();
  if (!me?.isAdmin || memberId === me.id || !z.uuid().safeParse(memberId).success) return;
  await clearPassword(await getDb(), memberId);
  revalidatePath("/grupo");
}

export async function leave(): Promise<void> {
  await signOut();
}

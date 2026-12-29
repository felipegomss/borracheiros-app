"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { signIn, signOut } from "@/lib/auth";
import { isValidInvite } from "@/lib/invite";
import { addMember } from "@/lib/members";

export type EnterState = { error: string } | null;

const BAD_INVITE = "Esse convite não vale mais. Pede o link novo pro grupo.";

/** Entra com um nome novo ou com um nome que já está na lista (`memberId`). */
export async function enter(_prev: EnterState, form: FormData): Promise<EnterState> {
  if (!isValidInvite(form.get("codigo"))) return { error: BAD_INVITE };

  const picked = form.get("memberId");
  let memberId: string;
  if (picked) {
    const id = z.uuid().safeParse(picked);
    if (!id.success) return { error: "Não achei essa pessoa. Atualiza a página e tenta de novo." };
    memberId = id.data;
  } else {
    const created = await addMember(await getDb(), form.get("nome"));
    if (!created.ok) return { error: created.error };
    memberId = created.value.id;
  }

  if (!(await signIn(memberId))) return { error: "Não achei essa pessoa. Atualiza a página e tenta de novo." };
  redirect("/");
}

/** Aceita o link inteiro ou só o código. */
export async function openInvite(_prev: EnterState, form: FormData): Promise<EnterState> {
  const code = String(form.get("convite") ?? "").trim().replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").at(-1);
  if (!isValidInvite(code)) return { error: BAD_INVITE };
  redirect(`/entrar/${encodeURIComponent(code)}`);
}

export async function leave(): Promise<void> {
  await signOut();
  redirect("/");
}

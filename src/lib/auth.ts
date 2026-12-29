import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, hasDatabase } from "@/db";
import { closeSession, memberByToken, SESSION_DAYS } from "./members";

const COOKIE = "borracheiros_sessao";

export const sessionToken = async () => (await cookies()).get(COOKIE)?.value;

/** Quem está usando este aparelho. Toda página e toda action com dados do grupo começa por aqui. */
export const currentMember = cache(async () => {
  const token = await sessionToken();
  if (!token || !hasDatabase) return null;
  return memberByToken(await getDb(), token);
});

/** Guarda neste aparelho a sessão aberta por `lib/members`. A que estava antes acaba, e com ela os avisos de quem a abriu. */
export async function remember(token: string): Promise<void> {
  const before = await sessionToken();
  if (before) await closeSession(await getDb(), before);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await closeSession(await getDb(), token);
  jar.delete(COOKIE);
}

/** Para páginas e actions que só existem para quem é do grupo. */
export async function requireMember() {
  const me = await currentMember();
  if (!me) redirect("/");
  return me;
}

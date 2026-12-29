import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, hasDatabase } from "@/db";
import { closeSession, memberByToken, openSession, SESSION_DAYS } from "./members";

const COOKIE = "borracheiros_sessao";

/** Quem está usando este aparelho. Toda página e toda action com dados do grupo começa por aqui. */
export const currentMember = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !hasDatabase) return null;
  return memberByToken(await getDb(), token);
});

export async function signIn(memberId: string): Promise<boolean> {
  const token = await openSession(await getDb(), memberId);
  if (!token) return false;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return true;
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

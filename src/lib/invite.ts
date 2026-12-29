import { createHash, timingSafeEqual } from "node:crypto";

const MIN_LENGTH = 16;

/** Código atual do convite, ou null se não estiver configurado. */
export function inviteCode(): string | null {
  const code = process.env.INVITE_CODE?.trim();
  if (code && code.length >= MIN_LENGTH) return code;
  return process.env.NODE_ENV === "production" ? null : "convite-local-dev";
}

const digest = (value: string) => createHash("sha256").update(value).digest();

export function isValidInvite(code: unknown): code is string {
  const expected = inviteCode();
  if (!expected || typeof code !== "string") return false;
  return timingSafeEqual(digest(code), digest(expected));
}

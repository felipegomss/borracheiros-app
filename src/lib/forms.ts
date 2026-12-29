import { z } from "zod";
import type { FormState } from "@/components/folha";
import { isDay } from "./dates";
import { parseQuantity, UNITS } from "./units";

const clean = (value: unknown) => (typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "");

export const text = (max: number, empty: string) =>
  z.preprocess(clean, z.string().min(1, empty).max(max, `Usa até ${max} letras.`));
export const optionalText = (max: number) =>
  z.preprocess(clean, z.string().max(max, `Usa até ${max} letras.`)).transform((v) => v || null);
export const day = z.string().refine(isDay, "Escolhe um dia válido.");
export const optionalDay = z.union([z.literal("").transform(() => null), day]);
export const time = z.union([z.literal("").transform(() => null), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Confere a hora.")]);
export const optionalId = z.preprocess((v) => v || undefined, z.uuid().optional());
/** Em branco vale: nem todo item tem quantidade. */
export const quantity = z.unknown().transform((value, ctx) => {
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = parseQuantity(value);
  if (parsed === null) {
    ctx.addIssue({ code: "custom", message: "Confere a quantidade." });
    return z.NEVER;
  }
  return parsed;
});
export const unit = z.enum(UNITS, "Escolhe a unidade.");

export const failure = (error: z.ZodError): FormState => ({ ok: false, error: error.issues[0]?.message ?? "Confere os campos." });

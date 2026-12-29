import { z } from "zod";
import { isDay } from "./dates";

const clean = (value: unknown) => (typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "");

export const text = (max: number, empty: string) =>
  z.preprocess(clean, z.string().min(1, empty).max(max, `Usa até ${max} letras.`));
export const day = z.string().refine(isDay, "Escolhe um dia válido.");

const PLURAL = {
  un: "un", kg: "kg", g: "g", L: "L", pacote: "pacotes", garrafa: "garrafas", lata: "latas",
  caixa: "caixas", saco: "sacos", bandeja: "bandejas", dúzia: "dúzias",
} as const;

export type Unit = keyof typeof PLURAL;
export const UNITS = Object.keys(PLURAL) as [Unit, ...Unit[]];

export const unitLabel = (unit: string | null, quantity: number) =>
  unit === null ? "" : quantity > 1 && unit in PLURAL ? PLURAL[unit as Unit] : unit;

export const amountLabel = (quantity: number) => quantity.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
/** Sem quantidade, não escreve nada: na lista do grupo nem todo item tem número. */
export const quantityLabel = (quantity: number | null, unit: string | null) =>
  quantity === null ? "" : `${amountLabel(quantity)} ${unitLabel(unit, quantity)}`.trim();

/** Quantidade tem no máximo duas casas; arredondar aqui evita 0,30000000000000004. */
export const round = (quantity: number) => Math.round(quantity * 100) / 100;

export function parseQuantity(raw: unknown): number | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const value = Number(String(raw).trim().replace(",", "."));
  const rounded = round(value);
  return Number.isFinite(value) && rounded > 0 && rounded <= 9999 ? rounded : null;
}

/** Quanto o + e o − mudam: meio em meio no peso e litro, de 50 em 50 nas gramas. */
export const stepFor = (unit: string | null) => (unit === "kg" || unit === "L" ? 0.5 : unit === "g" ? 50 : 1);

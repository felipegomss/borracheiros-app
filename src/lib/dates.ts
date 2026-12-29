/** Dias são texto "AAAA-MM-DD" e horas "HH:MM", sempre no fuso da viagem. */
const ZONE = "America/Bahia";

export type Day = string;

export function today(now = new Date()): Day {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(now);
}

export function clock(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" }).format(now);
}

export function isDay(value: unknown): value is Day {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const utc = (day: Day) => new Date(`${day}T00:00:00Z`);

export function addDays(day: Day, amount: number): Day {
  return new Date(utc(day).getTime() + amount * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
}

const part = (day: Day, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(utc(day));

export const weekday = (day: Day) => part(day, { weekday: "short" }).replace(".", "");
export const dayNumber = (day: Day) => String(Number(day.slice(8)));
export const shortDate = (day: Day) => `${day.slice(8)}/${day.slice(5, 7)}`;
export const longDate = (day: Day) => `${part(day, { weekday: "long" })}, ${shortDate(day)}`;

/** "09:00" vira "9h", "20:30" vira "20h30". */
export function shortTime(time: string): string {
  const [h = "", m = ""] = time.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

export function until(time: string, now: string): string {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const left = minutes(time) - minutes(now);
  if (left <= 0) return "agora";
  if (left < 60) return `daqui a ${left} min`;
  const rest = left % 60;
  return `daqui a ${Math.floor(left / 60)}h${rest ? String(rest).padStart(2, "0") : ""}`;
}

const LONGEST_TRIP = 60;

/** Dias da régua: do primeiro ao último marcado, com os vazios do meio. Sem nada marcado, hoje e os três seguintes. */
export function tripDays(marked: Day[], now: Day): Day[] {
  if (marked.length === 0) return [0, 1, 2, 3].map((n) => addDays(now, n));
  const days = [...new Set(marked)].sort();
  const length = daysBetween(days[0]!, days.at(-1)!) + 1;
  // Uma data digitada errada não pode virar uma régua de um ano inteiro.
  return length > LONGEST_TRIP ? days : Array.from({ length }, (_, i) => addDays(days[0]!, i));
}

/** Dia que abre primeiro: o pedido, senão hoje, senão o próximo, senão o último. */
export function pickDay(days: Day[], asked: unknown, now: Day): Day {
  if (isDay(asked)) return asked;
  return days.find((day) => day >= now) ?? days.at(-1) ?? now;
}

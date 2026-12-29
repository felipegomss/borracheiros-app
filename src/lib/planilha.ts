import { type AuditEvent, type Entry, linesOf } from "./audit";
import { clock, today, type Day } from "./dates";
import type { Cents } from "./split";

const HEADER = [
  "Número", "Registro", "Situação", "Dia", "Descrição", "Divisão", "Pessoa",
  "Pagou", "Deve", "Efeito no saldo", "Gravado por", "Gravado em", "Apagado por", "Apagado em",
];

/** 34250 vira "342,50": vírgula e sem ponto, que é como o Excel e o Google Sheets em português leem número. */
const money = (cents: Cents) => `${cents < 0 ? "-" : ""}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, "0")}`;
const date = (day: Day) => day.split("-").reverse().join("/");
const moment = (at: Date) => `${date(today(at))} ${clock(at)}`;

/** Texto que começa com = + - @ viraria fórmula na planilha; o apóstrofo segura. */
const text = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/**
 * Uma linha por pessoa em cada registro. Somar "Efeito no saldo" de uma pessoa dá o
 * saldo dela no app. Versões antigas e registros apagados também vão, com efeito zero.
 */
export function toCsv(entries: Entry[], name: (id: string) => string): string {
  const rows = entries.flatMap((entry) => {
    const saved = entry.events.filter((e): e is AuditEvent & { after: NonNullable<AuditEvent["after"]> } => e.after !== null);
    const gone = entry.events.find((e) => e.action === "apagou");
    return saved.flatMap((event, i) => {
      const last = i === saved.length - 1;
      const counts = last && entry.status === "vale";
      const version = event.after;
      const gasto = version.kind === "gasto";
      return linesOf(version).map((line) => [
        String(entry.number),
        gasto ? "Gasto" : "Transferência",
        counts ? "Vale" : last ? "Apagado" : "Versão antiga",
        date(version.day),
        text(gasto ? version.description : `${name(version.from)} pagou ${name(version.to)}`),
        gasto ? (version.split === "equal" ? "Partes iguais" : "Valores diferentes") : "",
        text(name(line.memberId)),
        money(line.paid),
        money(line.owes),
        money(counts ? line.paid - line.owes : 0),
        text(name(event.by)),
        moment(event.at),
        gone && last ? text(name(gone.by)) : "",
        gone && last ? moment(gone.at) : "",
      ]);
    });
  });
  // A marca no começo faz o Excel ler os acentos; ponto e vírgula é o separador do Excel em português.
  return `\uFEFF${[HEADER, ...rows].map((row) => row.join(";")).join("\r\n")}\r\n`;
}

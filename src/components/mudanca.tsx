import { Seta } from "./tela";
import type { AuditEvent, Version } from "@/lib/audit";
import { clock, shortDate, today } from "@/lib/dates";
import { formatReais } from "@/lib/split";

type Who = (id: string) => string;

const title = (v: Version & { kind: "transferencia" }, who: Who) => `${who(v.from)} pagou ${who(v.to)}`;

/** O que está gravado, campo por campo, pra comparar o antes com o depois. */
function fields(v: Version, who: Who): [string, string][] {
  if (v.kind === "transferencia") return [["Valor", formatReais(v.cents)], ["Quem pagou", who(v.from)], ["Quem recebeu", who(v.to)]];
  return [
    ["O quê", v.description],
    ["Valor", formatReais(v.cents)],
    ["Quem pagou", who(v.paidBy)],
    ["Dia", shortDate(v.day)],
    ["Divisão", v.split === "equal" ? "partes iguais" : "valores diferentes"],
    ...v.shares.map((s): [string, string] => [who(s.memberId) === "você" ? "Sua parte" : `Parte de ${who(s.memberId)}`, formatReais(s.cents)]),
  ];
}

function headline({ action, by }: AuditEvent, v: Version, who: Who): string {
  if (v.kind === "gasto") return `${who(by)} ${action} ${v.description}`;
  if (action === "apagou") return `${who(by)} desfez: ${title(v, who)}`;
  return by === v.from ? `${who(by)} marcou que pagou ${who(v.to)}` : `${who(by)} marcou que recebeu de ${who(v.from)}`;
}

/** Uma linha do histórico: quem, quando, e tudo o que ficou gravado. */
export function Mudanca({ event, who, open = false }: { event: AuditEvent; who: Who; open?: boolean }) {
  const version = (event.after ?? event.before)!;
  const before = new Map(event.before ? fields(event.before, who) : []);
  const after = new Map(event.after ? fields(event.after, who) : []);
  const rows = [...new Set([...after.keys(), ...before.keys()])].filter((key) => event.action !== "mudou" || before.get(key) !== after.get(key));
  return (
    <details open={open} className="group">
      <summary className="block py-3">
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0 text-lg leading-tight font-semibold break-words first-letter:uppercase">
            {headline(event, version, who)}
          </span>
          <span className="shrink-0 font-semibold tabular-nums">{formatReais(version.cents)}</span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-4 text-[0.9375rem] text-tinta-suave">
          <span>{shortDate(today(event.at))}, {clock(event.at)}</span><Seta />
        </span>
      </summary>
      {rows.length === 0 ? <p className="pb-3">Salvou sem mudar nada.</p> : (
        <dl className="pb-3">
          {rows.map((key) => (
            <div key={key} className="flex justify-between gap-4 py-1">
              <dt className="min-w-0 text-tinta-suave">{key}</dt>
              <dd className="text-right font-semibold break-words tabular-nums">
                {event.action === "mudou"
                  ? <><s className="font-medium text-tinta-suave">{before.get(key) ?? "fora"}</s><span className="sr-only"> virou </span> {after.get(key) ?? "fora"}</>
                  : (after.get(key) ?? before.get(key))}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}

export const names = (people: { id: string; name: string }[], me: string): Who => (id) => (id === me ? "você" : (people.find((p) => p.id === id)?.name ?? "alguém"));

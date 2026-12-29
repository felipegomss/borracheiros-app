import type { Metadata } from "next";
import Link from "next/link";
import { Atualizar } from "@/components/atualizar";
import { names } from "@/components/mudanca";
import { Acoes, Tela } from "@/components/tela";
import { Valor } from "@/components/valor";
import { getDb } from "@/db";
import { getAudit, statement, type StatementLine } from "@/lib/audit";
import { requireMember } from "@/lib/auth";
import { shortDate } from "@/lib/dates";
import { listMembers } from "@/lib/members";
import { shortName } from "@/lib/nomes";
import { formatReais } from "@/lib/split";

export const metadata: Metadata = { title: "Extrato" };

const signed = (cents: number) => (cents > 0 ? `+ ${formatReais(cents)}` : cents < 0 ? `- ${formatReais(-cents)}` : formatReais(0));

function Linha({ line: { entry, paid, owes, balance }, who }: { line: StatementLine; who: (id: string) => string }) {
  const v = entry.current;
  const how = v.kind === "transferencia" ? "" : [paid && `pagou ${formatReais(paid)}`, !owes ? "não dividiu" : paid ? `parte de ${formatReais(owes)}` : `parte dos ${formatReais(v.cents)}`].filter(Boolean).join(", ");
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 text-lg leading-tight font-semibold break-words first-letter:uppercase">{v.kind === "gasto" ? v.description : `${who(v.from)} pagou ${who(v.to)}`}</span>
        <span className="shrink-0 text-lg font-bold tabular-nums">{signed(paid - owes)}</span>
      </span>
      <span className="mt-0.5 flex items-baseline justify-between gap-4 text-[0.9375rem] text-tinta-suave">
        <span className="min-w-0">{shortDate(v.day)}{how && `, ${how}`}</span>
        <span className="shrink-0 tabular-nums">saldo {signed(balance)}</span>
      </span>
    </>
  );
  return <li>{v.kind === "gasto" ? <Link href={`/contas/gastos/${entry.id}`} className="block py-3">{body}</Link> : <div className="py-3">{body}</div>}</li>;
}

export default async function StatementPage({ searchParams }: { searchParams: Promise<{ de?: string | string[] }> }) {
  const me = await requireMember();
  const db = await getDb();
  const [entries, people, { de }] = await Promise.all([getAudit(db), listMembers(db), searchParams]);
  const person = people.find((p) => p.id === de) ?? me;
  const mine = person.id === me.id;
  const lines = statement(entries, person.id);
  const balance = lines.at(-1)?.balance ?? 0;

  return (
    <Tela
      section="contas"
      band={
        <Acoes>
          <Link href="/contas" className="botao botao-vazado">Acerto</Link>
          <Link href="/contas/historico" className="botao botao-cal flex-1">Histórico</Link>
        </Acoes>
      }
    >
      <Atualizar />
      <nav aria-label="Pessoas" className="overflow-x-auto pt-2 [scrollbar-width:none]">
        <ul className="flex gap-1 px-4">
          {[me, ...people.filter((p) => p.id !== me.id)].map((p) => (
            <li key={p.id} className="shrink-0">
              <Link href={`/contas/extrato?de=${p.id}`} replace scroll={false} aria-current={p.id === person.id ? "page" : undefined} className={`flex min-h-12 items-center rounded-xs px-3.5 font-bold ${p.id === person.id ? "bg-etiqueta" : ""}`}>
                {p.id === me.id ? "Você" : people.filter((o) => shortName(o) === shortName(p)).length > 1 ? p.name : shortName(p)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <header className="px-5 pt-5 pb-5">
        <h1 className="letreiro text-[2rem] break-words uppercase">
          {mine ? "Você" : person.name} {balance > 0 ? "tem a receber" : balance < 0 ? "deve" : "tá quite"}
        </h1>
        {balance !== 0 && <Valor cents={Math.abs(balance)} fit={4} className="mt-3 text-secao" />}
      </header>
      {lines.length === 0 ? <p className="px-5 text-lg">Nenhum gasto ou transferência até agora.</p> : (
        <ul className="mx-5 divide-y divide-linha border-y border-linha">
          {lines.toReversed().map((line) => <Linha key={line.entry.id} line={line} who={names(people, me.id)} />)}
        </ul>
      )}
    </Tela>
  );
}

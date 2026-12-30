import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Atualizar } from "@/components/atualizar";
import { Soma } from "@/components/casal";
import { names } from "@/components/mudanca";
import { list } from "@/components/conta-aberta";
import { Acoes, Tela } from "@/components/tela";
import { Valor } from "@/components/valor";
import { getDb } from "@/db";
import { getAudit, statement, type StatementLine } from "@/lib/audit";
import { requireMember } from "@/lib/auth";
import { walletsOf } from "@/lib/casal";
import { shortDate } from "@/lib/dates";
import { listMembers, type Member } from "@/lib/members";
import { getMoney } from "@/lib/money";
import { formatReais, signedReais, type Transfer } from "@/lib/split";

export const metadata: Metadata = { title: "Saldos" };

function Linha({ line: { entry, paid, owes, balance }, who }: { line: StatementLine; who: (id: string) => string }) {
  const v = entry.current;
  const how = v.kind === "transferencia" ? "" : [paid && `pagou ${formatReais(paid)}`, !owes ? "não dividiu" : paid ? `parte de ${formatReais(owes)}` : `parte dos ${formatReais(v.cents)}`].filter(Boolean).join(", ");
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 text-lg leading-tight font-semibold break-words first-letter:uppercase">{v.kind === "gasto" ? v.description : `${who(v.from)} pagou ${who(v.to)}`}</span>
        <span className="shrink-0 text-lg font-bold tabular-nums">{signedReais(paid - owes)}</span>
      </span>
      <span className="mt-0.5 flex items-baseline justify-between gap-4 text-[0.9375rem] text-tinta-suave">
        <span className="min-w-0">{shortDate(v.day)}{how && `, ${how}`}</span>
        <span className="shrink-0 tabular-nums">saldo {signedReais(balance)}</span>
      </span>
    </>
  );
  return <li>{v.kind === "gasto" ? <Link href={`/contas/gastos/${entry.id}`} className="block py-3">{body}</Link> : <div className="py-3">{body}</div>}</li>;
}

type TodosProps = { people: Member[]; saldo: Map<string, number>; juntos: Map<string, number>; transfers: Transfer[]; who: (id: string) => string };

/** Todo mundo de uma vez: os Pix que faltam, cada um com a explicação, e o saldo de cada pessoa. Um casal vem junto, com a conta dos dois embaixo. */
function Todos({ people, saldo, juntos, transfers, who }: TodosProps) {
  const { of, together } = walletsOf(people);
  const both = (id: string) => list(together(id).map((p) => who(p.id)));
  const rows = people.filter((p) => of(p.id) === p.id)
    .map((p) => ({ id: p.id, side: together(p.id), balance: juntos.get(p.id) ?? 0}))
    .sort((a, b) => b.balance - a.balance);
  return (
    <>
      <header className="px-5 pt-5 pb-3">
        <h1 className="letreiro text-[2.875rem] text-secao">SALDOS</h1>
      </header>
      {transfers.length > 0 && (
        <section className="px-5 pb-7">
          <h2 className="font-bold">Pix que faltam</h2>
          <p className="pb-3">Toca num deles pra ver por que é esse valor.</p>
          <ul className="divide-y divide-linha border-y border-linha">
            {transfers.map((t) => (
              <li key={`${t.from}${t.to}`}>
                <Link href={`/contas/porque?de=${t.from}&pra=${t.to}`} className="flex min-h-15 items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 leading-snug break-words first-letter:uppercase"><b className="font-semibold">{both(t.from)}</b> {together(t.from).length > 1 ? "pagam" : "paga"} <b className="font-semibold">{both(t.to)}</b></span>
                  <span className="shrink-0 text-lg font-bold tabular-nums">{formatReais(t.cents)}</span>
                  <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-secao" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="px-5">
        <h2 className="font-bold">Saldo de cada um</h2>
        <p className="pb-3">Toca num nome pra ver a conta.</p>
      </div>
      <ul className="mx-5 divide-y divide-linha border-y border-linha">
        {rows.map(({ id, side, balance }) => {
          const couple = side.length > 1;
          const line = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block text-lg leading-tight font-semibold break-words first-letter:uppercase">{both(id)}</span>
                <span className="block text-[0.9375rem] text-tinta-suave">
                  {couple && "Acertam juntos: "}
                  {balance < 0 ? (couple ? "devem" : "deve") : balance > 0 ? (couple ? "têm a receber" : "tem a receber") : couple ? "tão quites" : "tá quite"}
                </span>
              </span>
              <span className={`shrink-0 text-lg font-bold tabular-nums ${balance < 0 ? "text-alerta" : balance > 0 ? "text-secao" : ""}`}>{signedReais(balance)}</span>
            </>
          );
          return (
            <li key={id}>
              {couple ? (
                <>
                  <div className="flex min-h-17 items-center gap-3 py-2 pr-8">{line}</div>
                  <Soma people={side} saldo={saldo} who={who} className="mb-3 border-l-4 border-linha pl-4" />
                </>
              ) : (
                <Link href={`/contas/extrato?de=${id}`} className="flex min-h-17 items-center gap-3 py-2">
                  {line}
                  <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-secao" />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default async function BalancesPage({ searchParams }: { searchParams: Promise<{ de?: string | string[] }> }) {
  const me = await requireMember();
  const db = await getDb();
  const [{ saldo, juntos, transfers }, entries, people, { de }] = await Promise.all([getMoney(db), getAudit(db), listMembers(db), searchParams]);
  const who = names(people, me.id);
  const person = people.find((p) => p.id === de);
  const lines = person ? statement(entries, person.id) : [];
  const side = person ? walletsOf(people).together(person.id) : [];
  const balance = lines.at(-1)?.balance ?? 0;

  return (
    <Tela
      section="contas"
      band={
        <Acoes>
          <Link href={person && person.id !== me.id ? "/contas/extrato" : "/contas"} className="botao botao-vazado">{person && person.id !== me.id ? "Saldos" : "Contas"}</Link>
          <Link href="/contas/historico" className="botao botao-cal flex-1">Histórico</Link>
        </Acoes>
      }
    >
      <Atualizar />
      {!person ? <Todos people={people} saldo={saldo} juntos={juntos} transfers={transfers} who={who} /> : (
        <>
          <header className="px-5 pt-5 pb-5">
            <h1 className="letreiro text-[2rem] break-words uppercase">
              {side.length > 1 ? (person.id === me.id ? "Sua conta" : `Conta de ${person.name}`)
                : <>{person.id === me.id ? "Você" : person.name} {balance > 0 ? "tem a receber" : balance < 0 ? "deve" : "tá quite"}</>}
            </h1>
            {(balance !== 0 || side.length > 1) && <Valor cents={balance} fit={4} signed className={`mt-3 ${balance < 0 ? "text-alerta" : "text-secao"}`} />}
            {side.length > 1 && (
              <>
                <p className="pt-4">{list(side.map((p) => who(p.id))).replace(/^./, (c) => c.toUpperCase())} acertam juntos. O que vale é a soma:</p>
                <Soma people={side} saldo={saldo} who={who} className="mt-2 border-y border-linha" />
              </>
            )}
          </header>
          {lines.length === 0 ? <p className="px-5 text-lg">Nenhum gasto ou pagamento até agora.</p> : (
            <ul className="mx-5 divide-y divide-linha border-y border-linha">
              {lines.toReversed().map((line) => <Linha key={line.entry.id} line={line} who={who} />)}
            </ul>
          )}
        </>
      )}
    </Tela>
  );
}

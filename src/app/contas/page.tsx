import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Acertar, Desfazer } from "@/components/acerto";
import { Atualizar } from "@/components/atualizar";
import { ConviteAvisos } from "@/components/avisos";
import { Soma } from "@/components/casal";
import { list } from "@/components/conta-aberta";
import { names } from "@/components/mudanca";
import { Acoes, Certo, Seta, Tela } from "@/components/tela";
import { Valor } from "@/components/valor";
import { getDb } from "@/db";
import { getAudit, latestFirst, type Entry } from "@/lib/audit";
import { requireMember } from "@/lib/auth";
import { walletsOf } from "@/lib/casal";
import { currentPix } from "@/lib/chaves";
import { shortDate } from "@/lib/dates";
import { listMembers, type Member } from "@/lib/members";
import { getMoney } from "@/lib/money";
import type { Pix } from "@/lib/pix";
import { formatReais, type Transfer } from "@/lib/split";

export const metadata: Metadata = { title: "Contas" };

type Who = (id: string) => string;

type Together = (id: string) => Member[];

type SaldoProps = {
  me: string;
  /** Você, ou você e quem acerta junto. */
  us: Member[];
  balance: number;
  saldo: Map<string, number>;
  transfers: Transfer[];
  who: Who;
  together: Together;
  pix: Map<string, Pix>;
};

/** O número que importa, com o sinal. Tocando, abre quem paga quem: quem deve vê os Pix que tem que fazer, e todos marcam o que já foi acertado. */
function Saldo({ me, us, balance, saldo, transfers, who, together, pix }: SaldoProps) {
  const paying = balance < 0;
  const couple = us.length > 1;
  // Quem deve vê só o dono do Pix, mesmo que ele acerte junto com alguém.
  const other = (t: Transfer) => together(paying ? t.to : t.from).filter((p) => !paying || p.id === t.to);
  const others = [...new Map(transfers.flatMap(other).map((p) => [p.id, p])).values()];
  const people = others.length > 2 ? `${others.length} pessoas` : list(others.map((p) => who(p.id)));
  const keyOf = ({ id, name }: Member) => (pix.has(id) ? { key: pix.get(id)!, owner: name } : undefined);
  const noKey = paying ? [] : us.filter((p) => !pix.has(p.id) && transfers.some((t) => t.to === p.id));
  return (
    <details className="group px-5 pt-5">
      <summary className="block">
        <h1 className="letreiro text-[2rem]">{couple ? (paying ? "VOCÊS DEVEM" : "VOCÊS TÊM A RECEBER") : paying ? "VOCÊ DEVE" : "VOCÊ TEM A RECEBER"}</h1>
        <Valor cents={balance} fit={5.5} signed className={`mt-3 ${paying ? "text-alerta" : "text-secao"}`} />
        <span className="mt-2 flex min-h-11 items-center justify-between gap-3 text-lg font-semibold">
          <span className="min-w-0 break-words">{paying ? "Pra" : "De"} {people}</span>
          <span className={paying ? "hidden group-open:block" : ""}><Seta /></span>
        </span>
        {paying && <span className="botao botao-secao mt-1 group-open:hidden">Pagar</span>}
      </summary>
      <ul className="divide-y divide-linha border-y border-linha">
        {transfers.map((t) => {
          const side = other(t);
          return (
            <li key={`${t.from}${t.to}${t.cents}`}>
              <Acertar transfer={t} name={list(side.map((p) => who(p.id)))} paying={paying} alone={transfers.length === 1} pix={paying ? keyOf(side[0]!) : undefined} tell={together(t.to).length > 1} receiver={!paying && couple ? who(t.to) : undefined} />
            </li>
          );
        })}
      </ul>
      {noKey.map((p) => (
        <p key={p.id} className="pt-3">
          {p.id === me ? <>Quem te paga ainda não vê sua chave Pix. <Link href="/perfil#pix" className="font-bold text-secao underline underline-offset-4">Colocar no Perfil</Link></>
            : `Quem paga ${p.name} ainda não vê a chave Pix. ${p.name} pode colocar no Perfil.`}
        </p>
      ))}
      {couple ? (
        <>
          <p className="pt-4 font-semibold">De onde vem esse saldo</p>
          <p className="text-[0.9375rem] text-tinta-suave">Cada parte sozinha não é dívida. O que vale é a soma.</p>
          <Soma people={us} saldo={saldo} who={who} className="border-b border-linha" />
        </>
      ) : !paying && (
        <Link href={`/contas/extrato?de=${us[0]!.id}`} className="flex min-h-13 items-center justify-between font-semibold">
          De onde vem esse saldo <ChevronRightIcon aria-hidden="true" className="size-5 text-secao" />
        </Link>
      )}
    </details>
  );
}

function Registro({ entry: { id, current: v }, me, us, who }: { entry: Entry; me: string; us: Member[]; who: Who }) {
  if (v.kind === "gasto") {
    const share = v.shares.find((s) => s.memberId === me)?.cents ?? 0;
    return (
      <Link href={`/contas/gastos/${id}`} className="flex min-h-17 items-center justify-between gap-3 py-2">
        <span className="min-w-0">
          <span className="block text-lg leading-tight font-semibold break-words">{v.description}</span>
          <span className="block text-[0.9375rem] text-tinta-suave">{shortDate(v.day)}, {who(v.paidBy)} pagou</span>
          <span className="block text-[0.9375rem] text-tinta-suave">{share ? `Sua parte: ${formatReais(share)}` : "Você não divide"}</span>
        </span>
        <span className="shrink-0 rounded-xs bg-etiqueta px-2.5 py-2"><Valor cents={v.cents} className="text-[1.625rem]" /></span>
      </Link>
    );
  }
  const mine = us.some((p) => p.id === v.from || p.id === v.to);
  const line = (
    <>
      <Certo className="text-secao" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-tight font-semibold break-words first-letter:uppercase">{who(v.from)} pagou {who(v.to)}</span>
        <span className="block text-[0.9375rem] text-tinta-suave">{shortDate(v.day)}, {formatReais(v.cents)}</span>
      </span>
    </>
  );
  if (!mine) return <div className="flex min-h-17 items-center gap-3 py-2">{line}</div>;
  return (
    <details className="group">
      <summary className="flex min-h-17 items-center gap-3 py-2">{line}<Seta /></summary>
      <div className="pb-2 pl-9.5"><Desfazer id={id} label={`Desfazer pagamento de ${formatReais(v.cents)}`} /></div>
    </details>
  );
}

export default async function MoneyPage() {
  const me = await requireMember();
  const db = await getDb();
  const [{ expenses, saldo, juntos, transfers }, entries, people, pix] = await Promise.all([getMoney(db), getAudit(db), listMembers(db), currentPix(db)]);
  const who = names(people, me.id);
  const { of, together } = walletsOf(people);
  const [mine, us] = [of(me.id), together(me.id)];
  const couple = us.length > 1;
  const balance = juntos.get(mine) ?? 0;
  const total = expenses.reduce((sum, e) => sum + e.cents, 0);
  const current = latestFirst(entries);

  return (
    <Tela
      section="contas"
      band={
        <Acoes>
          <Link href="/contas/extrato" className="botao botao-vazado">Saldos</Link>
          <Link href="/contas/novo" className="botao botao-cal flex-1"><PlusIcon aria-hidden="true" className="size-5" />Lançar gasto</Link>
        </Acoes>
      }
    >
      <Atualizar />
      <ConviteAvisos me={me.id} />
      {balance !== 0 ? (
        <Saldo me={me.id} us={us} balance={balance} saldo={saldo} transfers={transfers.filter((t) => of(t.from) === mine || of(t.to) === mine)} who={who} together={together} pix={pix} />
      ) : (
        <header className="px-5 pt-5">
          <h1 className="letreiro text-[2.875rem] text-secao">{!expenses.length ? "CONTAS" : couple ? "VOCÊS TÃO QUITES" : "VOCÊ TÁ QUITE"}</h1>
          <p className="mt-2 text-lg">{!expenses.length ? "Lança o primeiro gasto e o app faz a divisão." : couple ? "Vocês não devem nada, e ninguém deve a vocês." : "Você não deve nada, e ninguém te deve."}</p>
          {couple && expenses.length > 0 && <Soma people={us} saldo={saldo} who={who} className="mt-3 border-y border-linha" />}
        </header>
      )}
      {current.length > 0 && (
        <section className="px-5 pt-7">
          <h2 className="letreiro text-[1.75rem] text-secao">GASTOS</h2>
          <p className="mt-1.5 pb-3">{expenses.length ? `A viagem já custou ${formatReais(total)} pro grupo.` : "Nenhum gasto valendo agora."}</p>
          <ul className="divide-y divide-linha border-t border-linha">
            {current.map((entry) => <li key={entry.id}><Registro entry={entry} me={me.id} us={us} who={who} /></li>)}
          </ul>
        </section>
      )}
      {entries.length > 0 && (
        <Link href="/contas/historico" className="mx-5 flex min-h-13 items-center justify-between border-y border-linha font-semibold">
          Histórico e planilha <ChevronRightIcon aria-hidden="true" className="size-5 text-secao" />
        </Link>
      )}
    </Tela>
  );
}

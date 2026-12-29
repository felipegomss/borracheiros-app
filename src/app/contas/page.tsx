import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Desfazer, JaPaguei } from "@/components/acerto";
import { Atualizar } from "@/components/atualizar";
import { ConviteAvisos } from "@/components/avisos";
import { Acoes, Certo, Tela } from "@/components/tela";
import { Valor } from "@/components/valor";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { listMembers } from "@/lib/members";
import { getMoney } from "@/lib/money";
import { formatReais } from "@/lib/split";

export const metadata: Metadata = { title: "Contas" };

export default async function MoneyPage() {
  const me = await requireMember();
  const db = await getDb();
  const [{ expenses, payments, transfers }, people] = await Promise.all([getMoney(db), listMembers(db)]);
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "alguém";
  const who = (id: string) => (id === me.id ? "você" : name(id));
  const mine = transfers.filter((t) => t.from === me.id || t.to === me.id);
  const others = transfers.filter((t) => t.from !== me.id && t.to !== me.id);

  return (
    <Tela
      section="contas"
      band={
        <>
          {payments.length > 0 && (
            <section aria-label="Já pago" className="max-h-[30dvh] overflow-y-auto pt-4">
              <h2 className="letreiro px-5 text-[1.375rem] tracking-wide">JÁ PAGO</h2>
              <ul>
                {payments.map((p) => (
                  <li key={p.id} className="flex min-h-13 items-center gap-3.5 px-5">
                    <Certo />
                    <span className="min-w-0 flex-1 py-1">
                      <span className="block text-lg leading-tight font-semibold break-words first-letter:uppercase">{who(p.from)} pagou {who(p.to)}</span>
                      <span>{formatReais(p.cents)}</span>
                    </span>
                    {(p.from === me.id || p.to === me.id) && <Desfazer id={p.id} label={`Desfazer pagamento de ${formatReais(p.cents)}`} />}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Acoes>
            <Link href="/contas/gastos" className="botao botao-vazado">Gastos</Link>
            <Link href="/contas/novo" className="botao botao-cal flex-1"><PlusIcon aria-hidden="true" className="size-5" />Lançar gasto</Link>
          </Acoes>
        </>
      }
    >
      <Atualizar />
      <ConviteAvisos me={me.id} />
      {mine.length === 0 && (
        <header className="px-5 pt-5">
          <h1 className="letreiro text-[2.875rem] text-secao">{expenses.length ? "VOCÊ TÁ QUITE" : "CONTAS"}</h1>
          <p className="mt-2 text-lg">{expenses.length ? "Você não deve nada, e ninguém te deve." : "Lança o primeiro gasto e o app faz a divisão."}</p>
        </header>
      )}
      <ul className="divide-y divide-linha">
        {mine.map((t, i) => {
          const paying = t.from === me.id;
          const Title = i === 0 ? "h1" : "h2";
          return (
            <li key={`${t.from}${t.to}`} className="px-5 pt-5 pb-5">
              <Title className="letreiro text-[2rem] break-words uppercase">{paying ? `Você paga pra ${name(t.to)}` : `${name(t.from)} te paga`}</Title>
              <Valor cents={t.cents} className={`mt-3.5 text-secao ${i === 0 && t.cents < 1_000_000 ? "text-[6.25rem]" : "text-[4rem]"}`} />
              <JaPaguei
                transfer={t}
                label={paying ? "Já paguei" : "Já recebi"}
                confirm={paying ? `Paguei ${formatReais(t.cents)}` : `Recebi ${formatReais(t.cents)}`}
              />
            </li>
          );
        })}
      </ul>
      {others.length > 0 && (
        <section className="px-5 pt-4">
          <h2 className="pb-2 font-bold">
            {mine.length ? `Mais ${others.length} e o grupo fica quite` : `${others.length === 1 ? "Falta 1" : `Faltam ${others.length}`} pro grupo ficar quite`}
          </h2>
          <ul>
            {others.map((t) => (
              <li key={`${t.from}${t.to}`} className="flex min-h-15 items-center justify-between gap-3 border-t border-linha">
                <span className="min-w-0 text-lg font-semibold break-words">{name(t.from)} paga {name(t.to)}</span>
                <span className="shrink-0 rounded-xs bg-etiqueta px-2.5 py-2"><Valor cents={t.cents} className="text-[1.625rem]" /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(expenses.length > 0 || payments.length > 0) && (
        <nav aria-label="Conferir as contas" className="mx-5 mt-7 divide-y divide-linha border-y border-linha">
          {[["/contas/extrato", "Extrato de cada um"], ["/contas/historico", "Histórico e planilha"]].map(([href, label]) => (
            <Link key={href} href={href!} className="flex min-h-13 items-center justify-between font-semibold">
              {label} <ChevronRightIcon aria-hidden="true" className="size-5 text-secao" />
            </Link>
          ))}
        </nav>
      )}
    </Tela>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Atualizar } from "@/components/atualizar";
import { list } from "@/components/conta-aberta";
import { Acoes, Tela } from "@/components/tela";
import { Valor } from "@/components/valor";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { shortDate } from "@/lib/dates";
import { listMembers } from "@/lib/members";
import { getMoney, type ExpenseRecord } from "@/lib/money";
import { formatReais } from "@/lib/split";

export const metadata: Metadata = { title: "Gastos" };

export default async function ExpensesPage() {
  const me = await requireMember();
  const db = await getDb();
  const [{ expenses }, people] = await Promise.all([getMoney(db), listMembers(db)]);
  const who = (id: string) => (id === me.id ? "você" : (people.find((p) => p.id === id)?.name ?? "alguém"));
  const total = expenses.reduce((sum, e) => sum + e.cents, 0);
  const between = (e: ExpenseRecord) => (e.shares.length === people.length ? "pra todo mundo" : `pra ${list(e.shares.map((s) => who(s.memberId)))}`);

  return (
    <Tela
      section="contas"
      band={
        <Acoes>
          <Link href="/contas" className="botao botao-vazado">Acerto</Link>
          <Link href="/contas/novo" className="botao botao-cal flex-1"><PlusIcon aria-hidden="true" className="size-5" />Lançar gasto</Link>
        </Acoes>
      }
    >
      <Atualizar />
      <header className="px-5 pt-5 pb-3">
        <h1 className="letreiro text-[2.875rem] text-secao">GASTOS</h1>
        <p className="mt-1.5">{expenses.length ? `A viagem já custou ${formatReais(total)} pro grupo.` : "Nenhum gasto lançado ainda."}</p>
      </header>
      <ul>
        {expenses.map((e) => (
          <li key={e.id}>
            <Link href={`/contas/gastos/${e.id}`} className="mx-5 flex min-h-17 items-center justify-between gap-3 border-t border-linha py-2">
              <span className="min-w-0">
                <span className="block text-lg leading-tight font-semibold break-words">{e.description}</span>
                <span className="block text-[0.9375rem] text-tinta-suave">{shortDate(e.day)}, {who(e.paidBy)} pagou {between(e)}</span>
              </span>
              <span className="shrink-0 rounded-xs bg-etiqueta px-2.5 py-2"><Valor cents={e.cents} className="text-[1.625rem]" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </Tela>
  );
}

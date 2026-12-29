import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ContaAberta } from "@/components/conta-aberta";
import { Mudanca, names } from "@/components/mudanca";
import { Acoes, Tela } from "@/components/tela";
import { Valor } from "@/components/valor";
import { getDb } from "@/db";
import { getAudit } from "@/lib/audit";
import { requireMember } from "@/lib/auth";
import { shortDate } from "@/lib/dates";
import { listMembers } from "@/lib/members";

export const metadata: Metadata = { title: "Gasto" };

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const { id } = await params;
  const db = await getDb();
  const [entries, people] = await Promise.all([getAudit(db), listMembers(db)]);
  const entry = entries.find((e) => e.id === id);
  if (entry?.current.kind !== "gasto") redirect("/contas/gastos");
  const who = names(people, me.id);
  const { current: version, events, status, number } = entry;
  const gone = status === "apagado";

  return (
    <Tela
      section="contas"
      band={
        <Acoes>
          <Link href="/contas/gastos" className="botao botao-vazado">Gastos</Link>
          {!gone && <Link href={`/contas/gastos/${id}/mudar`} className="botao botao-cal flex-1">Mudar gasto</Link>}
        </Acoes>
      }
    >
      <header className="px-5 pt-3 pb-4">
        <h1 className="letreiro text-[2rem] break-words uppercase">{version.description}</h1>
        <Valor cents={version.cents} className={`mt-3 text-[4rem] ${gone ? "text-tinta-suave line-through" : "text-secao"}`} />
        <p className="mt-3 text-lg font-semibold first-letter:uppercase">{who(version.paidBy)} pagou, dia {shortDate(version.day)}.</p>
        {gone && <p className="mt-1 font-bold text-alerta">Apagado. Não entra mais na conta.</p>}
      </header>
      <section className="px-5">
        <h2 className="pb-2 font-bold">Quanto coube a cada um</h2>
        <ContaAberta version={version} who={who} />
      </section>
      <section className="px-5 pt-6">
        <h2 className="pb-2 font-bold">O que aconteceu com ele</h2>
        <ul className="divide-y divide-linha border-y border-linha">
          {events.toReversed().map((event) => <li key={event.key}><Mudanca event={event} who={who} /></li>)}
        </ul>
        <p className="pt-3 text-sm text-tinta-suave">Registro {number} na planilha.</p>
      </section>
    </Tela>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon } from "lucide-react";
import { Atualizar } from "@/components/atualizar";
import { Mudanca, names } from "@/components/mudanca";
import { Acoes, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { getAudit } from "@/lib/audit";
import { requireMember } from "@/lib/auth";
import { listMembers } from "@/lib/members";

export const metadata: Metadata = { title: "Histórico das contas" };

export default async function HistoryPage() {
  const me = await requireMember();
  const db = await getDb();
  const [entries, people] = await Promise.all([getAudit(db), listMembers(db)]);
  const who = names(people, me.id);
  const events = entries.flatMap((e) => e.events).sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <Tela
      section="contas"
      band={
        <Acoes>
          <Link href="/contas" className="botao botao-vazado">Contas</Link>
          {/* Link comum, não o do Next: é um arquivo. */}
          <a href="/contas/planilha" download className="botao botao-cal flex-1"><DownloadIcon aria-hidden="true" className="size-5" />Baixar planilha</a>
        </Acoes>
      }
    >
      <Atualizar />
      <header className="px-5 pt-5 pb-3">
        <h1 className="letreiro text-[2.875rem] text-secao">HISTÓRICO</h1>
        <p className="mt-1.5">{events.length ? "Tudo o que foi lançado, mudado ou apagado. Daqui nada some." : "Nada lançado ainda."}</p>
      </header>
      <ul className="mx-5 divide-y divide-linha border-y border-linha empty:hidden">
        {events.map((event) => <li key={event.key}><Mudanca event={event} who={who} /></li>)}
      </ul>
    </Tela>
  );
}

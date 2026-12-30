import type { Metadata } from "next";
import { MudarPix } from "@/components/chave-pix";
import { InviteButton } from "@/components/invite-button";
import { names } from "@/components/mudanca";
import { Seta, Tela } from "@/components/tela";
import { ZerarSenha } from "@/components/zerar-senha";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { currentPix, pixChanges } from "@/lib/chaves";
import { clock, shortDate, today } from "@/lib/dates";
import { inviteCode } from "@/lib/invite";
import { listMembers } from "@/lib/members";

export const metadata: Metadata = { title: "Grupo" };

export default async function GroupPage() {
  const me = await requireMember();
  const db = await getDb();
  const [people, keys, changes] = await Promise.all([listMembers(db), currentPix(db), pixChanges(db)]);
  const who = names(people, me.id);
  const code = inviteCode();
  return (
    <Tela section="hoje" tab={false}>
      <header className="flex items-end justify-between px-5 pt-5 pb-3 text-secao">
        <h1 className="letreiro text-[2.875rem]">GRUPO</h1>
        <p className="letreiro pb-0.5 text-2xl">{people.length} PESSOAS</p>
      </header>
      <ul className="mx-5 divide-y divide-linha border-y border-linha">
        {people.map((p) => (
          <li key={p.id} className="flex min-h-14 items-center justify-between gap-3 text-lg font-semibold">
            <span className="min-w-0 break-words">{p.name}</span>
            {p.id === me.id ? (
              <span className="rounded-xs bg-etiqueta px-2 py-1.5 text-base leading-none font-bold">você</span>
            ) : !p.hasPassword ? (
              <span className="shrink-0 text-base font-medium text-tinta-suave">ainda não entrou</span>
            ) : me.isAdmin && <ZerarSenha id={p.id} name={p.name} />}
          </li>
        ))}
      </ul>
      {/* Aqui aparece qual é a chave e quem mudou, não a chave inteira. */}
      {me.isAdmin && (
        <section className="px-5 pt-7">
          <h2 className="letreiro text-[1.75rem] text-secao">CHAVES PIX</h2>
          <p className="mt-1.5 pb-3">Cada um muda a sua no Perfil, e você pode mudar a de qualquer um.</p>
          <ul className="divide-y divide-linha border-y border-linha">
            {people.map((p) => {
              const own = changes.filter((c) => c.memberId === p.id);
              const has = keys.has(p.id);
              return (
                <li key={p.id}>
                  <MudarPix
                    id={p.id}
                    title={`Pix de ${p.name}`}
                    triggerClass="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left"
                    has={has}
                    trigger={
                      <>
                        <span className="min-w-0">
                          <span className="block text-lg leading-tight font-semibold break-words">{p.name}</span>
                          <span className="block break-words text-tinta-suave first-letter:uppercase">{has ? own[0]?.label : "sem chave"}</span>
                        </span>
                        <span className="shrink-0 font-bold text-secao">{has ? "Mudar" : "Colocar"}</span>
                      </>
                    }
                  />
                  {own.length > 0 && (
                    <details className="group pb-2">
                      <summary className="flex min-h-11 items-center justify-between text-[0.9375rem]">Quem mudou <Seta /></summary>
                      <ul className="space-y-1 pb-2 text-[0.9375rem]">
                        {own.map((c) => (
                          <li key={c.at.getTime()} className="break-words first-letter:uppercase">
                            {who(c.by)} {c.label ? `pôs ${c.label}` : "tirou a chave"}, {shortDate(today(c.at))}, {clock(c.at)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="px-5 pt-6">
        {code && <InviteButton path={`/entrar/${encodeURIComponent(code)}`} />}
      </div>
    </Tela>
  );
}

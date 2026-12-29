import type { Metadata } from "next";
import { leave } from "@/app/actions";
import { InviteButton } from "@/components/invite-button";
import { Tela } from "@/components/tela";
import { ZerarSenha } from "@/components/zerar-senha";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { inviteCode } from "@/lib/invite";
import { listMembers } from "@/lib/members";

export const metadata: Metadata = { title: "Grupo" };

export default async function GroupPage() {
  const me = await requireMember();
  const people = await listMembers(await getDb());
  const code = inviteCode();
  return (
    <Tela section="hoje">
      <header className="flex items-end justify-between px-5 pt-5 pb-3 text-secao">
        <h1 className="letreiro text-[2.875rem]">GRUPO</h1>
        <p className="letreiro text-[2rem]">{people.length}</p>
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
      <div className="px-5 pt-6">
        {code && <InviteButton path={`/entrar/${encodeURIComponent(code)}`} />}
        <form action={leave} className="mt-4">
          <button className="min-h-11 font-semibold text-tinta-suave underline underline-offset-4">Sair deste aparelho</button>
        </form>
      </div>
    </Tela>
  );
}

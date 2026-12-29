import type { Metadata } from "next";
import { leave } from "@/app/actions";
import { InviteButton } from "@/components/invite-button";
import { Placa } from "@/components/placa";
import { getDb } from "@/db";
import { currentMember } from "@/lib/auth";
import { inviteCode } from "@/lib/invite";
import { listMembers } from "@/lib/members";

export async function generateMetadata(): Promise<Metadata> {
  const code = inviteCode();
  return code && (await currentMember()) ? { manifest: `/entrar/${encodeURIComponent(code)}/manifest.webmanifest` } : {};
}

export default async function HomePage() {
  const me = await currentMember();

  if (!me) {
    return (
      <>
        <Placa>O app da viagem.</Placa>
        <main className="mx-auto max-w-lg px-5 py-8">
          <p>Pra entrar, abre o link de convite que mandaram no grupo.</p>
        </main>
      </>
    );
  }

  const people = await listMembers(await getDb());
  const code = inviteCode();

  return (
    <>
      <Placa>Fala, {me.name}.</Placa>
      <main className="mx-auto max-w-lg px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <h1 className="flex items-baseline justify-between text-lg font-semibold">
          Quem está no grupo
          <span className="tabular-nums">{people.length}</span>
        </h1>
        <ul className="mt-2 divide-y divide-linha border-y border-linha">
          {people.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center justify-between gap-3 text-lg">
              <span className="min-w-0 truncate">{p.name}</span>
              {p.id === me.id && <span className="text-sm text-borracha-suave">você</span>}
            </li>
          ))}
        </ul>
        {code && (
          <div className="mt-6">
            <InviteButton path={`/entrar/${encodeURIComponent(code)}`} />
          </div>
        )}
        <form action={leave} className="mt-10">
          <button className="min-h-11 text-sm font-medium text-borracha-suave underline underline-offset-4">
            Sair deste aparelho
          </button>
        </form>
      </main>
    </>
  );
}

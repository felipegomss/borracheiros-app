import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EnterForm, LoginForm } from "@/components/enter-form";
import { Placa } from "@/components/placa";
import { getDb } from "@/db";
import { currentMember } from "@/lib/auth";
import { isValidInvite } from "@/lib/invite";
import { listMembers } from "@/lib/members";

type Props = { params: Promise<{ codigo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { codigo } = await params;
  return isValidInvite(codigo) ? { manifest: `/entrar/${encodeURIComponent(codigo)}/manifest.webmanifest` } : {};
}

export default async function EnterPage({ params }: Props) {
  const { codigo } = await params;
  // Quem já entrou neste aparelho segue direto, mesmo que o convite tenha sido trocado.
  if (await currentMember()) redirect("/");

  if (!isValidInvite(codigo)) {
    return (
      <>
        <Placa>Esse convite foi trocado.</Placa>
        <main className="mx-auto max-w-lg space-y-6 px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
          <p>Já tem senha? Entra por aqui. Se ainda não criou a sua, pede o link novo no grupo.</p>
          <LoginForm />
        </main>
      </>
    );
  }

  const people = await listMembers(await getDb());
  return (
    <>
      <Placa>Chega mais.</Placa>
      <main className="mx-auto max-w-lg px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <EnterForm code={codigo} people={people.map(({ id, name, hasPassword }) => ({ id, name, hasPassword }))} />
      </main>
    </>
  );
}

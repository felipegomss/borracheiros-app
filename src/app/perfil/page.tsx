import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Avisos } from "@/components/avisos";
import { Sair } from "@/components/sair";
import { Tela } from "@/components/tela";
import { TrocarSenha } from "@/components/trocar-senha";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { publicKey } from "@/lib/avisos";

export const metadata: Metadata = { title: "Perfil" };

export default async function ProfilePage() {
  const me = await requireMember();
  const key = await publicKey(await getDb());
  return (
    <Tela section="hoje" tab={false}>
      <header className="px-5 pt-3 pb-5">
        <p className="font-semibold">Você entrou como</p>
        <h1 className="letreiro mt-2 text-[2.875rem] break-words text-secao uppercase">{me.name}</h1>
      </header>
      <ul className="mx-5 divide-y divide-linha border-y border-linha">
        <li><TrocarSenha name={me.name} /></li>
        <li>
          <Link href="/grupo" className="flex min-h-14 items-center justify-between text-lg font-semibold">
            Grupo e convite <ChevronRightIcon aria-hidden="true" className="size-5 text-secao" />
          </Link>
        </li>
      </ul>
      <Avisos me={me.id} chave={key} />
      <div className="px-5"><Sair me={me.id} /></div>
    </Tela>
  );
}

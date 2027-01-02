import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Avisos } from "@/components/avisos";
import { MudarPix } from "@/components/chave-pix";
import { names } from "@/components/mudanca";
import { Sair } from "@/components/sair";
import { Tela } from "@/components/tela";
import { TrocarSenha } from "@/components/trocar-senha";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { publicKey } from "@/lib/avisos";
import { walletsOf } from "@/lib/casal";
import { currentPix, pixChanges } from "@/lib/chaves";
import { clock, shortDate, today } from "@/lib/dates";
import { listMembers } from "@/lib/members";
import { readablePix } from "@/lib/pix";

export const metadata: Metadata = { title: "Perfil" };

export default async function ProfilePage() {
  const me = await requireMember();
  const db = await getDb();
  const [key, keys, changes, people] = await Promise.all([publicKey(db), currentPix(db), pixChanges(db), listMembers(db)]);
  const pix = keys.get(me.id);
  const partner = walletsOf(people).together(me.id).find((p) => p.id !== me.id);
  const last = changes.find((c) => c.memberId === me.id);
  return (
    <Tela section="hoje" tab={false}>
      <header className="px-5 pt-3 pb-5">
        <p className="font-semibold">Você entrou como</p>
        <h1 className="letreiro mt-2 text-[2.875rem] break-words text-secao uppercase">{me.name}</h1>
      </header>
      <ul className="mx-5 divide-y divide-linha border-y border-linha">
        <li id="pix" className="scroll-mt-4">
          <MudarPix
            id={me.id}
            title="Minha chave Pix"
            triggerClass="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left"
            current={pix}
            has={Boolean(pix)}
            mine
            trigger={
              <>
                <span className="min-w-0">
                  <span className="block text-lg leading-tight font-semibold">Minha chave Pix</span>
                  <span className="mt-0.5 block wrap-anywhere">{pix ? readablePix(pix) : "Coloca aqui pra quem for te pagar só copiar."}</span>
                  {last && last.by !== me.id && <span className="mt-0.5 block text-[0.9375rem] text-tinta-suave first-letter:uppercase">{names(people, me.id)(last.by)} mudou em {shortDate(today(last.at))}, {clock(last.at)}</span>}
                  {partner && <span className="mt-0.5 block text-[0.9375rem] text-tinta-suave">Você acerta junto com {partner.name}. Cada Pix vai pra chave de quem dos dois pagou.</span>}
                </span>
                <span className="shrink-0 font-bold text-secao">{pix ? "Mudar" : "Colocar"}</span>
              </>
            }
          />
        </li>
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

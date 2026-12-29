"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRightIcon, CircleUserRoundIcon } from "lucide-react";
import { goShopping } from "@/app/lista/actions";
import { closeForAll, leavePurchase } from "@/lib/fila";
import { shortName } from "@/lib/nomes";
import { useAqui } from "./aqui";
import { Atualizar } from "./atualizar";
import { Enviar } from "./enviar";

/** Com que nome a pessoa está no app. Abre o perfil. */
export function Perfil() {
  const { me } = useAqui();
  const here = usePathname() === "/perfil";
  if (!me) return null;
  return (
    <Link href="/perfil" aria-label={`Perfil de ${me.name}`} aria-current={here ? "page" : undefined} className="-mr-1 flex min-h-11 min-w-0 items-center gap-2 px-1 font-bold">
      <CircleUserRoundIcon aria-hidden="true" className="size-6 shrink-0 text-secao" />
      <span className="truncate">{shortName(me)}</span>
    </Link>
  );
}

/** Em todas as telas, o caminho de volta pra quem está no meio de uma compra. */
export function VoltarPraCompra() {
  const { market } = useAqui();
  if (!market?.mine) return null;
  return (
    <div className="bg-lista">
      <Atualizar seconds={30} />
      <div className="mx-auto max-w-lg">
        {market.stale ? <Parada id={market.id} /> : (
          <Link href={`/compras/${market.id}`} className="flex min-h-12 items-center justify-between gap-3 px-5 font-bold">
            Voltar pra compra <ChevronRightIcon aria-hidden="true" className="size-5" />
          </Link>
        )}
      </div>
    </div>
  );
}

/** Compra parada há horas: provavelmente esqueceram de fechar. */
export function Parada({ id }: { id: string }) {
  const { me } = useAqui();
  const [state, setState] = useState<"parada" | "fechando" | "falhou">("parada");
  return (
    <div className="px-5 py-3">
      <p className="font-semibold">{state === "falhou" ? "Não deu pra fechar agora. Tenta de novo." : "Essa compra tá parada faz horas. Quer fechar?"}</p>
      <div className="mt-2 flex gap-2.5">
        <form action={goShopping}><Enviar busy="Abrindo…" className="min-h-12 rounded-md border-2 border-white px-4 font-bold">Continuar</Enviar></form>
        <button
          type="button"
          disabled={!me || state === "fechando"}
          onClick={async () => { setState("fechando"); if (!(await closeForAll(id, me!.id))) setState("falhou"); }}
          className="min-h-12 flex-1 rounded-md bg-cal px-4 font-bold text-lista"
        >
          {state === "fechando" ? "Fechando…" : "Fechar compra"}
        </button>
      </div>
    </div>
  );
}

export function SairDaCompra({ id }: { id: string }) {
  const { me } = useAqui();
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!me) return null;
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => { await leavePurchase(id, me.id); router.refresh(); })}
      className="min-h-11 shrink-0 font-semibold underline underline-offset-4"
    >
      {pending ? "Saindo…" : "Sair sem fechar"}
    </button>
  );
}

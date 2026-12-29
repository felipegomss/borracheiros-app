import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Atualizar } from "@/components/atualizar";
import { Parada, SairDaCompra } from "@/components/no-mercado";
import { Enviar } from "@/components/enviar";
import { Acoes, Certo, Etiqueta, Setor, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { currentPurchase, listItems, type ListItem, type Market } from "@/lib/shopping";
import { bySector, pickedWhen } from "@/lib/shopping-ops";
import { today, type Day } from "@/lib/dates";
import { names } from "@/lib/nomes";
import { amountLabel, unitLabel } from "@/lib/units";
import { goShopping } from "./actions";

export const metadata: Metadata = { title: "Lista" };

const inMarket = ({ mine, others }: Market) =>
  mine ? (others.length ? `${names(["Você", ...others])} tão no mercado.` : "Você tá no mercado.")
  : others.length ? `${names(others)} no mercado agora.` : "Tem uma compra aberta, sem ninguém no mercado.";

function ItemRow({ item, numbers, now }: { item: ListItem; numbers: boolean; now: Day }) {
  const done = item.missing === 0;
  return (
    <li className={`flex ${numbers ? "min-h-15.5" : "min-h-13"} items-center gap-3.5 px-5`}>
      {done || item.quantity === null ? (
        <span className={`flex shrink-0 justify-center ${numbers ? "w-16.5" : "w-6.5"}`}>
          {done ? <Certo className="text-secao" /> : <span className="size-3.5 rounded-xs bg-etiqueta" />}
        </span>
      ) : (
        <Etiqueta unit={unitLabel(item.unit, item.quantity)}>{amountLabel(item.quantity)}</Etiqueta>
      )}
      <span className="min-w-0 flex-1 py-1.5">
        <span className={`block text-lg leading-tight font-semibold break-words ${done ? "text-tinta-suave" : ""}`}>{item.name}</span>
        {item.last && <span className="block text-sm text-tinta-suave">{pickedWhen(item.last, now)}</span>}
      </span>
      {item.missing !== null && item.missing > 0 && item.missing !== item.quantity && (
        <span className="shrink-0 text-sm font-bold text-secao">
          {item.missing === 1 ? "falta" : "faltam"} {amountLabel(item.missing)}
        </span>
      )}
    </li>
  );
}

export default async function ListPage() {
  const me = await requireMember();
  const db = await getDb();
  const now = today();
  const [items, open] = await Promise.all([listItems(db, now, me.id), currentPurchase(db, now, me.id)]);
  const missing = items.filter((item) => item.missing !== 0);
  const done = items.filter((item) => item.missing === 0);

  const numbers = items.some((item) => item.quantity !== null);

  return (
    <Tela
      section="lista"
      band={
        open?.stale ? <Parada id={open.id} /> : (
          <>
            {open && (
              <div className="flex min-h-11 items-center justify-between gap-4 px-5 pt-2 font-semibold">
                <p>{inMarket(open)}</p>
                {open.mine && <SairDaCompra id={open.id} />}
              </div>
            )}
            <Acoes>
              <form action={goShopping} className="flex flex-1">
                <Enviar busy="Abrindo…" className="botao botao-cal flex-1">{!open ? "Vou ao mercado" : open.mine ? "Voltar pra compra" : "Entrar na compra"}</Enviar>
              </form>
            </Acoes>
          </>
        )
      }
    >
      <Atualizar />
      <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
        <div>
          <h1 className="letreiro text-[2.875rem] text-secao">LISTA</h1>
          <p className="mt-1.5">
            {items.length === 0 ? "O que o grupo precisa comprar." : missing.length === 0 ? "Tudo pego hoje." : done.length === 0 ? `${items.length} ${items.length === 1 ? "item" : "itens"}.` : `Faltam ${missing.length} de ${items.length} hoje.`}
          </p>
        </div>
        <Link href="/compras" className="-mr-1 flex min-h-11 items-center gap-0.5 font-bold text-secao">
          Compras feitas <ChevronRightIcon aria-hidden="true" className="size-5" />
        </Link>
      </header>
      {items.length === 0 && <p className="px-5 py-4 text-lg">A lista ainda está vazia.</p>}
      {bySector(missing).map((sector) => (
        <Setor key={sector.name} name={sector.name}>
          {sector.items.map((item) => <ItemRow key={item.id} item={item} numbers={numbers} now={now} />)}
        </Setor>
      ))}
      {done.length > 0 && (
        <>
          <h2 className="px-5 pt-6 pb-1 font-bold">Pegos hoje</h2>
          <ul>{done.map((item) => <ItemRow key={item.id} item={item} numbers={numbers} now={now} />)}</ul>
        </>
      )}
    </Tela>
  );
}

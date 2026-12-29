import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Atualizar } from "@/components/atualizar";
import { Campo, CampoLinhas, CampoQuantidade } from "@/components/campos";
import { Folha } from "@/components/folha";
import { Acoes, Certo, Etiqueta, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { currentPurchase, listItems, type ListItem } from "@/lib/shopping";
import { totalTaken } from "@/lib/shopping-ops";
import { today } from "@/lib/dates";
import { firstName, names } from "@/lib/nomes";
import { amountLabel, quantityLabel, unitLabel } from "@/lib/units";
import { goShopping, saveItem } from "./actions";

export const metadata: Metadata = { title: "Lista" };

function whoTook(taken: ListItem["taken"], unit: string | null) {
  const people = [...new Set(taken.map((t) => t.name))];
  if (people.length > 1 && taken.every((t) => t.quantity === null)) return `${names(people)} pegaram`;
  return people
    .map((name) => `${firstName(name)} pegou ${quantityLabel(totalTaken(taken.filter((t) => t.name === name)), unit)}`.trim())
    .join(", ");
}

function ItemRow({ item, numbers }: { item: ListItem; numbers: boolean }) {
  const done = item.missing === 0;
  return (
    <li>
      <Folha
        title="Mudar item"
        action={saveItem}
        submit="Salvar"
        remove="Tirar da lista"
        triggerClass={`flex ${numbers ? "min-h-15.5" : "min-h-13"} w-full items-center gap-3.5 px-5 text-left active:bg-linha/40`}
        trigger={
          <>
            {done || item.quantity === null ? (
              <span className={`flex shrink-0 justify-center ${numbers ? "w-16.5" : "w-6.5"}`}>
                {done ? <Certo className="text-secao" /> : <span className="size-3.5 rounded-xs bg-etiqueta" />}
              </span>
            ) : (
              <Etiqueta unit={unitLabel(item.unit, item.quantity)}>{amountLabel(item.quantity)}</Etiqueta>
            )}
            <span className="min-w-0 flex-1 py-1.5">
              <span className={`block text-lg leading-tight font-semibold break-words ${done ? "text-tinta-suave" : ""}`}>{item.name}</span>
              {item.taken.length > 0 && <span className="block text-sm text-tinta-suave">{whoTook(item.taken, item.unit)}</span>}
            </span>
            {item.missing !== null && item.missing > 0 && item.taken.length > 0 && (
              <span className="shrink-0 text-sm font-bold text-secao">
                {item.missing === 1 ? "falta" : "faltam"} {amountLabel(item.missing)}
              </span>
            )}
          </>
        }
      >
        <input type="hidden" name="id" value={item.id} />
        <Campo label="Item" name="nome" required maxLength={60} defaultValue={item.name} />
        <CampoQuantidade quantity={item.quantity} unit={item.unit} />
      </Folha>
    </li>
  );
}

export default async function ListPage() {
  await requireMember();
  const db = await getDb();
  const [items, open] = await Promise.all([listItems(db), currentPurchase(db, today())]);
  const missing = items.filter((item) => item.missing !== 0);
  const done = items.filter((item) => item.missing === 0);

  const numbers = items.some((item) => item.quantity !== null);

  return (
    <Tela
      section="lista"
      band={
        <>
        {open && <p className="px-5 pt-3.5 font-semibold">{names(open.people)} no mercado agora.</p>}
        <Acoes>
          <Folha
            title="Novo item"
            action={saveItem}
            submit="Pôr na lista"
            triggerClass="botao botao-vazado"
            trigger={<><PlusIcon aria-hidden="true" className="size-5" />Item</>}
          >
            <CampoLinhas label="Item" hint="(um por linha, se forem vários)" name="nome" required maxLength={3000} autoFocus placeholder="Carvão" />
            <CampoQuantidade />
          </Folha>
          <form action={goShopping} className="flex flex-1">
            <button className="botao botao-cal flex-1">{open ? "Entrar na compra" : "Vou ao mercado"}</button>
          </form>
        </Acoes>
        </>
      }
    >
      <Atualizar />
      <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
        <div>
          <h1 className="letreiro text-[2.875rem] text-secao">LISTA</h1>
          <p className="mt-1.5">
            {items.length === 0 ? "O que o grupo precisa comprar." : missing.length === 0 ? "Está tudo comprado." : `Faltam ${missing.length} de ${items.length}.`}
          </p>
        </div>
        <Link href="/compras" className="-mr-1 flex min-h-11 items-center gap-0.5 font-bold text-secao">
          Compras feitas <ChevronRightIcon aria-hidden="true" className="size-5" />
        </Link>
      </header>
      {items.length === 0 && <p className="px-5 py-4 text-lg">Põe o primeiro item em <strong>+ Item</strong>. A lista vale pro grupo todo.</p>}
      <ul>{missing.map((item) => <ItemRow key={item.id} item={item} numbers={numbers} />)}</ul>
      {done.length > 0 && (
        <>
          <h2 className="px-5 pt-6 pb-1 font-bold">Já comprado</h2>
          <ul>{done.map((item) => <ItemRow key={item.id} item={item} numbers={numbers} />)}</ul>
        </>
      )}
    </Tela>
  );
}

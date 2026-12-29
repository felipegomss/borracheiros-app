import type { Metadata } from "next";
import Link from "next/link";
import { Atualizar } from "@/components/atualizar";
import { Enviar } from "@/components/enviar";
import { Acoes, Seta, Tela } from "@/components/tela";
import { continuePurchase, goShopping } from "@/app/lista/actions";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { shortDate, today } from "@/lib/dates";
import { currentPurchase, listPurchases, type PurchaseSummary } from "@/lib/shopping";
import { firstName, names } from "@/lib/nomes";
import { quantityLabel, round } from "@/lib/units";

export const metadata: Metadata = { title: "Compras" };

type Row = PurchaseSummary["picked"][number];

/** O mesmo item pego por mais de uma pessoa vira uma linha só, com todo mundo que pegou. */
function together(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = `${row.name}|${row.unit ?? ""}|${row.quantity === null}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map((same) => ({
    id: same[0]!.id,
    name: same[0]!.name,
    amount: quantityLabel(same[0]!.quantity === null ? null : round(same.reduce((sum, row) => sum + row.quantity!, 0)), same[0]!.unit),
    who: names([...new Set(same.map((row) => firstName(row.who)))]),
  }));
}

const Rows = ({ rows, who }: { rows: ReturnType<typeof together>; who: boolean }) => (
  <ul className="pb-1">
    {rows.map((row) => (
      <li key={row.id} className="flex justify-between gap-4 py-1.5">
        <span className="min-w-0 break-words">{row.name}</span>
        <span className="max-w-[55%] shrink-0 text-right text-tinta-suave first-letter:uppercase">{[row.amount, who && row.who].filter(Boolean).join(", ")}</span>
      </li>
    ))}
  </ul>
);

function Purchase({ purchase, first }: { purchase: PurchaseSummary; first: boolean }) {
  const picked = together(purchase.picked);
  const extras = together(purchase.extras);
  const summary = [
    `${picked.length} da lista`,
    extras.length && `${extras.length} de fora`,
    purchase.skipped && `${purchase.skipped} ${purchase.skipped === 1 ? "tirado" : "tirados"}`,
  ].filter(Boolean).join(", ");

  return (
    <li className="border-b-3 border-secao px-5">
      <details open={first} className="group">
        <summary className="block py-4">
          <span className="flex items-center justify-between gap-4">
            <span className="letreiro text-[2.125rem] text-secao">{shortDate(purchase.day)}</span>
            <Seta />
          </span>
          <span className="mt-1.5 block text-lg leading-tight font-semibold first-letter:uppercase">{names(purchase.people)}</span>
          <span className="mt-1 block text-[0.9375rem] text-tinta-suave">{purchase.closed ? summary : `Comprando agora. ${summary}`}</span>
        </summary>
        <Rows rows={picked} who={purchase.people.length > 1} />
        {extras.length > 0 && (
          <>
            <h2 className="pt-1 font-bold text-secao">Fora da lista</h2>
            <Rows rows={extras} who={purchase.people.length > 1} />
          </>
        )}
        <div className="flex gap-6 pb-3">
          {purchase.closed ? (
            <>
              <Link href={`/contas/novo?oque=${encodeURIComponent("Mercado")}`} className="flex min-h-12 items-center font-bold text-secao">Lançar o gasto</Link>
              <form action={continuePurchase}>
                <input type="hidden" name="id" value={purchase.id} />
                <Enviar busy="Reabrindo…" className="min-h-12 font-bold text-secao">Reabrir</Enviar>
              </form>
            </>
          ) : (
            <Link href={`/compras/${purchase.id}`} className="flex min-h-12 items-center font-bold text-secao">Abrir</Link>
          )}
        </div>
      </details>
    </li>
  );
}

export default async function PurchasesPage() {
  const me = await requireMember();
  const db = await getDb();
  const [purchases, open] = await Promise.all([listPurchases(db, me.id), currentPurchase(db, today(), me.id)]);
  return (
    <Tela
      section="lista"
      band={
        <Acoes>
          <Link href="/lista" className="botao botao-vazado">Lista</Link>
          <form action={goShopping} className="flex flex-1"><Enviar busy="Abrindo…" className="botao botao-cal flex-1">{!open ? "Vou ao mercado" : open.mine ? "Voltar pra compra" : "Entrar na compra"}</Enviar></form>
        </Acoes>
      }
    >
      <Atualizar />
      <h1 className="letreiro px-5 pt-5 pb-1 text-[2.875rem] text-secao">COMPRAS</h1>
      {purchases.length === 0 && <p className="px-5 py-4 text-lg">Nenhuma compra ainda. Quando alguém for ao mercado, ela fica guardada aqui.</p>}
      <ul>{purchases.map((p, i) => <Purchase key={p.id} purchase={p} first={i === 0} />)}</ul>
      {open && (
        <form action={goShopping} className="px-5 pt-3">
          <button name="separada" value="1" className="min-h-12 font-semibold text-tinta-suave underline underline-offset-4">Abrir outra compra, separada</button>
        </form>
      )}
    </Tela>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Atualizar } from "@/components/atualizar";
import { Acoes, Tela } from "@/components/tela";
import { continuePurchase, goShopping } from "@/app/lista/actions";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { shortDate, today } from "@/lib/dates";
import { currentPurchase, listPurchases, type PurchaseSummary } from "@/lib/shopping";
import { firstName, names } from "@/lib/nomes";
import { quantityLabel } from "@/lib/units";

export const metadata: Metadata = { title: "Compras" };

const Rows = ({ rows, who }: { rows: PurchaseSummary["picked"]; who: boolean }) => (
  <ul className="pb-1">
    {rows.map((row) => (
      <li key={row.id} className="flex justify-between gap-4 py-1.5">
        <span className="min-w-0 break-words">{row.name}</span>
        <span className="shrink-0 text-tinta-suave">{[quantityLabel(row.quantity, row.unit), who && firstName(row.who)].filter(Boolean).join(", ")}</span>
      </li>
    ))}
  </ul>
);

function Purchase({ purchase, first }: { purchase: PurchaseSummary; first: boolean }) {
  const summary = [
    `${purchase.picked.length} da lista`,
    purchase.extras.length && `${purchase.extras.length} de fora`,
    purchase.skipped && `tirou ${purchase.skipped}`,
  ].filter(Boolean).join(", ");

  return (
    <li className="border-b-3 border-secao px-5">
      <details open={first}>
        <summary className="block py-4">
          <span className="flex items-baseline justify-between gap-4">
            <span className="letreiro text-[2.125rem] text-secao">{shortDate(purchase.day)}</span>
            <span className="min-w-0 truncate text-lg font-semibold first-letter:uppercase">{names(purchase.people)}</span>
          </span>
          <span className="mt-1.5 block text-[0.9375rem] text-tinta-suave">{purchase.closed ? summary : `Comprando agora. ${summary}`}</span>
        </summary>
        <Rows rows={purchase.picked} who={purchase.people.length > 1} />
        {purchase.extras.length > 0 && (
          <>
            <h2 className="pt-1 font-bold text-secao">Fora da lista</h2>
            <Rows rows={purchase.extras} who={purchase.people.length > 1} />
          </>
        )}
        <div className="flex gap-6 pb-3">
          {purchase.closed ? (
            <>
              <Link href={`/contas/novo?oque=${encodeURIComponent("Mercado")}`} className="flex min-h-12 items-center font-bold text-secao">Lançar o gasto</Link>
              <form action={continuePurchase}>
                <input type="hidden" name="id" value={purchase.id} />
                <button className="min-h-12 font-bold text-secao">Reabrir</button>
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
          <form action={goShopping} className="flex flex-1"><button className="botao botao-cal flex-1">{!open ? "Vou ao mercado" : open.mine ? "Voltar pra compra" : "Entrar na compra"}</button></form>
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

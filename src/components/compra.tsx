"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { MinusIcon, PlusIcon, Undo2Icon, XIcon } from "lucide-react";
import { finishPurchase } from "@/app/lista/actions";
import { shortDate } from "@/lib/dates";
import { stillMissing, totalTaken, type Snapshot, type SnapshotItem } from "@/lib/shopping-ops";
import { amountLabel, parseQuantity, quantityLabel, round, stepFor, unitLabel, type Unit } from "@/lib/units";
import { Campo, CampoQuantidade } from "./campos";
import { Folha, type FormState } from "./folha";
import { Acoes, Certo, Etiqueta, Tela } from "./tela";
import { useCompra } from "./use-compra";

const whoElse = (item: SnapshotItem) =>
  item.others.length ? [...new Set(item.others.map((o) => o.name))].join(" e ") + ` já pegou ${quantityLabel(totalTaken(item.others), item.unit)}`.trimEnd() : "";

export function Compra({ initial, mine }: { initial: Snapshot; mine: boolean }) {
  const { purchase, send, sync, waiting, online, gone } = useCompra(initial);
  const [closing, startClosing] = useTransition();
  const [open, setOpen] = useState<string | null>(null);
  /** Ids na ordem em que entraram no carrinho, o último primeiro: errou o toque, o item está logo ali. */
  const [recent, setRecent] = useState<string[]>([]);

  const undecided = purchase.items.filter((item) => !item.mark);
  const toGet = undecided.filter((item) => stillMissing(item) !== 0);
  const covered = undecided.filter((item) => stillMissing(item) === 0);
  const numbers = toGet.some((item) => stillMissing(item) !== null);
  const skipped = purchase.items.filter((item) => item.mark?.status === "skipped");
  const cart = [
    ...purchase.items.flatMap((item) => item.mark?.status === "picked"
      ? [{ id: item.id, name: item.name, unit: item.unit, quantity: item.mark.quantity, note: whoElse(item), extra: false }]
      : []),
    ...purchase.extras.map((e) => ({ ...e, note: "fora da lista", extra: true })),
  ].reverse();
  const order = (id: string) => (recent.includes(id) ? recent.indexOf(id) : recent.length);
  cart.sort((a, b) => order(a.id) - order(b.id));
  const onTop = (id: string) => setRecent((ids) => [id, ...ids.filter((other) => other !== id)]);

  const pick = (item: SnapshotItem) => {
    onTop(item.id);
    send({ kind: "mark", itemId: item.id, status: "picked", quantity: stillMissing(item) || (item.quantity === null ? null : Math.min(1, item.quantity)) });
  };

  const change = (row: (typeof cart)[number], direction: 1 | -1) => {
    const quantity = round((row.quantity ?? 0) + direction * stepFor(row.unit));
    if (quantity <= 0) return;
    if (row.extra) send({ kind: "extra", id: row.id, name: row.name, quantity, unit: row.unit as Unit | null });
    else send({ kind: "mark", itemId: row.id, status: "picked", quantity });
  };

  async function addExtra(_prev: FormState, form: FormData): Promise<FormState> {
    const name = String(form.get("nome") ?? "").replace(/\s+/g, " ").trim();
    const quantity = parseQuantity(form.get("quantidade"));
    if (!name) return { ok: false, error: "Escreve o que você pegou." };
    if (quantity === null && String(form.get("quantidade") ?? "").trim()) return { ok: false, error: "Confere a quantidade." };
    const id = crypto.randomUUID();
    onTop(id);
    send({ kind: "extra", id, name: name.slice(0, 60), quantity, unit: quantity === null ? null : (form.get("unidade") as Unit) });
    return { ok: true };
  }

  const close = () =>
    startClosing(async () => {
      // Só fecha depois que tudo subiu, senão a compra vai pro registro incompleta.
      if (await sync()) await finishPurchase(purchase.id);
    });

  if (gone) {
    return (
      <Tela section="lista">
        <h1 className="letreiro px-5 pt-5 text-[2.5rem] text-secao">COMPRA NÃO ENCONTRADA</h1>
        <p className="px-5 pt-3 text-lg">Ela foi descartada ou você saiu do grupo neste aparelho.</p>
        <p className="px-5 pt-4"><Link href="/lista" className="font-bold text-secao underline underline-offset-4">Voltar pra lista</Link></p>
      </Tela>
    );
  }

  return (
    <Tela
      section="lista"
      nav={false}
      band={
        <>
          <section aria-label="No carrinho" className="pt-4">
            <h2 className="letreiro px-5 text-[1.375rem] tracking-wide">
              {cart.length ? "NO CARRINHO" : "CARRINHO VAZIO"}
              {cart.length > 0 && <span className="ml-2 text-etiqueta">{cart.length}</span>}
            </h2>
            <ul className={`mt-1 overflow-y-auto overscroll-contain ${open ? "max-h-[36dvh]" : "max-h-34"}`}>
              {cart.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    aria-expanded={open === row.id}
                    onClick={() => setOpen(open === row.id ? null : row.id)}
                    className="flex min-h-13 w-full items-center gap-3.5 px-5 text-left"
                  >
                    <Certo />
                    <span className="min-w-0 flex-1 py-1">
                      <span className="block text-lg leading-tight font-semibold break-words">{row.name}</span>
                      {row.note && <span className="block text-sm">{row.note}</span>}
                    </span>
                    <span className="shrink-0 font-semibold">{quantityLabel(row.quantity, row.unit)}</span>
                  </button>
                  {open === row.id && (
                    <div ref={reveal} className="flex items-center gap-2 px-5 pb-3">
                      <button type="button" aria-label="Menos" disabled={round((row.quantity ?? 0) - stepFor(row.unit)) <= 0} onClick={() => change(row, -1)} className="flex size-12 items-center justify-center rounded-md border-2 border-white disabled:opacity-50">
                        <MinusIcon aria-hidden="true" className="size-5" />
                      </button>
                      <output className="letreiro min-w-14 text-center text-2xl">{row.quantity === null ? "?" : amountLabel(row.quantity)}</output>
                      <button type="button" aria-label="Mais" onClick={() => change(row, 1)} className="flex size-12 items-center justify-center rounded-md border-2 border-white">
                        <PlusIcon aria-hidden="true" className="size-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(null);
                          send(row.extra ? { kind: "dropExtra", id: row.id } : { kind: "unmark", itemId: row.id });
                        }}
                        className="ml-auto flex min-h-12 items-center gap-2 px-2 font-bold"
                      >
                        <Undo2Icon aria-hidden="true" className="size-5" />Devolver
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <Acoes>
            <Folha
              title="Fora da lista"
              action={addExtra}
              submit="Pôr no carrinho"
              triggerClass="botao botao-vazado"
              trigger={<><PlusIcon aria-hidden="true" className="size-5" />Fora da lista</>}
            >
              <Campo label="O que você pegou" name="nome" required maxLength={60} autoFocus autoComplete="off" />
              <CampoQuantidade />
            </Folha>
            <button type="button" onClick={close} disabled={closing} className="botao botao-cal flex-1">
              {closing ? "Fechando…" : "Fechar compra"}
            </button>
          </Acoes>
        </>
      }
    >
      <header className="flex items-end justify-between gap-4 px-5 pt-4 pb-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{mine ? "Sua compra" : `Compra de ${purchase.owner.name}`}</p>
          <h1 className="letreiro mt-1 text-[3.75rem] text-secao">{shortDate(purchase.day)}</h1>
        </div>
        <p className="letreiro pb-1.5 text-2xl text-secao">{toGet.length ? `${toGet.length === 1 ? "FALTA" : "FALTAM"} ${toGet.length}` : "TUDO PEGO"}</p>
      </header>
      <p role="status" className="px-5 text-sm font-semibold text-tinta-suave empty:hidden">
        {!online && (waiting ? `Sem sinal. ${waiting === 1 ? "1 marca guardada" : `${waiting} marcas guardadas`} aqui, sobe quando voltar.` : "Sem sinal. Pode continuar marcando.")}
      </p>

      <ul>
        {toGet.map((item) => (
          <li key={item.id} className="flex">
            <button type="button" aria-label={`Peguei ${item.name}`} onClick={() => pick(item)} className={`flex ${numbers ? "min-h-16.5" : "min-h-14"} min-w-0 flex-1 items-center gap-3.5 pl-5 text-left active:bg-linha/40`}>
              <Falta missing={stillMissing(item)} unit={item.unit} wide={numbers} />
              <span className="min-w-0 flex-1">
                <span className="block text-xl leading-tight font-semibold break-words">{item.name}</span>
                {item.others.length > 0 && <span className="block text-sm text-tinta-suave">{whoElse(item)}</span>}
              </span>
            </button>
            <button type="button" aria-label={`Tirar ${item.name} desta compra`} onClick={() => send({ kind: "mark", itemId: item.id, status: "skipped", quantity: stillMissing(item) })} className="flex w-14 items-center justify-center text-tinta-suave">
              <XIcon aria-hidden="true" className="size-5" />
            </button>
          </li>
        ))}
      </ul>
      {purchase.items.length === 0 && <p className="px-5 py-4 text-lg">A lista do grupo está vazia. O que você pegar entra em <strong>Fora da lista</strong>.</p>}

      <Dobra title="Os outros já pegaram" count={covered.length}>
        {covered.map((item) => (
          <Linha key={item.id} name={item.name} note={whoElse(item)} action="Pegar mais" onClick={() => pick(item)} />
        ))}
      </Dobra>
      <Dobra title="Tirados desta compra" count={skipped.length}>
        {skipped.map((item) => (
          <Linha key={item.id} name={item.name} action="Voltar" onClick={() => send({ kind: "unmark", itemId: item.id })} />
        ))}
      </Dobra>
    </Tela>
  );
}

const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** Com número, a etiqueta de gôndola. Sem número, o quadradinho amarelo de marcar. */
function Falta({ missing, unit, wide }: { missing: number | null; unit: string | null; wide: boolean }) {
  if (missing !== null) return <Etiqueta unit={unitLabel(unit, missing)}>{amountLabel(missing)}</Etiqueta>;
  return (
    <span className={`flex shrink-0 justify-center ${wide ? "w-16.5" : ""}`}>
      <span className="size-7.5 rounded-xs bg-etiqueta" />
    </span>
  );
}

function Dobra({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="mx-5 mt-4 border-t border-linha">
      <summary className="flex min-h-12 items-center font-bold">{title}<span className="ml-2 text-tinta-suave">{count}</span></summary>
      <ul>{children}</ul>
    </details>
  );
}

function Linha({ name, note, action, onClick }: { name: string; note?: string; action: string; onClick: () => void }) {
  return (
    <li className="flex min-h-13 items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block font-semibold break-words">{name}</span>
        {note && <span className="block text-sm text-tinta-suave">{note}</span>}
      </span>
      <button type="button" aria-label={`${action}: ${name}`} onClick={onClick} className="min-h-12 shrink-0 px-1 font-bold text-secao">{action}</button>
    </li>
  );
}

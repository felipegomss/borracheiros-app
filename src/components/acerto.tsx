"use client";

import { useActionState, useState } from "react";
import { markPaid, undoPaid, type MoneyState } from "@/app/contas/actions";
import type { Transfer } from "@/lib/split";

const Erro = ({ state }: { state: MoneyState }) => <p role="alert" className="mt-2 font-semibold empty:hidden">{state?.error}</p>;

/** Pede um segundo toque: marcar pago sem querer bagunça a conta dos outros. */
export function JaPaguei({ transfer, label, confirm }: { transfer: Transfer; label: string; confirm: string }) {
  const [sure, setSure] = useState(false);
  const [state, action, pending] = useActionState(markPaid, null);
  return (
    <form action={action} className="mt-4">
      <input type="hidden" name="from" value={transfer.from} />
      <input type="hidden" name="to" value={transfer.to} />
      <input type="hidden" name="cents" value={transfer.cents} />
      {sure ? (
        <div className="flex gap-2.5">
          <button type="button" onClick={() => setSure(false)} className="botao border-2 border-secao text-secao">Não</button>
          <button disabled={pending} className="botao botao-secao flex-1">{pending ? "Marcando…" : confirm}</button>
        </div>
      ) : (
        <button type="button" onClick={() => setSure(true)} className="botao botao-secao w-full">{label}</button>
      )}
      <Erro state={state} />
    </form>
  );
}

export function Desfazer({ id, label }: { id: string; label: string }) {
  const [state, action, pending] = useActionState(undoPaid, null);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button disabled={pending} aria-label={label} className="min-h-11 px-1 font-bold underline underline-offset-4">{pending ? "…" : "Desfazer"}</button>
      <Erro state={state} />
    </form>
  );
}

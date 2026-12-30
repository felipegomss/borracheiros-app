"use client";

import { useActionState, useState } from "react";
import { markPaid, undoPaid, type MoneyState } from "@/app/contas/actions";
import { formatReais, type Transfer } from "@/lib/split";

const Erro = ({ state }: { state: MoneyState }) => <p role="alert" className="mt-2 font-semibold empty:hidden">{state?.error}</p>;

/**
 * Uma transferência que falta. Pede um segundo toque: marcar pago sem querer bagunça a conta dos outros.
 * `alone`: é a única, então nome e valor já estão no saldo logo acima e aqui fica só o botão.
 */
export function Acertar({ transfer, name, paying, alone }: { transfer: Transfer; name: string; paying: boolean; alone: boolean }) {
  const [sure, setSure] = useState(false);
  const [state, action, pending] = useActionState(markPaid, null);
  const value = formatReais(transfer.cents);
  return (
    <form action={action} className="py-3">
      <input type="hidden" name="from" value={transfer.from} />
      <input type="hidden" name="to" value={transfer.to} />
      <input type="hidden" name="cents" value={transfer.cents} />
      <div className="flex items-center justify-between gap-3">
        {!alone && (
          <span className="min-h-12 min-w-0">
            <span className="block text-lg leading-tight font-semibold break-words">{name}</span>
            <span className="block text-lg tabular-nums">{value}</span>
          </span>
        )}
        {!sure && (
          <button type="button" onClick={() => setSure(true)} aria-label={`${paying ? "Já paguei" : "Já recebi"}, ${name}, ${value}`} className={alone ? "botao botao-secao flex-1" : "botao min-h-12 shrink-0 border-2 border-tinta"}>
            {paying ? "Já paguei" : "Já recebi"}
          </button>
        )}
      </div>
      {sure && (
        <div className={`flex gap-2.5 ${alone ? "" : "mt-2.5"}`}>
          <button type="button" onClick={() => setSure(false)} className="botao border-2 border-tinta">Não</button>
          <button disabled={pending} className="botao botao-secao flex-1">{pending ? "Marcando…" : `${paying ? "Paguei" : "Recebi"} ${value}`}</button>
        </div>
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
      <button disabled={pending} aria-label={label} className="min-h-11 font-bold underline underline-offset-4">{pending ? "Desfazendo…" : "Desfazer pagamento"}</button>
      <Erro state={state} />
    </form>
  );
}

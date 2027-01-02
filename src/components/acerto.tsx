"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { markPaid, undoPaid, type MoneyState } from "@/app/contas/actions";
import { formatReais, type Transfer } from "@/lib/split";
import type { Pix } from "@/lib/pix";
import { CopiarPix } from "./chave-pix";

const Erro = ({ state }: { state: MoneyState }) => <p role="alert" className="font-semibold empty:hidden">{state?.error}</p>;

type Props = {
  transfer: Transfer;
  name: string;
  /** Verdadeiro pra quem paga: antes do "Já paguei" vem o Pix de quem recebe. */
  paying: boolean;
  /** É a única: nome e valor já estão no saldo logo acima. */
  alone: boolean;
  /** A chave e de quem ela é. */
  pix?: { key: Pix; owner: string };
  /** Quem recebe acerta junto com alguém: diz de quem é a chave. */
  tell?: boolean;
  /** Num casal que recebe, pra qual dos dois vai este Pix. */
  receiver?: string;
};

/** Uma transferência que falta. Pede um segundo toque: marcar pago sem querer bagunça a conta dos outros. */
export function Acertar({ transfer, name, paying, alone, pix, tell, receiver }: Props) {
  const [sure, setSure] = useState(false);
  const [state, action, pending] = useActionState(markPaid, null);
  const value = formatReais(transfer.cents);
  const wide = paying || alone;
  const why = (
    <Link href={`/contas/porque?de=${transfer.from}&pra=${transfer.to}`} aria-label={`Por que esse valor? ${name}, ${value}`} className="inline-flex min-h-11 items-center font-bold text-secao underline underline-offset-4">
      Por que esse valor?
    </Link>
  );
  return (
    <form action={action} className={`space-y-2.5 ${paying ? "py-4" : "py-3"}`}>
      <input type="hidden" name="from" value={transfer.from} />
      <input type="hidden" name="to" value={transfer.to} />
      <input type="hidden" name="cents" value={transfer.cents} />
      {paying && !alone && (
        <p className="flex items-baseline justify-between gap-3 text-lg leading-tight font-semibold">
          <span className="min-w-0 break-words">{name}</span>
          <span className="shrink-0 font-bold tabular-nums">{value}</span>
        </p>
      )}
      {paying && (pix ? <CopiarPix pix={pix.key} name={pix.owner} tell={tell} /> : <p>{name} ainda não tem chave Pix no app. Combina direto e depois marca aqui.</p>)}
      {alone && receiver && <p>Vai pra {receiver}.</p>}
      <div className="flex items-center justify-between gap-3">
        {!wide && (
          <span className="min-h-12 min-w-0">
            <span className="block text-lg leading-tight font-semibold break-words">{name}</span>
            <span className="block text-lg tabular-nums">{value}</span>
            {receiver && <span className="block text-[0.9375rem] text-tinta-suave">Vai pra {receiver}</span>}
            {why}
          </span>
        )}
        {!sure && (
          <button type="button" onClick={() => setSure(true)} aria-label={`${paying ? "Já paguei" : "Já recebi"}, ${name}, ${value}`} className={wide ? "botao botao-secao flex-1" : "botao min-h-12 shrink-0 border-2 border-tinta"}>
            {paying ? "Já paguei" : "Já recebi"}
          </button>
        )}
      </div>
      {sure && (
        <div className="flex gap-2.5">
          <button type="button" onClick={() => setSure(false)} className="botao border-2 border-tinta">Não</button>
          <button disabled={pending} className="botao botao-secao flex-1">{pending ? "Marcando…" : `${paying ? "Paguei" : "Recebi"} ${value}`}</button>
        </div>
      )}
      {wide && why}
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

"use client";

import { useState, useTransition } from "react";
import { leave } from "@/app/actions";
import { turnOff } from "@/lib/avisos-aparelho";
import { flush, forgetPages, waitingMarks } from "@/lib/fila";

/** Sai do app neste aparelho. Antes, tenta subir o que ficou marcado sem sinal; se não der, avisa. */
export function Sair({ me }: { me: string }) {
  const [stuck, setStuck] = useState(0);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();

  const go = (sure: boolean) =>
    start(async () => {
      setError(false);
      if (!sure && waitingMarks(me)) {
        await flush(me);
        const left = waitingMarks(me);
        setStuck(left);
        if (left) return;
      }
      try {
        await leave();
        await turnOff().catch(() => {});
        await forgetPages().catch(() => {});
        // Página nova inteira: nada do que estava na tela fica na memória.
        window.location.replace("/");
      } catch {
        setError(true);
      }
    });

  return (
    <div className="pt-6">
      {stuck > 0 && (
        <div role="alert" className="mb-4 border-l-6 border-etiqueta bg-white px-4 py-3">
          <p className="font-bold">{stuck === 1 ? "1 marca da compra ainda não subiu." : `${stuck} marcas da compra ainda não subiram.`}</p>
          <p className="mt-1">Se sair agora, fica tudo guardado neste aparelho e só sobe quando você entrar de novo nele.</p>
          <button type="button" onClick={() => setStuck(0)} className="mt-1 min-h-11 font-bold text-secao underline underline-offset-4">Ficar</button>
        </div>
      )}
      <button type="button" disabled={pending} onClick={() => go(stuck > 0)} className="botao w-full border-2 border-secao text-secao">
        {pending ? "Saindo…" : stuck > 0 ? "Sair mesmo assim" : "Sair do app"}
      </button>
      <p role="alert" className="pt-3 font-semibold text-alerta empty:hidden">{error && "Sem sinal. Pra sair do app precisa de internet."}</p>
    </div>
  );
}

"use client";

import { useActionState } from "react";
import { openInvite } from "@/app/actions";

/** Pro app instalado no iPhone, onde o link do grupo abre no Safari e não aqui dentro. */
export function ConviteForm() {
  const [state, action, pending] = useActionState(openInvite, null);
  return (
    <form action={action} className="space-y-3">
      <label htmlFor="convite" className="block font-semibold">Ou cola o link aqui.</label>
      <input id="convite" name="convite" required maxLength={300} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="erro" className="campo" />
      <button disabled={pending} className="botao botao-secao w-full">{pending ? "Abrindo…" : "Continuar"}</button>
      <p id="erro" role="alert" className="min-h-6 font-semibold text-alerta">{state?.error}</p>
    </form>
  );
}

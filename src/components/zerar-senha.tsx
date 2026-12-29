"use client";

import { useState, useTransition } from "react";
import { resetPassword } from "@/app/actions";

/** Dois toques, porque tira a pessoa de todos os aparelhos. */
export function ZerarSenha({ id, name }: { id: string; name: string }) {
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={sure ? `Zerar mesmo a senha de ${name}` : `Zerar a senha de ${name}`}
      onBlur={() => setSure(false)}
      onClick={() => (sure ? start(() => resetPassword(id)) : setSure(true))}
      className={`min-h-11 shrink-0 text-base font-semibold underline underline-offset-4 ${sure ? "text-alerta" : "text-tinta-suave"}`}
    >
      {pending ? "Zerando…" : sure ? "Zerar mesmo" : "Zerar senha"}
    </button>
  );
}

"use client";

import { startTransition, useEffect } from "react";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import { Placa } from "@/components/placa";

const RELOADED = "recarregou";
const ONCE_MS = 60_000;

/** Uma vez por minuto no máximo, pra nunca ficar recarregando sem parar. */
function reloadOnce() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < ONCE_MS) return;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    return;
  }
  window.location.reload();
}

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  // Tela aberta antes de um deploy: o servidor não conhece mais o botão dela, e recarregar resolve.
  const old = unstable_isUnrecognizedActionError(error);
  useEffect(() => { if (old) reloadOnce(); }, [old]);
  return (
    <>
      <Placa>{old ? "O app foi atualizado." : "Deu ruim por aqui."}</Placa>
      <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
        <p>{old ? "Abre de novo e repete o último toque, que não foi feito." : "O app não conseguiu carregar. Tenta de novo daqui a pouco."}</p>
        <button onClick={() => window.location.reload()} className="botao botao-secao w-full">{old ? "Abrir de novo" : "Tentar de novo"}</button>
        <button onClick={() => startTransition(() => { router.push("/"); reset(); })} className="min-h-12 w-full font-bold text-secao underline underline-offset-4">Ir pra Hoje</button>
      </main>
    </>
  );
}

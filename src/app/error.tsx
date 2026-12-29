"use client";

import { Placa } from "@/components/placa";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <>
      <Placa>Deu ruim por aqui.</Placa>
      <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
        <p>O app não conseguiu carregar. Tenta de novo daqui a pouco.</p>
        <button onClick={reset} className="botao botao-secao w-full">
          Tentar de novo
        </button>
      </main>
    </>
  );
}

"use client";

import "./globals.css";
import { Placa } from "@/components/placa";

/** Quando nem a moldura do app carrega, por exemplo com o banco fora do ar. */
export default function GlobalError() {
  return (
    <html lang="pt-BR">
      <body>
        <title>Borracheiros App</title>
        <Placa>Deu ruim por aqui.</Placa>
        <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
          <p>O app não conseguiu carregar. Tenta de novo daqui a pouco.</p>
          <button onClick={() => window.location.reload()} className="botao botao-secao w-full">Tentar de novo</button>
        </main>
      </body>
    </html>
  );
}

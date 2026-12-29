"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { Placa } from "@/components/placa";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <>
      <Placa>Deu ruim por aqui.</Placa>
      <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
        <p>O app não conseguiu carregar. Tenta de novo daqui a pouco.</p>
        <button onClick={() => startTransition(() => { router.refresh(); reset(); })} className="botao botao-secao w-full">Tentar de novo</button>
        <button onClick={() => startTransition(() => { router.push("/"); reset(); })} className="min-h-12 w-full font-bold text-secao underline underline-offset-4">Ir pra Hoje</button>
      </main>
    </>
  );
}

"use client";

import { useLinkStatus } from "next/link";

/** Uma aba do rodapé. Acende no toque, sem esperar a tela chegar: com sinal ruim a pessoa sabe que pegou. */
export function Aba({ on, tile, name, children }: { on: boolean; tile: string; name: string; children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  const lit = on || pending;
  return (
    <span className={`flex min-h-14 flex-col items-center justify-center gap-1.5 text-[min(0.875rem,3.6vw)] leading-none ${lit ? "font-bold text-etiqueta" : ""}`}>
      <span className={`flex h-7.5 w-11 items-center justify-center rounded-sm text-white ${tile} ${lit ? "ring-2 ring-etiqueta ring-offset-2 ring-offset-rodape" : ""} ${pending ? "motion-safe:animate-pulse" : ""}`}>
        {children}
      </span>
      {name}
    </span>
  );
}

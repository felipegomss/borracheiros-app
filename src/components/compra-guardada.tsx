"use client";

import { useEffect, useState } from "react";
import { PAGES } from "@/lib/fila";

/** Sem sinal, leva pra compra que ficou guardada neste aparelho. */
export function CompraGuardada() {
  const [path, setPath] = useState("");
  useEffect(() => {
    void (async () => {
      const saved = (await (await caches.open(PAGES)).keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith("/compras/"));
      setPath(saved.at(-1) ?? "");
    })().catch(() => {});
  }, []);
  // Link comum, não o do Next: sem sinal só a página inteira guardada abre.
  return path ? <a href={path} className="botao botao-secao mt-6 w-full">Continuar a compra sem sinal</a> : null;
}

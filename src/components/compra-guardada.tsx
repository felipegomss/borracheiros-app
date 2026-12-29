"use client";

import { useEffect, useState } from "react";
import { PAGES } from "@/lib/fila";

/** Esta tela aparece no endereço que a pessoa queria abrir: carregar de novo chega nele. */
const retry = () => (window.location.pathname === "/offline" ? window.location.replace("/") : window.location.reload());

/** Sem sinal, leva pra compra que ficou guardada neste aparelho. */
export function CompraGuardada() {
  const [path, setPath] = useState("");
  useEffect(() => {
    void (async () => {
      const saved = (await (await caches.open(PAGES)).keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith("/compras/"));
      setPath(saved.at(-1) ?? "");
    })().catch(() => {});
  }, []);
  // O sinal voltou: a tela segue sozinha.
  useEffect(() => {
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);
  // Link comum, não o do Next: sem sinal só a página inteira guardada abre.
  return (
    <div className="mt-6 space-y-3">
      {path && <a href={path} className="botao botao-secao w-full">Continuar a compra sem sinal</a>}
      <button type="button" onClick={retry} className={`botao w-full ${path ? "border-2 border-secao text-secao" : "botao-secao"}`}>Tentar de novo</button>
    </div>
  );
}

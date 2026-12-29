"use client";

import { createContext, useContext, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Market } from "@/lib/shopping";

type Aqui = { me: { id: string; name: string; nick: string | null } | null; market: Market | null };

const Contexto = createContext<Aqui>({ me: null, market: null });
/** Quem está usando o app neste aparelho e a compra aberta hoje. */
export const useAqui = () => useContext(Contexto);

/** Fora do app por menos que isso é só uma olhada em outra coisa. */
const AWAY_MS = 60_000;
/** Telas em que a pessoa pode estar digitando, ou a própria compra: dali ninguém é levado embora. */
const STAY = /^\/(compras\/|contas\/(novo|gastos\/[^/]+\/mudar))/;

/** Quem está no mercado e abre o app, ou volta pra ele, cai direto na compra. */
export function AquiProvider({ me, market, children }: Aqui & { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const target = market?.mine && !market.stale ? `/compras/${market.id}` : null;
  const now = useRef({ path, target });
  useEffect(() => { now.current = { path, target }; });

  // Ao abrir ou logo depois de entrar. Trocar de aba dentro do app não passa por aqui.
  useEffect(() => {
    if (me?.id && now.current.path === "/" && now.current.target) router.replace(now.current.target);
  }, [me?.id, router]);

  useEffect(() => {
    let left = 0;
    const change = () => {
      if (document.visibilityState === "hidden") { left = Date.now(); return; }
      const { path, target } = now.current;
      if (target && left && Date.now() - left > AWAY_MS && !STAY.test(path) && !document.querySelector("dialog[open]")) router.push(target);
    };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, [router]);

  return <Contexto value={{ me, market }}>{children}</Contexto>;
}

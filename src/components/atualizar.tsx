"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Mantém a tela em dia com o que os outros fazem, só enquanto ela está à vista. */
export function Atualizar({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      // Com uma folha aberta, espera: não mexe na tela de quem está digitando.
      if (document.visibilityState === "visible" && navigator.onLine && !document.querySelector("dialog[open]")) router.refresh();
    };
    const timer = setInterval(refresh, seconds * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, seconds]);
  return null;
}

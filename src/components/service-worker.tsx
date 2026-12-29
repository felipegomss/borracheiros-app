"use client";

import { useEffect } from "react";
import { keepInSync } from "@/lib/avisos-aparelho";

export function ServiceWorker({ me }: { me: string | null }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").then(() => keepInSync(me)).catch(() => {
      // Sem service worker o app funciona igual, só perde a tela "sem conexão" e os avisos.
    });
  }, [me]);
  return null;
}

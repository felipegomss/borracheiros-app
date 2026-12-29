"use client";

import { useEffect, useState } from "react";
import { pendingQueues, postOps, writeQueue } from "@/lib/fila";

/** Fora da tela da compra, sobe as marcas que ficaram no aparelho e avisa enquanto faltar alguma. */
export function Pendentes() {
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    let busy = false;
    const count = () => setWaiting(pendingQueues().reduce((sum, q) => sum + q.ops.length, 0));
    const flush = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        for (const { purchase, me, ops } of pendingQueues()) {
          const res = await postOps(purchase, me, ops);
          // 404 e 400 não têm conserto; 401 e 403 esperam a pessoa certa entrar de novo.
          if (res.ok || res.status === 404 || res.status === 400) writeQueue(purchase, me, []);
        }
      } catch {
        // Sem sinal: tenta de novo daqui a pouco.
      } finally {
        busy = false;
        count();
      }
    };
    const start = setTimeout(() => { count(); void flush(); }, 0);
    const timer = setInterval(flush, 8000);
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, []);

  if (waiting === 0) return null;
  return (
    <p role="status" className="bg-etiqueta px-5 py-2.5 text-center font-semibold text-tinta">
      {waiting === 1 ? "1 marca da compra ainda não subiu." : `${waiting} marcas da compra ainda não subiram.`} Sobe quando tiver sinal.
    </p>
  );
}

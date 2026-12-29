"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { flush, waitingMarks } from "@/lib/fila";
import { useAqui } from "./aqui";

/** Fora da tela da compra, sobe as marcas que ficaram no aparelho e avisa enquanto faltar alguma. */
export function Pendentes() {
  const me = useAqui().me?.id;
  const router = useRouter();
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    if (!me) return;
    const run = async () => {
      if (document.visibilityState !== "visible") return;
      setWaiting(waitingMarks(me));
      if (await flush(me)) router.refresh();
      setWaiting(waitingMarks(me));
    };
    const start = setTimeout(run, 0);
    const timer = setInterval(run, 8000);
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [me, router]);

  if (waiting === 0) return null;
  return (
    <p role="status" className="bg-etiqueta px-5 py-2.5 text-center font-semibold text-tinta">
      {waiting === 1 ? "1 marca da compra ainda não subiu." : `${waiting} marcas da compra ainda não subiram.`} Sobe quando tiver sinal.
    </p>
  );
}

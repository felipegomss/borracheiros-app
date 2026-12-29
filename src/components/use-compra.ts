"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { leavePurchase, PAGES, postOps, readLast, readQueue, setLeft, TIMEOUT_MS, writeLast, writeQueue } from "@/lib/fila";
import { applyOps, enqueue, type Op, type Snapshot } from "@/lib/shopping-ops";

const POLL_MS = 3000;

/**
 * Compra com fila: marcar aparece na hora, fica guardado no aparelho e sobe quando
 * tem sinal. Entre uma marca e outra, busca o que os outros pegaram.
 */
export function useCompra(initial: Snapshot, me: string) {
  const id = initial.id;
  const [server, setServer] = useState(initial);
  const [queue, setQueue] = useState<Op[]>([]);
  const [online, setOnline] = useState(true);
  const [gone, setGone] = useState<"nunca" | "saiu" | "sumiu">("nunca");
  const pending = useRef<Op[]>([]);
  const sending = useRef<Promise<boolean> | null>(null);
  const inFlight = useRef(0);
  /** Já avisou que esta pessoa está no mercado. */
  const arrived = useRef(false);
  const leaving = useRef(false);

  const update = useCallback(
    (next: Op[]) => {
      pending.current = next;
      setQueue(next);
      writeQueue(id, me, next);
    },
    [id, me],
  );

  /** Sobe a fila e traz o estado novo. Devolve true quando não sobrou nada pra subir. */
  const sync = useCallback((): Promise<boolean> => {
    // Depois de sair, nada mais sobe por aqui: poria a pessoa de volta no mercado.
    if (leaving.current) return Promise.resolve(false);
    sending.current ??= (async () => {
      try {
        do {
          const ops = pending.current;
          inFlight.current = ops.length;
          const res = await (ops.length || !arrived.current
            ? postOps(id, me, ops, "in")
            : fetch(`/api/compras/${id}`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }));
          if (res.status === 404 || res.status === 401 || res.status === 403) {
            setGone(res.status === 404 ? "sumiu" : "saiu");
            return false;
          }
          if (res.status === 400 && ops.length) {
            // Marca que o servidor não entende (guardada por uma versão antiga) não pode travar as outras.
            update(pending.current.slice(ops.length));
            continue;
          }
          if (!res.ok) throw new Error(String(res.status));
          arrived.current = true;
          const snapshot = (await res.json()) as Snapshot;
          setServer(snapshot);
          writeLast(id, me, snapshot);
          setOnline(true);
          update(pending.current.slice(ops.length));
        } while (pending.current.length > 0);
        return true;
      } catch {
        setOnline(false);
        return false;
      } finally {
        inFlight.current = 0;
        sending.current = null;
      }
    })();
    return sending.current;
  }, [id, me, update]);

  const send = useCallback(
    (op: Op) => {
      update(enqueue(pending.current, op, inFlight.current));
      void sync();
    },
    [sync, update],
  );

  const leave = useCallback(async () => {
    leaving.current = true;
    // Deixa terminar o que já estava subindo, pra saída chegar por último.
    await sending.current;
    await leavePurchase(id, me);
  }, [id, me]);

  useEffect(() => {
    setLeft(id, me, false);
    // O que ficou no aparelho da última vez entra antes da primeira busca.
    pending.current = [...readQueue(id, me), ...pending.current];
    const wake = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const start = setTimeout(() => {
      setQueue(pending.current);
      // Página aberta sem sinal vem de uma cópia velha; a última vista pode ser mais nova.
      const last = readLast(id, me);
      if (last && last.at > initial.at) setServer((now) => (last.at > now.at ? last : now));
      wake();
      // Guarda esta página, pra compra abrir mesmo sem sinal.
      if ("caches" in window && navigator.onLine) {
        // Junto vão os scripts, que na primeira visita carregam antes de o sw.js assumir.
        const scripts = performance.getEntriesByType("resource").map((r) => r.name).filter((url) => url.includes("/_next/static/"));
        void caches.open(PAGES).then((c) => Promise.allSettled([`/compras/${id}`, ...scripts].map((url) => c.add(url)))).catch(() => {});
      }
    }, 0);
    const timer = setInterval(wake, POLL_MS);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [id, initial.at, me, sync]);

  const purchase = useMemo(() => applyOps(server, queue), [server, queue]);
  return { purchase, send, sync, leave, waiting: queue.length, online, gone };
}

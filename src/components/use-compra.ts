"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyOps, enqueue, type Op, type Snapshot } from "@/lib/shopping-ops";

const POLL_MS = 6000;

function stored(key: string): Op[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? (value as Op[]) : [];
  } catch {
    return [];
  }
}

/**
 * Compra com fila: marcar aparece na hora, fica guardado no aparelho e sobe quando
 * tem sinal. Entre uma marca e outra, busca o que os outros pegaram.
 */
export function useCompra(initial: Snapshot) {
  const url = `/api/compras/${initial.id}`;
  const key = `compra:${initial.id}`;
  const [server, setServer] = useState(initial);
  const [queue, setQueue] = useState<Op[]>([]);
  const [online, setOnline] = useState(true);
  const [gone, setGone] = useState(false);
  const pending = useRef<Op[]>([]);
  const sending = useRef<Promise<boolean> | null>(null);
  const inFlight = useRef(0);

  const update = useCallback(
    (next: Op[]) => {
      pending.current = next;
      setQueue(next);
      try {
        if (next.length) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
      } catch {
        // Sem espaço no aparelho: a fila segue valendo enquanto a tela estiver aberta.
      }
    },
    [key],
  );

  /** Sobe a fila e traz o estado novo. Devolve true quando não sobrou nada pra subir. */
  const sync = useCallback((): Promise<boolean> => {
    sending.current ??= (async () => {
      try {
        do {
          const ops = pending.current;
          inFlight.current = ops.length;
          const res = await fetch(url, ops.length
            ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ops }) }
            : { cache: "no-store" });
          if (res.status === 404 || res.status === 401) {
            setGone(true);
            return false;
          }
          if (res.status === 400 && ops.length) {
            // Marca que o servidor não entende (guardada por uma versão antiga) não pode travar as outras.
            update(pending.current.slice(ops.length));
            continue;
          }
          if (!res.ok) throw new Error(String(res.status));
          setServer((await res.json()) as Snapshot);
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
  }, [update, url]);

  const send = useCallback(
    (op: Op) => {
      update(enqueue(pending.current, op, inFlight.current));
      void sync();
    },
    [sync, update],
  );

  useEffect(() => {
    // O que ficou no aparelho da última vez entra antes da primeira busca.
    pending.current = [...stored(key), ...pending.current];
    const wake = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const start = setTimeout(() => {
      setQueue(pending.current);
      wake();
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
  }, [key, sync]);

  const purchase = useMemo(() => applyOps(server, queue), [server, queue]);
  return { purchase, send, sync, waiting: queue.length, online, gone };
}

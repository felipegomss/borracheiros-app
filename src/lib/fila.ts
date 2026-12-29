import type { Op, Snapshot } from "./shopping-ops";

/**
 * O que a compra guarda no aparelho: a fila de marcas que ainda não subiram e a
 * última cópia vista. Assim fechar o app no meio do mercado não perde nada.
 */
const QUEUE = "compra:";
const LAST = "compra-vista:";
/** Páginas de compra guardadas pra abrir sem sinal. O sw.js usa o mesmo nome. */
export const PAGES = "borracheiros-compras";
export const TIMEOUT_MS = 10_000;

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sem espaço no aparelho: a fila segue valendo enquanto a tela estiver aberta.
  }
}

// A pessoa entra na chave: quem emprestou o celular não manda marca no nome de outro.
export function readQueue(purchase: string, me: string): Op[] {
  const queue = read<Op[]>(`${QUEUE}${purchase}:${me}`);
  // A primeira versão guardava sem a pessoa.
  const old = read<Op[]>(`${QUEUE}${purchase}`);
  if (old) write(`${QUEUE}${purchase}`, null);
  return [...(Array.isArray(old) ? old : []), ...(Array.isArray(queue) ? queue : [])];
}
export const writeQueue = (purchase: string, me: string, ops: Op[]) => write(`${QUEUE}${purchase}:${me}`, ops.length ? ops : null);

export const readLast = (purchase: string, me: string) => read<Snapshot>(`${LAST}${purchase}:${me}`);
export function writeLast(purchase: string, me: string, snapshot: Snapshot) {
  // Só a compra de agora interessa; as outras saem pra não juntar.
  for (const key of Object.keys(localStorage)) if (key.startsWith(LAST) && !key.includes(purchase)) localStorage.removeItem(key);
  write(`${LAST}${purchase}:${me}`, snapshot);
}

/** Filas esquecidas de compras que não estão na tela. */
export function pendingQueues(): { purchase: string; me: string; ops: Op[] }[] {
  try {
    return Object.keys(localStorage).flatMap((key) => {
      const [, purchase, me] = key.match(/^compra:([0-9a-f-]{36}):([0-9a-f-]{36})$/) ?? [];
      const ops = purchase && me ? readQueue(purchase, me) : [];
      return ops.length ? [{ purchase: purchase!, me: me!, ops }] : [];
    });
  } catch {
    return [];
  }
}

export const postOps = (purchase: string, me: string, ops: Op[]) =>
  fetch(`/api/compras/${purchase}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ me, ops }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

/** Limpa o que é do grupo ao sair do aparelho. A fila fica: ainda tem que subir. */
export async function forgetPages(): Promise<void> {
  for (const key of Object.keys(localStorage)) if (key.startsWith(LAST)) localStorage.removeItem(key);
  await caches.delete(PAGES);
}

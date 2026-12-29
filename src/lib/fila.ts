import type { Op, Snapshot } from "./shopping-ops";
import type { Presence } from "./shopping";

/**
 * O que a compra guarda no aparelho: a fila de marcas que ainda não subiram e a
 * última cópia vista. Assim fechar o app no meio do mercado não perde nada.
 */
const QUEUE = "compra:";
const LAST = "compra-vista:";
/** Saiu da compra sem fechar e o servidor ainda não sabe. */
const LEFT = "compra-saiu:";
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

export const setLeft = (purchase: string, me: string, left: boolean) => write(`${LEFT}${purchase}:${me}`, left || null);

/** O que desta pessoa ainda não subiu, compra por compra. A fila de quem mais usou o aparelho espera ela entrar. */
function waitingFor(me: string): { purchase: string; ops: Op[]; left: boolean }[] {
  try {
    const mine = Object.keys(localStorage).flatMap((key) => key.match(/^compra(?:-saiu)?:([0-9a-f-]{36}):([0-9a-f-]{36})$/) ?? []);
    const ids = new Set<string>();
    for (let i = 0; i < mine.length; i += 3) if (mine[i + 2] === me) ids.add(mine[i + 1]!);
    return [...ids].map((purchase) => ({ purchase, ops: readQueue(purchase, me), left: read(`${LEFT}${purchase}:${me}`) === true }));
  } catch {
    return [];
  }
}

export const waitingMarks = (me: string) => waitingFor(me).reduce((sum, w) => sum + w.ops.length, 0);

let flushing: Promise<boolean> | null = null;
/** Sobe tudo o que falta desta pessoa. Devolve true se alguma coisa subiu. Sem sinal, fica guardado. */
export function flush(me: string): Promise<boolean> {
  flushing ??= (async () => {
    let changed = false;
    try {
      for (const { purchase, ops, left } of waitingFor(me)) {
        const res = await postOps(purchase, me, ops, left ? "out" : undefined);
        // 404 e 400 não têm conserto; 401 e 403 esperam a pessoa certa entrar de novo.
        if (!res.ok && res.status !== 404 && res.status !== 400) continue;
        writeQueue(purchase, me, []);
        setLeft(purchase, me, false);
        changed = true;
      }
    } catch {
      // Sem sinal: tenta de novo daqui a pouco.
    }
    return changed;
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Sai do mercado sem fechar a compra, levando junto as marcas que faltavam subir. */
export async function leavePurchase(purchase: string, me: string): Promise<void> {
  setLeft(purchase, me, true);
  await Promise.race([flush(me), new Promise((resolve) => setTimeout(resolve, 5000))]);
}

export const postOps = (purchase: string, me: string, ops: Op[], presence?: Presence) =>
  fetch(`/api/compras/${purchase}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ me, ops, presence }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

/** Fecha a compra pra todos, levando junto o que faltava subir. Falso = não fechou, e nada se perdeu. */
export async function closeForAll(purchase: string, me: string): Promise<boolean> {
  try {
    const ops = readQueue(purchase, me);
    const res = await fetch(`/api/compras/${purchase}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ me, ops, close: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const { kept } = (await res.json()) as { kept: boolean };
    writeQueue(purchase, me, []);
    // Página inteira, não o link do Next: quem abriu o app antes de um deploy já sai na versão nova.
    window.location.assign(kept ? "/compras" : "/lista");
    return true;
  } catch {
    return false;
  }
}

/** Limpa o que é do grupo ao sair do aparelho. A fila fica: ainda tem que subir. */
export async function forgetPages(): Promise<void> {
  for (const key of Object.keys(localStorage)) if (key.startsWith(LAST)) localStorage.removeItem(key);
  await caches.delete(PAGES);
}

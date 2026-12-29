/** Os avisos deste aparelho, do lado do navegador. O envio fica em lib/avisos.ts. */

/** Guarda quem ligou os avisos aqui. Outra pessoa que entrar no aparelho tem que ligar os dela. */
const OWNER = "avisos";
const TIMEOUT_MS = 15_000;

export type Estado = "desligado" | "ligado" | "bloqueado" | "instalar" | "atualizar" | "sem-suporte";

function owner(next?: string | null): string | null {
  try {
    if (next) localStorage.setItem(OWNER, next);
    else if (next === null) localStorage.removeItem(OWNER);
    return localStorage.getItem(OWNER);
  } catch {
    return null;
  }
}

// O iPad se apresenta como Mac, mas Mac não tem tela de toque.
const isApple = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const isSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

export async function readState(me: string): Promise<Estado> {
  if (isApple() && !isInstalled()) return "instalar";
  if (!isSupported()) return isApple() ? "atualizar" : "sem-suporte";
  if (Notification.permission === "denied") return "bloqueado";
  return Notification.permission === "granted" && owner() === me && (await current()) ? "ligado" : "desligado";
}

async function subscribe(key: string): Promise<PushSubscription> {
  const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("service worker parado")), TIMEOUT_MS));
  const { pushManager } = await Promise.race([navigator.serviceWorker.ready, late]);
  const options = { userVisibleOnly: true, applicationServerKey: key };
  try {
    return await pushManager.subscribe(options);
  } catch (err) {
    // Sobrou um registro feito com outra chave: troca pelo novo.
    if (!(err instanceof DOMException) || err.name !== "InvalidStateError") throw err;
    await (await pushManager.getSubscription())?.unsubscribe();
    return pushManager.subscribe(options);
  }
}

async function call(method: "GET" | "PUT" | "POST" | "DELETE", body?: unknown): Promise<Response> {
  const res = await fetch("/api/avisos", {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`avisos: ${res.status}`);
  return res;
}

/** Tem que ser chamada direto do toque: o iPhone só mostra o pedido de permissão assim. */
export async function turnOn(me: string, key: string): Promise<Estado> {
  if ((await Notification.requestPermission()) !== "granted") return readState(me);
  const device = await subscribe(key);
  await call("PUT", { me, device });
  owner(me);
  return "ligado";
}

/** Pede um aviso de teste só pra este aparelho. Falso = o serviço do celular não aceitou. */
export const sendTest = async (): Promise<boolean> => (await (await call("POST")).json()).sent === true;

/** Desliga no aparelho primeiro: mesmo sem sinal, para de chegar. */
export async function turnOff(): Promise<Estado> {
  owner(null);
  await (await current())?.unsubscribe();
  await call("DELETE").catch(() => {});
  return "desligado";
}

async function sync(me: string | null): Promise<void> {
  if (!isSupported()) return;
  const device = await current();
  if (!me || owner() !== me) {
    await device?.unsubscribe();
    return;
  }
  if (Notification.permission !== "granted") return;
  await call("PUT", { me, device: device ?? (await subscribe((await (await call("GET")).json()).key)) });
}

let queue = Promise.resolve();
/** A cada abertura do app: renova o registro de quem ligou, e solta o aparelho de quem não está mais nele. */
export function keepInSync(me: string | null): void {
  queue = queue.then(() => sync(me)).catch(() => {
    // Sem sinal ou sem permissão: tenta de novo na próxima vez que abrir.
  });
}

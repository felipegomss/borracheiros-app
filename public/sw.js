// Avisos das contas e o necessário para o app abrir sem internet: a tela "sem conexão", os arquivos
// estáticos (que têm hash no nome) e a compra em andamento, que a própria tela da
// compra guarda em PAGES. Nada mais do grupo fica em cache.
const CACHE = "borracheiros-v5";
const PAGES = "borracheiros-compras";
const PATIENCE_MS = 6000;
const OFFLINE = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icones/b1-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Com sinal ruim não espera pra sempre: abre a cópia guardada, e a tela se atualiza sozinha.
async function purchase(request, url) {
  const saved = await caches.match(url.pathname);
  const live = fetch(request);
  if (!saved) return live.catch(() => caches.match(OFFLINE));
  const late = new Promise((resolve) => setTimeout(() => resolve(saved), PATIENCE_MS));
  return Promise.race([live.catch(() => saved), late]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(url.pathname.startsWith("/compras/") ? purchase(request, url) : fetch(request).catch(() => caches.match(OFFLINE)));
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icones/")) {
    event.respondWith(
      caches.match(request).then((hit) => hit ?? fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)));
        }
        return res;
      })),
    );
  }
});

// Todo aviso que chega tem que aparecer: o iPhone corta a permissão de quem recebe e não mostra.
self.addEventListener("push", (event) => {
  // O iPhone novo já traz o aviso pronto e mostra sozinho.
  if (event.notification) return;
  let notice = {};
  try { notice = event.data.json().notification ?? {}; } catch { /* chegou vazio ou estragado: mostra o texto padrão */ }
  event.waitUntil(self.registration.showNotification(notice.title ?? "Novidade nas contas", {
    body: notice.body ?? "Abre o app pra ver.",
    icon: "/icones/b1-192.png",
    badge: "/icones/b1-aviso-96.png",
    tag: notice.tag,
    // Mudança num gasto troca o aviso antigo dele, mas toca de novo.
    renotify: Boolean(notice.tag),
    data: { url: notice.navigate ?? "/contas" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/contas", self.location.origin).href;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (!open) return self.clients.openWindow(url);
    await open.focus().catch(() => {});
    return open.navigate(url).catch(() => self.clients.openWindow(url));
  })());
});

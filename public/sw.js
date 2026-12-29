// Só o necessário para o app abrir sem internet: a tela "sem conexão", os arquivos
// estáticos (que têm hash no nome) e a compra em andamento, que a própria tela da
// compra guarda em PAGES. Nada mais do grupo fica em cache.
const CACHE = "borracheiros-v3";
const PAGES = "borracheiros-compras";
const PATIENCE_MS = 6000;
const OFFLINE = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icones/icone-192.png"])).then(() => self.skipWaiting()));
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

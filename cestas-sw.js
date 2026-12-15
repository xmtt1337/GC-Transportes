// Entregas de cestas sem internet: guarda a página (cestas.html, css, js e o mapa) pra ela
// abrir mesmo sem sinal. Registrado por js/cestas.js com escopo "/cestas": o resto do site
// (o sistema) não passa por aqui.
//
// O que NÃO passa por aqui: o servidor do sistema (a lista e as baixas — quem guarda a lista
// e as baixas feitas sem internet é a própria página, no aparelho) e os quadrinhos do mapa.
//
//   - página (navegação): rede primeiro; sem rede, ou demorando, a última guardada — a mesma
//     pra qualquer ?l= (o código do link não entra na chave);
//   - css/js com ?v= e as bibliotecas do jsDelivr (endereço com versão): guardado primeiro;
//   - a página manda a lista do que usa ("guardar"): guarda o que falta e joga fora o css/js
//     de versão velha.

const CACHE = "cestas-v1";
const CDN = "https://cdn.jsdelivr.net/";
const PRAZO_PAGINA_MS = 6000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (ev) => {
    ev.waitUntil((async () => {
        for (const k of await caches.keys()) if (k.startsWith("cestas-") && k !== CACHE) await caches.delete(k);
        await self.clients.claim();
    })());
});

function semBusca(href) {
    const u = new URL(href);
    return u.origin + u.pathname;
}

function doCdn(href) {
    return href.startsWith(CDN);
}

// Biblioteca do jsDelivr pedida por <script src> vem "opaca" (o navegador não sabe o tamanho
// e conta vários MB de espaço por arquivo). Pedida com CORS vem normal — o jsDelivr libera.
function buscar(href) {
    return doCdn(href) ? fetch(href, { mode: "cors", credentials: "omit" }) : fetch(href, { cache: "no-cache" });
}

async function guardar(urls) {
    const cache = await caches.open(CACHE);
    const usados = new Set();
    for (const u of urls || []) {
        let url;
        try { url = new URL(u, self.location.href); } catch { continue; }
        const nosso = url.origin === self.location.origin;
        if (!nosso && !doCdn(url.href)) continue;
        // A página (sem ?v=) é buscada de novo; o resto tem versão no endereço.
        const chave = nosso && !url.search ? semBusca(url.href) : url.href;
        usados.add(chave);
        try {
            if ((url.search || !nosso) && await cache.match(chave)) continue;
            const r = await buscar(url.href);
            if (r.ok) await cache.put(chave, r);
        } catch { /* sem rede agora: fica o que já estava */ }
    }
    // css/js de versão velha saem. As bibliotecas do jsDelivr ficam (PDF e planilha entram
    // quando são usadas, e cada versão tem endereço próprio).
    for (const req of await cache.keys()) {
        if (!doCdn(req.url) && !usados.has(req.url)) await cache.delete(req);
    }
}

self.addEventListener("message", (ev) => {
    const d = ev.data || {};
    if (d.tipo === "guardar" && Array.isArray(d.urls)) ev.waitUntil(guardar(d.urls));
});

async function pagina(req) {
    const cache = await caches.open(CACHE);
    const chave = semBusca(req.url);
    const rede = fetch(req).then((r) => {
        if (r.ok) cache.put(chave, r.clone()).catch(() => {});
        return r;
    });
    const guardada = () => cache.match(chave).then((r) => r || cache.match(new URL("cestas.html", self.registration.scope).href));
    let relogio = null;
    try {
        return await Promise.race([
            rede,
            new Promise((_, falha) => { relogio = setTimeout(() => falha(new Error("demorou")), PRAZO_PAGINA_MS); }),
        ]);
    } catch {
        const g = await guardada();
        if (g) return g;
        return rede; // nunca guardou: espera a rede (ou o erro dela)
    } finally {
        clearTimeout(relogio);
    }
}

async function guardadoPrimeiro(req) {
    const cache = await caches.open(CACHE);
    const achado = await cache.match(req.url);
    if (achado) return achado;
    try {
        const r = await buscar(req.url);
        if (r.ok) {
            cache.put(req.url, r.clone()).catch(() => {});
            return r;
        }
    } catch { /* sem CORS ou sem rede: vai do jeito normal */ }
    return fetch(req);
}

async function redePrimeiro(req) {
    const cache = await caches.open(CACHE);
    try {
        return await fetch(req);
    } catch (e) {
        const g = await cache.match(req.url);
        if (g) return g;
        throw e;
    }
}

self.addEventListener("fetch", (ev) => {
    const req = ev.request;
    if (req.method !== "GET") return;
    if (req.mode === "navigate") { ev.respondWith(pagina(req)); return; }
    const url = new URL(req.url);
    const nosso = url.origin === self.location.origin;
    if (!nosso && !doCdn(url.href)) return; // servidor do sistema, mapa: direto, sem passar aqui
    ev.respondWith(url.search || !nosso ? guardadoPrimeiro(req) : redePrimeiro(req));
});

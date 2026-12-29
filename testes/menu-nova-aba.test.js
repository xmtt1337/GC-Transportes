// Link do menu aberto com a rodinha (ou Ctrl+clique) abre a tela na aba nova, não xmtt.com.br/#.
// O que quebraria em silêncio: o href ficar "#" (aba nova na tela inicial), o clique normal
// recarregar o site inteiro, ou o Ctrl+clique mudar também a tela da aba atual.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");
const routerJs = ler("js", "router.js");
const html = ler("index.html");
const menu = html.slice(html.indexOf('<ul class="menu">'), html.indexOf('class="sidebar-footer"'));

/** Link falso com só o que o router usa. */
function link(rota) {
    const attrs = { href: "#", "data-rota": rota };
    const el = {
        getAttribute: n => (n in attrs ? attrs[n] : null),
        setAttribute: (n, v) => { attrs[n] = v; },
        closest: sel => (sel === "a[data-rota]" ? el : null),
    };
    return el;
}

/** Carrega o router na URL dada, com os links dados no menu. */
function carregar(url, links) {
    const u = new URL(url);
    const ouvintes = {};
    const contexto = vm.createContext({
        console, RegExp,
        location: { hostname: u.hostname, pathname: u.pathname, search: "", hash: "" },
        window: { addEventListener() {} },
        history: { pushState() {}, replaceState() {} },
        document: {
            querySelectorAll: sel => (sel === "a[data-rota]" ? links : []),
            querySelector: () => null,
            addEventListener: (tipo, fn, captura) => { ouvintes[tipo] = { fn, captura }; },
        },
    });
    vm.runInContext(routerJs, contexto, { filename: "router.js" });
    return ouvintes;
}

/** Evento de clique falso; anota o que o router fez com ele. */
function clique(alvo, extra = {}) {
    const ev = { target: alvo, button: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...extra,
        impedido: false, parado: false };
    ev.preventDefault = () => { ev.impedido = true; };
    ev.stopPropagation = () => { ev.parado = true; };
    return ev;
}

test("o link do menu aponta pro endereço da tela (o mesmo da barra)", () => {
    const nfs = link("Fechamentos/NotasFiscais");
    const adm = link("Financeiro/NotasFiscais");
    const torre = link("Extravios/Registros");
    carregar("https://xmtt.com.br/", [nfs, adm, torre]);
    assert.strictEqual(nfs.getAttribute("href"), "/MeusPagamentos/NotasFiscais");
    assert.strictEqual(adm.getAttribute("href"), "/Financeiro/NotasFiscais");
    assert.strictEqual(torre.getAttribute("href"), "/TorreControle/Extravios/Registros");
});

test("todo link do menu ganha um endereço, nenhum fica em #", () => {
    const rotas = [...menu.matchAll(/data-rota="([^"]+)"/g)].map(m => m[1]);
    assert.ok(rotas.length > 90);
    const links = rotas.map(link);
    carregar("https://xmtt.com.br/", links);
    links.forEach((l, i) => {
        const href = l.getAttribute("href");
        assert.ok(href.startsWith("/") && href.length > 1, `${rotas[i]}: ${href}`);
    });
});

test("no github.io o endereço mantém o prefixo", () => {
    const l = link("Fechamentos/NotasFiscais");
    carregar("https://xmtt1337.github.io/GC-Transportes/", [l]);
    assert.strictEqual(l.getAttribute("href"), "/GC-Transportes/MeusPagamentos/NotasFiscais");
});

test("no ambiente local o link fica em # (o site não mora num caminho fixo)", () => {
    const l = link("Fechamentos/NotasFiscais");
    carregar("http://localhost:5500/", [l]);
    assert.strictEqual(l.getAttribute("href"), "#");
});

test("o clique roda na captura, antes do onclick do link", () => {
    const o = carregar("https://xmtt.com.br/", []);
    assert.strictEqual(o.click.captura, true);
    assert.strictEqual(o.mousedown.captura, true);
    assert.strictEqual(o.contextmenu.captura, true);
});

test("clique normal: não recarrega (preventDefault) e deixa o onclick abrir a tela", () => {
    const l = link("Fechamentos/NotasFiscais");
    const o = carregar("https://xmtt.com.br/", [l]);
    const ev = clique(l);
    o.click.fn(ev);
    assert.strictEqual(ev.impedido, true);
    assert.strictEqual(ev.parado, false);
});

test("Ctrl, Cmd ou Shift+clique: o navegador abre a aba nova e a tela atual não muda", () => {
    ["ctrlKey", "metaKey", "shiftKey"].forEach(tecla => {
        const l = link("Fechamentos/NotasFiscais");
        const o = carregar("https://xmtt.com.br/", [l]);
        const ev = clique(l, { [tecla]: true });
        o.click.fn(ev);
        assert.strictEqual(ev.impedido, false, tecla);
        assert.strictEqual(ev.parado, true, tecla);
    });
});

test("Ctrl+clique no ambiente local (link em #) segue abrindo na mesma aba", () => {
    const l = link("Fechamentos/NotasFiscais");
    const o = carregar("http://localhost:5500/", [l]);
    const ev = clique(l, { ctrlKey: true });
    o.click.fn(ev);
    assert.strictEqual(ev.impedido, true);
    assert.strictEqual(ev.parado, false);
});

test("link criado depois do carregamento ganha o endereço antes da rodinha usar", () => {
    const o = carregar("https://xmtt.com.br/", []);
    const novo = link("Fechamentos/Meus");
    o.mousedown.fn({ target: novo });
    assert.strictEqual(novo.getAttribute("href"), "/MeusPagamentos/Fechamentos");
});

test("rota começando com barra não vira link pra outro domínio", () => {
    const a = link("/evil.com/x");
    const b = link("\\evil.com");
    carregar("https://xmtt.com.br/", [a, b]);
    assert.strictEqual(a.getAttribute("href"), "#");
    assert.strictEqual(b.getAttribute("href"), "#");
});

test("nenhum link do menu aponta pra fora do site", () => {
    const rotas = [...menu.matchAll(/data-rota="([^"]+)"/g)].map(m => m[1]);
    const links = rotas.map(link);
    carregar("https://xmtt.com.br/", links);
    links.forEach((l, i) => assert.doesNotMatch(l.getAttribute("href"), /^\/\/|^[a-z]+:/i, rotas[i]));
});

test("clique fora de link do menu não é tocado", () => {
    const o = carregar("https://xmtt.com.br/", []);
    const ev = clique({ closest: () => null });
    o.click.fn(ev);
    assert.strictEqual(ev.impedido, false);
    assert.strictEqual(ev.parado, false);
});

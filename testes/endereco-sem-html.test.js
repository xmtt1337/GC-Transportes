// A barra mostra xmtt.com.br/login, não xmtt.com.br/login.html (o GitHub Pages entrega a página
// nos dois endereços). Depois de entrar, só xmtt.com.br/, não /index.html. No Live Server o
// endereço sem ".html" não abre: lá nada muda.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (arq) => fs.readFileSync(path.join(__dirname, "..", arq), "utf8");

/** O <script> da página que contém o trecho dado. */
function script(html, marca) {
    const i = html.indexOf(marca);
    assert.ok(i >= 0, `trecho não achado: ${marca}`);
    const ini = html.lastIndexOf("<script>", i) + "<script>".length;
    return html.slice(ini, html.indexOf("</script>", i));
}

/** Roda o script na URL dada; devolve o endereço que ficou na barra. */
function rodar(codigo, url, extras = {}) {
    const u = new URL(url);
    const location = { hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash };
    const ctx = vm.createContext({
        location, URLSearchParams, ...extras,
        history: { replaceState: (s, t, d) => {
            const n = new URL(d, url);
            location.pathname = n.pathname; location.search = n.search; location.hash = n.hash;
        } },
    });
    vm.runInContext(codigo, ctx);
    return location.pathname + location.search + location.hash;
}

const LOGIN = script(ler("login.html"), "ENDEREÇO SEM \".html\"");
const REDEF = script(ler("redefinir-senha.html"), "ENDEREÇO SEM \".html\"");

test("login: a barra fica sem o .html", () => {
    assert.strictEqual(rodar(LOGIN, "https://xmtt.com.br/login.html"), "/login");
    assert.strictEqual(rodar(LOGIN, "https://www.xmtt.com.br/login.html"), "/login");
    assert.strictEqual(rodar(LOGIN, "https://xmtt1337.github.io/GC-Transportes/login.html"), "/GC-Transportes/login");
});

test("login já sem .html fica como está", () => {
    assert.strictEqual(rodar(LOGIN, "https://xmtt.com.br/login"), "/login");
});

test("redefinir senha: tira o .html e mantém o código do link", () => {
    assert.strictEqual(rodar(REDEF, "https://xmtt.com.br/redefinir-senha.html?token=abc"), "/redefinir-senha?token=abc");
});

test("no Live Server o .html fica (lá o endereço sem ele não abre)", () => {
    assert.strictEqual(rodar(LOGIN, "http://localhost:5500/login.html"), "/login.html");
    assert.strictEqual(rodar(REDEF, "http://127.0.0.1:5500/redefinir-senha.html"), "/redefinir-senha.html");
});

test("o script do endereço vem depois do HTTPS obrigatório, que continua o primeiro", () => {
    ["login.html", "redefinir-senha.html"].forEach(arq => {
        const html = ler(arq);
        assert.ok(html.indexOf("HTTPS OBRIGATORIO") < html.indexOf("ENDEREÇO SEM"), arq);
    });
});

// index.html: o trecho da URL-base, com um document de mentira (ele cria a tag <base>).
const BASE = script(ler("index.html"), "var _BASES = {");
const doc = { createElement: () => ({}), head: { appendChild() {} } };

test("depois de entrar a barra fica só no domínio, sem /index.html", () => {
    assert.strictEqual(rodar(BASE, "https://xmtt.com.br/index.html", { document: doc }), "/");
    assert.strictEqual(rodar(BASE, "https://xmtt1337.github.io/GC-Transportes/index.html", { document: doc }), "/GC-Transportes/");
    assert.strictEqual(rodar(BASE, "https://xmtt.com.br/index.html?_v=abc", { document: doc }), "/");
});

test("rota vinda do 404.html continua sendo restaurada", () => {
    assert.strictEqual(rodar(BASE, "https://xmtt.com.br/?_rota=Financeiro%2FNotasFiscais", { document: doc }), "/Financeiro/NotasFiscais");
});

test("no Live Server o index.html fica como está", () => {
    assert.strictEqual(rodar(BASE, "http://localhost:5500/index.html", { document: doc }), "/index.html");
});

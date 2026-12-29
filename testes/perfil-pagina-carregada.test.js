// O /perfil voltando antes de a página terminar de carregar os scripts derrubava a pessoa pro
// login (com o token apagado de todas as abas): abrir a tela da URL chamava uma função que
// ainda não existia, e o .catch tratava o erro como sessão morta. Era o que acontecia com o
// clique com a rodinha no menu, que abre a tela direto pela URL numa aba nova.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const CORE = fs.readFileSync(path.join(__dirname, "..", "js", "core.js"), "utf8");

function pedaco(ini, fim) {
    const a = CORE.indexOf(ini), b = CORE.indexOf(fim, a);
    assert.ok(a >= 0 && b > a, `trecho do core.js não achado: ${ini}`);
    return CORE.slice(a, b);
}

const ESPERA = pedaco("function _gcPaginaCarregada", "// O /perfil respondeu");
const INI = CORE.indexOf('fetch(API + "/perfil"');
const CORRENTE = CORE.slice(INI, CORE.indexOf("const username", INI));
const CATCH = CORE.slice(CORE.indexOf(".catch((erro) => {", INI), CORE.indexOf("// ───── CARREGANDO", INI));

function armazem(dados) {
    return { dados, getItem: k => (k in dados ? dados[k] : null), setItem: (k, v) => { dados[k] = String(v); },
        removeItem: k => { delete dados[k]; } };
}

test("enquanto a página carrega, espera o DOMContentLoaded; carregada, segue na hora", async () => {
    let ouvinte = null;
    const doc = { readyState: "loading", addEventListener: (tipo, fn) => { if (tipo === "DOMContentLoaded") ouvinte = fn; } };
    const ctx = vm.createContext({ document: doc, Promise });
    vm.runInContext(ESPERA, ctx);

    let seguiu = false;
    vm.runInContext("_gcPaginaCarregada()", ctx).then(() => { seguiu = true; });
    await new Promise(r => setImmediate(r));
    assert.strictEqual(seguiu, false, "seguiu antes de a página terminar de carregar");
    ouvinte();
    await new Promise(r => setImmediate(r));
    assert.strictEqual(seguiu, true);

    doc.readyState = "interactive";
    let pronto = false;
    vm.runInContext("_gcPaginaCarregada()", ctx).then(() => { pronto = true; });
    await new Promise(r => setImmediate(r));
    assert.strictEqual(pronto, true);
});

test("o menu e a tela da URL só são montados depois de a página carregar", () => {
    assert.match(CORRENTE, /\.then\(data => _gcPaginaCarregada\(\)\.then\(\(\) => data\)\)\s*\.then\(data => \{/);
});

test("a sessão boa é marcada logo depois de ler a pessoa do /perfil", () => {
    const corpo = CORE.slice(CORE.indexOf("const role        = data.usuario.role;", INI), CORE.indexOf("window._gcUser", INI));
    assert.match(corpo, /_gcPerfilOk = true;/);
});

test("o menu só conta como filtrado depois do cargo e do que a empresa usa", () => {
    const corpo = CORE.slice(INI, CORE.indexOf(".catch((erro) => {", INI));
    const filtrado = corpo.indexOf("_gcMenuFiltrado = true;");
    assert.ok(filtrado > corpo.indexOf('#sidebar [data-roles]'), "marcado antes do filtro por cargo");
    assert.ok(filtrado > corpo.indexOf("xmModulosAplicar(data.modulos)"), "marcado antes do filtro por empresa");
    assert.ok(filtrado < corpo.indexOf("_rotaAbrirAtual()"), "a tela da URL abre depois do menu filtrado");
});

test("erro antes de o menu ser filtrado: fica logado, mas o menu some e pede F5", () => {
    const sidebar = { style: {} };
    const avisos = [];
    const ctx = vm.createContext({
        _gcSaindo: false,
        _gcPerfilOk: true,
        _gcMenuFiltrado: false,
        console: { error() {} },
        document: { getElementById: id => (id === "sidebar" ? sidebar : null) },
        gcAlert: t => avisos.push(t),
        gcEstaComo: () => false,
        sessionStorage: armazem({}),
        localStorage: armazem({ token: "tok" }),
        window: { location: { href: "", reload() {} } },
    });
    const pegar = vm.runInContext(`(${CATCH.replace(/^\.catch\(/, "").replace(/\);\s*$/, "")})`, ctx);
    pegar(new TypeError("x"));
    assert.strictEqual(sidebar.style.display, "none");
    assert.strictEqual(avisos.length, 1);
    assert.strictEqual(ctx.localStorage.dados.token, "tok");
    assert.strictEqual(ctx.window.location.href, "");
});

test("erro de tela depois do /perfil bom não desloga nem apaga o token", () => {
    const erros = [];
    const ctx = vm.createContext({
        _gcSaindo: false,
        _gcPerfilOk: true,
        _gcMenuFiltrado: true,
        console: { error: (...a) => erros.push(a) },
        gcEstaComo: () => false,
        sessionStorage: armazem({}),
        localStorage: armazem({ token: "tok" }),
        GC_TOKEN_COMO: "gc_token_como",
        window: { location: { href: "", reload() {} } },
    });
    const pegar = vm.runInContext(`(${CATCH.replace(/^\.catch\(/, "").replace(/\);\s*$/, "")})`, ctx);
    pegar(new ReferenceError("abrirAdminNFs is not defined"));
    assert.strictEqual(ctx.localStorage.dados.token, "tok");
    assert.strictEqual(ctx.window.location.href, "");
    assert.strictEqual(erros.length, 1);

    // /perfil recusado (sessão morta): segue indo pro login, como sempre.
    ctx._gcPerfilOk = false;
    pegar(new Error());
    assert.strictEqual(ctx.localStorage.dados.token, undefined);
    assert.strictEqual(ctx.window.location.href, "login.html");
});

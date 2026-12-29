/**
 * Entrar na conta de outra pessoa (js/entrar-como.js e o trecho de sessão do js/core.js).
 *
 * O que se protege:
 *   - só o dev vê "Entrar na conta", e não em conta de dev, conta inativa ou já dentro de outra;
 *   - a entrada vale só nesta aba: o token da pessoa fica no sessionStorage e o do dev segue
 *     no localStorage, intocado — renovar, adotar token do navegador e o evento storage não
 *     misturam os dois;
 *   - a entrada acabando (pessoa desativada, sessão do dev mudou) volta pra conta do dev, sem
 *     apagar o token dele, e conta o motivo;
 *   - a faixa do alto mostra em que conta se está (nome com acento, escapado) e o caminho de volta.
 * Pessoas inventadas.
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const CORE = fs.readFileSync(path.join(__dirname, "..", "js", "core.js"), "utf8");
const FONTE = fs.readFileSync(path.join(__dirname, "..", "js", "entrar-como.js"), "utf8");

const pedaco = (ini, fim) => {
    const a = CORE.indexOf(ini), b = CORE.indexOf(fim);
    assert.ok(a >= 0 && b > a, `trecho do core.js não achado: ${ini}`);
    return CORE.slice(a, b);
};
const CORE_COMO = pedaco("const GC_TOKEN_COMO", "if (!token) window.location.href");
const CORE_FUNCOES_COMO = pedaco("const GC_TOKEN_COMO", "// `let` e não `const`");
const CORE_SAIDA = pedaco("function _gcForcarSaida", "const _gcFetchOriginal");
const CORE_SESSAO = pedaco("function _gcAdotarTokenDoNavegador", "// Pergunta de tempos em tempos");

function tokenDe(dados) {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    return `${b64({ alg: "HS256" })}.${b64({ empresa: "gc", n: Math.random(), ...dados })}.assinatura`;
}
const TOKEN_DEV = tokenDe({ id: 5, role: "dev" });
const TOKEN_COMO = tokenDe({ id: 21, role: "entregador", name: "João Teste", como: 5 });

function armazem(dados = {}) {
    return {
        dados: { ...dados },
        getItem(k) { return this.dados[k] ?? null; },
        setItem(k, v) { this.dados[k] = String(v); },
        removeItem(k) { delete this.dados[k]; },
    };
}

function carregarCore({ sessao = {}, local = { token: TOKEN_DEV } } = {}) {
    const ouvintes = {};
    const ctx = {
        atob: (s) => Buffer.from(s, "base64").toString("binary"),
        localStorage: armazem(local),
        sessionStorage: armazem(sessao),
        window: {
            addEventListener: (ev, fn) => { ouvintes[ev] = fn; },
            location: {
                recarregou: 0, foiPara: null,
                reload() { this.recarregou++; }, replace(u) { this.foiPara = u; },
                set href(u) { this.foiPara = u; },
            },
        },
    };
    vm.createContext(ctx);
    vm.runInContext(CORE_COMO, ctx);
    vm.runInContext("let _gcSaindo = false;", ctx);
    vm.runInContext(CORE_SAIDA, ctx);
    vm.runInContext(CORE_SESSAO, ctx);
    return { ctx, ouvintes, token: () => vm.runInContext("token", ctx) };
}

test("core.js: na aba da entrada vale o token da pessoa; nas outras, o do dev", () => {
    assert.strictEqual(carregarCore({ sessao: { gc_token_como: TOKEN_COMO } }).token(), TOKEN_COMO);
    const outra = carregarCore();
    assert.strictEqual(outra.token(), TOKEN_DEV);
    assert.strictEqual(outra.ctx.gcEstaComo(), false);
});

test("core.js: renovar na conta da pessoa guarda na aba e não toca no token do dev", () => {
    const a = carregarCore({ sessao: { gc_token_como: TOKEN_COMO } });
    const renovado = tokenDe({ id: 21, role: "entregador", como: 5, n: 2 });
    a.ctx._gcGuardarToken(renovado);
    assert.strictEqual(a.ctx.sessionStorage.dados.gc_token_como, renovado);
    assert.strictEqual(a.ctx.localStorage.dados.token, TOKEN_DEV);
});

test("core.js: na conta da pessoa, não adota o token do navegador nem recarrega pelo evento storage", () => {
    const a = carregarCore({ sessao: { gc_token_como: TOKEN_COMO } });
    assert.strictEqual(a.ctx._gcAdotarTokenDoNavegador(), false);
    assert.strictEqual(a.token(), TOKEN_COMO);
    a.ouvintes.storage({ key: "token", newValue: tokenDe({ id: 5, role: "dev", empresa: "norte" }) });
    assert.strictEqual(a.ctx.window.location.recarregou, 0);
});

test("core.js: a entrada acabou: volta pra conta do dev, com o motivo, sem apagar o token dele", () => {
    const a = carregarCore({ sessao: { gc_token_como: TOKEN_COMO } });
    a.ctx._gcForcarSaida("revogada", "Sua conta foi desativada.");
    assert.strictEqual(a.ctx.sessionStorage.dados.gc_token_como, undefined);
    assert.strictEqual(a.ctx.sessionStorage.dados.gc_como_fim, "Sua conta foi desativada.");
    assert.strictEqual(a.ctx.localStorage.dados.token, TOKEN_DEV);
    assert.strictEqual(a.ctx.window.location.recarregou, 1);
    assert.strictEqual(a.ctx.window.location.foiPara, null, "não vai pro login");

    // Fora da entrada, a saída segue igual: apaga o token e vai pro login.
    const b = carregarCore();
    b.ctx._gcForcarSaida("expirou");
    assert.strictEqual(b.ctx.localStorage.dados.token, undefined);
    assert.strictEqual(b.ctx.window.location.foiPara, "login.html");
});

function carregar({ role = "dev", sessao = {}, fetch, host = "localhost", rotas = false } = {}) {
    const alertas = [];
    const pedidos = [];
    let faixa = null;
    const conteudo = { insertAdjacentHTML: (onde, html) => { faixa = { onde, html }; } };
    const ctx = {
        API: "https://api.teste",
        token: TOKEN_DEV,
        console,
        atob: (s) => Buffer.from(s, "base64").toString("binary"),
        sessionStorage: armazem(sessao),
        window: { _gcUser: { role } },
        document: {
            querySelector: (sel) => (sel === ".content" ? conteudo : null),
            getElementById: (id) => (id === "gc-como-faixa" && faixa ? {} : null),
        },
        location: {
            hostname: host, recarregou: 0, foiPara: null,
            reload() { this.recarregou++; }, replace(u) { this.foiPara = u; },
        },
        gcConfirm: (msg, ok) => ok(),
        gcAlert: (msg, titulo) => alertas.push({ msg, titulo }),
        fetch: async (url, op) => { pedidos.push({ url, op }); return fetch(url, op); },
    };
    vm.createContext(ctx);
    vm.runInContext(CORE_FUNCOES_COMO, ctx);
    if (rotas) vm.runInContext(`const _ROTA_HOSTS = ["xmtt.com.br"]; const _ROTA_BASE = "";`, ctx);
    vm.runInContext(FONTE, ctx);
    return { ctx, alertas, pedidos, faixa: () => faixa };
}

const ENTREGADOR = { id: 21, username: "TESTE21", name: "Pessoa \"Teste\" <b>", role: "entregador", active: true };

test("item do menu: só o dev vê, e não em conta de dev, inativa ou já dentro de outra", () => {
    const { ctx } = carregar();
    const html = ctx.gcEntrarComoItemHtml(ENTREGADOR, "_fecharMenusUsuario");
    assert.match(html, /onclick="_fecharMenusUsuario\(\);gcEntrarComo\(21, this\.dataset\.nome\)"/);
    assert.match(html, /data-nome="Pessoa &quot;Teste&quot; &lt;b&gt;"/);
    assert.match(html, />Entrar na conta</);
    assert.strictEqual(ctx.gcEntrarComoItemHtml({ ...ENTREGADOR, role: "dev" }, "f"), "");
    assert.strictEqual(ctx.gcEntrarComoItemHtml({ ...ENTREGADOR, active: false }, "f"), "");
    assert.notStrictEqual(ctx.gcEntrarComoItemHtml({ ...ENTREGADOR, role: "diretor" }, "f"), "");

    for (const role of ["diretor", "admin", "finance", "entregador"]) {
        assert.strictEqual(carregar({ role }).ctx.gcEntrarComoItemHtml(ENTREGADOR, "f"), "", role);
    }
    const dentro = carregar({ sessao: { gc_token_como: TOKEN_COMO } });
    assert.strictEqual(dentro.ctx.gcEntrarComoItemHtml(ENTREGADOR, "f"), "");
});

test("entrar: pede ao servidor, guarda o token na aba e abre do Início", async () => {
    const a = carregar({ fetch: async () => ({ ok: true, json: async () => ({ success: true, token: TOKEN_COMO }) }) });
    a.ctx.gcEntrarComo(21, "Pessoa Teste");
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(a.pedidos[0].url, "https://api.teste/admin/usuarios/21/entrar-como");
    assert.strictEqual(a.pedidos[0].op.method, "POST");
    assert.strictEqual(a.pedidos[0].op.headers.Authorization, "Bearer " + TOKEN_DEV);
    assert.strictEqual(a.ctx.sessionStorage.dados.gc_token_como, TOKEN_COMO);
    assert.strictEqual(a.ctx.location.recarregou, 1);

    // No domínio com rotas, vai pra raiz (a tela de Cadastros não existe pra quem se entrou).
    const b = carregar({ host: "xmtt.com.br", rotas: true, fetch: async () => ({ ok: true, json: async () => ({ token: TOKEN_COMO }) }) });
    b.ctx.gcEntrarComo(21, "Pessoa Teste");
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(b.ctx.location.foiPara, "/");
});

test("entrar recusado: mostra o motivo do servidor e não guarda nada", async () => {
    const a = carregar({ fetch: async () => ({ ok: false, json: async () => ({ error: "A conta está inativa. Ative antes de entrar nela." }) }) });
    a.ctx.gcEntrarComo(24, "Pessoa Teste");
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(a.ctx.sessionStorage.dados.gc_token_como, undefined);
    assert.strictEqual(a.ctx.location.recarregou, 0);
    assert.match(a.alertas[0].msg, /inativa/);
});

test("faixa: aparece na aba da entrada, com o nome (acento, escapado) e o cargo; voltar tira o token", () => {
    const a = carregar({ sessao: { gc_token_como: TOKEN_COMO } });
    const faixa = a.faixa();
    assert.ok(faixa, "a faixa não apareceu");
    assert.strictEqual(faixa.onde, "afterbegin");
    assert.match(faixa.html, /Você está na conta de <b>João Teste<\/b> · Entregador\./);
    assert.match(faixa.html, /onclick="gcVoltarDaConta\(\)"/);
    assert.match(a.ctx.gcComoFaixaHtml({ name: "<x>", role: "motorista" }), /<b>&lt;x&gt;<\/b> · Motorista/);

    a.ctx.gcVoltarDaConta();
    assert.strictEqual(a.ctx.sessionStorage.dados.gc_token_como, undefined);
    assert.strictEqual(a.ctx.location.recarregou, 1);

    assert.strictEqual(carregar().faixa(), null, "fora da entrada, sem faixa");
});

test("de volta porque a entrada acabou: conta o motivo uma vez", () => {
    const a = carregar({ sessao: { gc_como_fim: "Sua conta foi desativada." } });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(a.alertas)), [{ msg: "Sua conta foi desativada.", titulo: "Você voltou para a sua conta" }]);
    assert.strictEqual(a.ctx.sessionStorage.dados.gc_como_fim, undefined);
});

test("o histórico de acessos mostra a entrada na conta de outra pessoa, com o detalhe escapado", () => {
    const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "usuarios.js"), "utf8");
    const ctx = { console, window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener() {} } };
    vm.createContext(ctx);
    vm.runInContext(fonte, ctx);
    vm.runInContext(`function _cadEsc(t) { return String(t ?? "").replace(/</g, "&lt;"); }`, ctx);
    const html = ctx._cadAcessoEventoHtml({ evento: "entrou_como", detalhe: "Pessoa <Teste> (entregador)" });
    assert.match(html, /Entrou na conta de outra pessoa/);
    assert.match(html, /Pessoa &lt;Teste> \(entregador\)/);
    assert.match(ctx._cadAcessoEventoHtml({ evento: "senha_errada" }), /Senha errada/);
    assert.match(ctx._cadAcessoEventoHtml({ evento: "login", substituiu: true }), /derrubou o aparelho anterior/);
});

test("as três listas (Entregadores, Motoristas, Usuários) oferecem o item, e o index carrega o arquivo", () => {
    const ler = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.match(ler("js/usuarios.js"), /gcEntrarComoItemHtml\(u, "_fecharMenusUsuario"\)/);
    assert.match(ler("js/motoristas.js"), /gcEntrarComoItemHtml\(u, "_fecharMenusMotorista"\)/);
    assert.match(ler("js/usuarios-gc.js"), /gcEntrarComoItemHtml\(u, "_fecharMenusUsuario"\)/);
    const index = ler("index.html");
    // Depois do modals.js (o aviso de volta usa o gcAlert) e do core.js.
    const modals = index.indexOf('src="js/modals.js'), core = index.indexOf('src="js/core.js');
    const meu = index.indexOf('src="js/entrar-como.js?v=');
    assert.ok(meu > modals && meu > core, "entrar-como.js tem de vir depois do modals.js e do core.js");
    // Sair na conta da pessoa sai só dela: as outras abas seguem na conta do dev.
    assert.match(ler("js/admin.js"), /function logout\(\) \{[\s\S]*?if \(typeof gcEstaComo === "function" && gcEstaComo\(\)\) return gcVoltarDaConta\(\);[\s\S]*?localStorage\.removeItem\("token"\)/);
});

test("core.js: /perfil falhando na conta da pessoa volta pra conta do dev, sem apagar o token dele", () => {
    const ini = CORE.indexOf('fetch(API + "/perfil"');
    const trecho = CORE.slice(CORE.indexOf(".catch((erro) => {", ini), CORE.indexOf("// ───── CARREGANDO", ini));
    assert.ok(trecho.length > 0, "o .catch do /perfil não foi achado");
    const ctx = {
        _gcSaindo: false,
        _gcPerfilOk: false,
        _gcMenuFiltrado: false,
        console,
        sessionStorage: armazem({ gc_token_como: TOKEN_COMO }),
        localStorage: armazem({ token: TOKEN_DEV }),
        window: { location: { recarregou: 0, href: "", reload() { this.recarregou++; } } },
    };
    vm.createContext(ctx);
    vm.runInContext(CORE_FUNCOES_COMO, ctx);
    const pegar = vm.runInContext(`(${trecho.replace(/^\.catch\(/, "").replace(/\);\s*$/, "")})`, ctx);
    pegar();
    assert.strictEqual(ctx.localStorage.dados.token, TOKEN_DEV);
    assert.strictEqual(ctx.sessionStorage.dados.gc_token_como, undefined);
    assert.strictEqual(ctx.window.location.recarregou, 1);

    // Já saindo (a sessão caiu e _gcForcarSaida cuidou): não faz nada de novo.
    ctx.sessionStorage.dados.gc_token_como = TOKEN_COMO;
    ctx._gcSaindo = true;
    pegar();
    assert.strictEqual(ctx.localStorage.dados.token, TOKEN_DEV);
    assert.strictEqual(ctx.window.location.recarregou, 1);

    // Fora da entrada, segue como era: apaga o token e vai pro login.
    ctx._gcSaindo = false;
    delete ctx.sessionStorage.dados.gc_token_como;
    pegar();
    assert.strictEqual(ctx.localStorage.dados.token, undefined);
    assert.strictEqual(ctx.window.location.href, "login.html");
});

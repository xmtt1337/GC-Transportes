/**
 * Testes do seletor de bases da barra de cima (js/bases.js) e da opção "todas as bases" da
 * tela de Usuários (js/usuarios-gc.js).
 *
 * O que se protege: quem não troca não ganha setinha nem lista; a busca ignora acento; o
 * clique acha a base certa mesmo com a lista filtrada; a troca guarda o token novo antes de
 * recarregar; e a opção de liberar só aparece pra quem o servidor deixa, em conta de dev.
 * Empresas e pessoas inventadas.
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const FONTE = fs.readFileSync(path.join(__dirname, "..", "js", "bases.js"), "utf8");

function carregar(extra = {}) {
    const elementos = {};
    const sandbox = {
        API: "https://api.teste",
        console,
        document: {
            getElementById: (id) => elementos[id] || null,
            addEventListener() {}, removeEventListener() {},
            createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }),
            body: { appendChild() {} },
        },
        localStorage: {
            dados: { token: "token-antigo" },
            getItem(k) { return this.dados[k] ?? null; },
            setItem(k, v) { this.dados[k] = v; },
        },
        location: { recarregou: 0, reload() { this.recarregou++; } },
        ...extra,
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(FONTE, sandbox);
    return { ctx: sandbox, elementos };
}

const BASES = [
    { empresa: "gc", nome: "Empresa Teste", sigla: "ET", cidade: "cacador", cidade_label: "Caçador" },
    { empresa: "gc", nome: "Empresa Teste", sigla: "ET", cidade: "videira", cidade_label: "Videira" },
    { empresa: "norte", nome: "Norte <Teste>", sigla: "NT", cidade: null, cidade_label: null },
];
const ATUAL = { empresa: "gc", nome: "Empresa Teste", sigla: "ET", cidade: "cacador", cidade_label: "Caçador" };

test("rótulo: empresa · cidade, ou só a empresa", () => {
    const { ctx } = carregar();
    assert.strictEqual(ctx.xmBaseRotulo(BASES[1]), "Empresa Teste · Videira");
    assert.strictEqual(ctx.xmBaseRotulo(BASES[2]), "Norte <Teste>");
});

test("busca sem acento e sem maiúscula, pela cidade, empresa ou sigla", () => {
    const { ctx } = carregar();
    assert.deepStrictEqual(ctx.xmBaseFiltrar(BASES, "CACA").map((b) => b.cidade), ["cacador"]);
    assert.deepStrictEqual(ctx.xmBaseFiltrar(BASES, "nt").map((b) => b.empresa), ["norte"]);
    assert.strictEqual(ctx.xmBaseFiltrar(BASES, "  ").length, 3);
    assert.strictEqual(ctx.xmBaseFiltrar(BASES, "lages").length, 0);
});

test("base atual: mesma empresa e mesma cidade (sem cidade conta como igual)", () => {
    const { ctx } = carregar();
    assert.strictEqual(ctx.xmBaseEhAtual(BASES[0], ATUAL), true);
    assert.strictEqual(ctx.xmBaseEhAtual(BASES[1], ATUAL), false);
    assert.strictEqual(ctx.xmBaseEhAtual(BASES[2], { empresa: "norte", cidade: null }), true);
    assert.strictEqual(ctx.xmBaseEhAtual(BASES[2], null), false);
});

test("botão: quem não troca vê a base sem setinha e sem clique", () => {
    const { ctx } = carregar();
    const so = ctx.xmBaseBotaoHtml({ atual: ATUAL, bases: [] });
    assert.match(so, /disabled/);
    assert.doesNotMatch(so, /xm-base-seta|onclick/);
    assert.match(so, /Empresa Teste/);
    assert.match(so, /Caçador/);

    const troca = ctx.xmBaseBotaoHtml({ atual: ATUAL, bases: BASES });
    assert.match(troca, /xm-base-seta/);
    assert.match(troca, /onclick="xmBaseAlternar\(event\)"/);
    assert.doesNotMatch(troca, /disabled/);
});

test("botão: empresa sem logo mostra a sigla, escapada", () => {
    const { ctx } = carregar();
    const html = ctx.xmBaseBotaoHtml({ atual: { empresa: "norte", nome: "Norte <Teste>", sigla: "<b>", cidade: null }, bases: [] });
    assert.match(html, /&lt;B&gt;/);
    assert.match(html, /Norte &lt;Teste&gt;/);
    assert.doesNotMatch(html, /<b>/);
    assert.doesNotMatch(html, /xm-base-cidade/);
});

test("lista filtrada: o clique leva o índice da lista inteira; a atual vem marcada", () => {
    const { ctx } = carregar();
    const html = ctx.xmBaseItensHtml({ atual: ATUAL, bases: BASES }, "norte");
    assert.match(html, /xmBaseEscolher\(2\)/);
    assert.doesNotMatch(html, /xmBaseEscolher\(0\)/);

    const todas = ctx.xmBaseItensHtml({ atual: ATUAL, bases: BASES }, "");
    assert.strictEqual((todas.match(/xm-base-item atual/g) || []).length, 1);
    assert.match(todas, /aria-selected="true"[\s\S]*xmBaseEscolher\(0\)/);
    assert.match(ctx.xmBaseItensHtml({ atual: ATUAL, bases: BASES }, "lages"), /Nenhuma base encontrada/);
});

test("trocar de empresa: guarda o token novo e recarrega", async () => {
    const pedidos = [];
    const { ctx } = carregar({
        fetch: async (url, op) => {
            pedidos.push({ url, op });
            return { ok: true, json: async () => ({ success: true, token: "token-novo" }) };
        },
    });
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);
    ctx.xmBaseEscolher(2);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(pedidos[0].url, "https://api.teste/bases/entrar");
    assert.deepStrictEqual(JSON.parse(pedidos[0].op.body), { empresa: "norte", cidade: null });
    assert.strictEqual(pedidos[0].op.headers.Authorization, "Bearer token-antigo");
    assert.strictEqual(ctx.localStorage.dados.token, "token-novo");
    assert.strictEqual(ctx.location.recarregou, 1);
});

test("trocar de cidade: sem token novo, só recarrega; recusa mostra o erro e não recarrega", async () => {
    let resposta = { ok: true, corpo: { success: true, recarregar: true } };
    const itens = { innerHTML: "" };
    const { ctx, elementos } = carregar({
        fetch: async () => ({ ok: resposta.ok, json: async () => resposta.corpo }),
    });
    elementos["xm-base-itens"] = itens;
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);

    ctx.xmBaseEscolher(1);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(ctx.localStorage.dados.token, "token-antigo");
    assert.strictEqual(ctx.location.recarregou, 1);

    resposta = { ok: false, corpo: { error: "Você não tem acesso a esta base." } };
    ctx.xmBaseEscolher(2);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(ctx.location.recarregou, 1);
    assert.match(itens.innerHTML, /não tem acesso/);
});

test("escolher a base atual só fecha a lista, sem pedir nada", () => {
    let pediu = false;
    const { ctx } = carregar({ fetch: async () => { pediu = true; } });
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);
    ctx.xmBaseEscolher(0);
    assert.strictEqual(pediu, false);
});

test("Usuários: liberar só em conta de dev e só pra quem o servidor deixa; tirar aparece na marcada", () => {
    const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "usuarios-gc.js"), "utf8");
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    vm.runInContext(fonte, ctx);
    const pode = { ids: [5], pode_gerenciar: true };
    assert.deepStrictEqual({ ...ctx.gcUsrTodasBases(pode, { id: 5, role: "dev" }) }, { marcada: true, pode: true });
    assert.deepStrictEqual({ ...ctx.gcUsrTodasBases(pode, { id: 6, role: "dev" }) }, { marcada: false, pode: true });
    assert.deepStrictEqual({ ...ctx.gcUsrTodasBases(pode, { id: 7, role: "admin" }) }, { marcada: false, pode: false });
    // Marcada e depois perdeu o cargo de dev: ainda dá pra tirar.
    assert.deepStrictEqual({ ...ctx.gcUsrTodasBases({ ids: [7], pode_gerenciar: true }, { id: 7, role: "admin" }) }, { marcada: true, pode: true });
    assert.deepStrictEqual({ ...ctx.gcUsrTodasBases({ ids: [5], pode_gerenciar: false }, { id: 5, role: "dev" }) }, { marcada: true, pode: false });
    assert.deepStrictEqual({ ...ctx.gcUsrTodasBases(null, { id: 5, role: "dev" }) }, { marcada: false, pode: false });
});

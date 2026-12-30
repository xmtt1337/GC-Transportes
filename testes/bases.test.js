/**
 * Testes do seletor de bases do alto da barra lateral (js/bases.js) e dos cargos que a tela
 * de Usuários oferece (js/usuarios-gc.js).
 *
 * O que se protege: o seletor ocupa o lugar do logo na barra lateral e não existe mais na
 * barra de cima; até o GET /bases responder fica o selo da XMTT; o logo leva pro Início pra
 * todo mundo (quem troca abre a lista pelo nome); quem não troca não ganha setinha nem lista;
 * a barra fechando fecha a lista; a busca ignora acento; o
 * clique acha a base certa mesmo com a lista filtrada; a troca guarda o token novo antes de
 * recarregar; a troca de cidade avisa as outras abas (que recarregam: seguiriam no polo antigo),
 * menos na conta de outra pessoa (entrar como), onde o pedido vai com o token dela; e o seletor
 * de cargo não oferece o que a pessoa não pode dar (dev só pro dev,
 * diretor só pro topo). Ver todas as bases é do cargo dev: não há mais o que liberar.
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

test("botão: quem não troca vê a base sem setinha, e o clique volta pro Início", () => {
    const { ctx } = carregar();
    const so = ctx.xmBaseBotaoHtml({ atual: ATUAL, bases: [] });
    assert.match(so, /onclick="irParaHome\(\)"/);
    assert.match(so, /title="Empresa Teste · Caçador · Início"/);
    assert.doesNotMatch(so, /xm-base-seta|xmBaseAlternar|aria-haspopup|xm-base-logo/);
    assert.strictEqual((so.match(/<button/g) || []).length, 1, "quem não troca tem um botão só");
    assert.match(so, /<span class="xm-base-nome">Empresa Teste<\/span><span class="xm-base-cidade">Caçador<\/span>/);

    const troca = ctx.xmBaseBotaoHtml({ atual: ATUAL, bases: BASES });
    assert.match(troca, /xm-base-seta/);
    // O logo segue levando pro Início; quem abre a lista é o nome com a setinha.
    assert.match(troca, /^<button type="button" class="xm-base-logo" onclick="irParaHome\(\)"[^>]*>[\s\S]*?xm-base-selo[\s\S]*?<\/button>/);
    assert.match(troca, /class="xm-base-botao xm-base-trocar" id="xm-base-botao" onclick="xmBaseAlternar\(event\)"[^>]*>[\s\S]*Empresa Teste[\s\S]*xm-base-seta/);
    assert.strictEqual((troca.match(/irParaHome/g) || []).length, 1);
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

function classes(iniciais = []) {
    const c = new Set(iniciais);
    return { contains: (x) => c.has(x), add: (x) => c.add(x), remove: (x) => c.delete(x), tem: c };
}

function comBarra(extra = {}) {
    const filhos = [];
    const vigias = [];
    const { ctx, elementos } = carregar({
        MutationObserver: class {
            constructor(fn) { this.fn = fn; vigias.push(this); }
            observe(alvo, op) { this.alvo = alvo; this.op = op; }
        },
        ...extra,
    });
    elementos.sidebar = { classList: classes(["expanded"]) };
    elementos["xm-base"] = { classList: classes(), innerHTML: "", appendChild: (el) => { filhos.push(el); elementos[el.id] = el; } };
    const atributos = {};
    elementos["xm-base-botao"] = { setAttribute: (k, v) => { atributos[k] = v; } };
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);
    return { ctx, elementos, filhos, atributos, vigias };
}

test("o clique no nome abre e fecha a lista, que nasce dentro do seletor", () => {
    const { ctx, elementos, filhos, atributos } = comBarra();
    ctx.xmBaseAlternar({ stopPropagation() {} });
    assert.strictEqual(filhos.length, 1, "a lista precisa nascer dentro do seletor, não no <body>");
    assert.strictEqual(filhos[0].hidden, false);
    assert.match(filhos[0].innerHTML, /xmBaseEscolher\(2\)/);
    assert.ok(elementos["xm-base"].classList.contains("aberta"));
    assert.strictEqual(atributos["aria-expanded"], "true");
    ctx.xmBaseAlternar({ stopPropagation() {} });
    assert.strictEqual(filhos[0].hidden, true);
    assert.ok(!elementos["xm-base"].classList.contains("aberta"));
    assert.strictEqual(atributos["aria-expanded"], "false");
});

test("a barra se fechou com a lista aberta: a lista fecha junto", () => {
    const { ctx, elementos, filhos, vigias } = comBarra();
    vm.runInContext("_xmBaseVigiarBarra()", ctx);
    assert.strictEqual(vigias.length, 1);
    assert.strictEqual(vigias[0].alvo, elementos.sidebar);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(vigias[0].op.attributeFilter)), ["class"]);

    ctx.xmBaseAlternar({ stopPropagation() {} });
    vigias[0].fn(); // mudou outra classe, a barra segue aberta
    assert.strictEqual(filhos[0].hidden, false);

    elementos.sidebar.classList.remove("expanded");
    vigias[0].fn();
    assert.strictEqual(filhos[0].hidden, true);
    assert.ok(!elementos["xm-base"].classList.contains("aberta"));
});

test("redesenhar o seletor (empresa salva) fecha a lista antes", async () => {
    const { ctx, elementos, filhos } = comBarra({
        fetch: async () => ({ ok: true, json: async () => ({ atual: ATUAL, bases: BASES }) }),
    });
    ctx.xmBaseAlternar({ stopPropagation() {} });
    assert.strictEqual(filhos[0].hidden, false);
    await ctx.xmBasesCarregar();
    assert.strictEqual(filhos[0].hidden, true);
    assert.match(elementos["xm-base"].innerHTML, /xm-base-trocar/);
});

test("index.html: o seletor ocupa o lugar do logo na barra lateral e saiu da barra de cima", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const barra = html.slice(html.indexOf('<nav class="sidebar"'), html.indexOf("</nav>"));
    const topo = html.slice(html.indexOf('<div class="topbar">'), html.indexOf('<div class="main">'));
    assert.ok(barra.length > 0 && topo.length > 0);
    assert.strictEqual((html.match(/id="xm-base"/g) || []).length, 1);
    assert.ok(barra.indexOf('id="xm-base"') !== -1, "o seletor não está na barra lateral");
    assert.ok(barra.indexOf('id="xm-base"') < barra.indexOf('<ul class="menu">'), "o seletor tem de vir antes do menu");
    assert.ok(!topo.includes("xm-base"), "sobrou o seletor na barra de cima");
    assert.ok(!/logo-img|Logo GC|branca completa/.test(barra), "sobrou o logo fixo na barra lateral");
    // Até o GET /bases responder (ou se falhar): visível, com o selo da XMTT, levando pro Início.
    const seletor = barra.slice(barra.indexOf('id="xm-base"'), barra.indexOf('<ul class="menu">'));
    assert.match(seletor, /^id="xm-base" class="xm-base">/, "o seletor não pode nascer escondido");
    assert.match(seletor, /onclick="irParaHome\(\)"[^>]*>\s*<span class="xm-base-selo"><img src="img\/favicon-xm-branco\.png"/);

    const css = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
    assert.ok(!/\.xm-base[^{]*~\s*h1/.test(css), "sobrou regra do seletor ao lado do título");
    assert.match(css, /\.sidebar:not\(\.expanded\) \.xm-base-lista \{ display: none; \}/);
});

test("escolher a base atual só fecha a lista, sem pedir nada", () => {
    let pediu = false;
    const { ctx } = carregar({ fetch: async () => { pediu = true; } });
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);
    ctx.xmBaseEscolher(0);
    assert.strictEqual(pediu, false);
});

test("Usuários: o seletor de cargo só oferece o que a pessoa pode dar", () => {
    const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "usuarios-gc.js"), "utf8");
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    vm.runInContext(fonte, ctx);
    const cargos = (role) => JSON.parse(JSON.stringify(ctx.gcUsrCargosQueDa(role)));
    // "fechamento" (faz o fechamento inteiro e aprova viagens): só o topo dá.
    assert.deepStrictEqual(cargos("dev"), ["user", "admin", "fechamento", "diretor", "dev"]);
    assert.deepStrictEqual(cargos("diretor"), ["user", "admin", "fechamento", "diretor"]);
    assert.deepStrictEqual(cargos("fechamento"), []);
    assert.deepStrictEqual(cargos("admin"), ["user", "admin"]);
    assert.deepStrictEqual(cargos("finance"), ["user", "admin"]);
    assert.deepStrictEqual(cargos("user"), ["user"]);
    assert.deepStrictEqual(cargos("sac"), []);
    assert.deepStrictEqual(cargos(undefined), []);
    // A opção "todas as bases" saiu: o dev vê todas sozinho.
    assert.ok(!/todas as bases/i.test(fonte.replace(/\/\/.*$/gm, "")), "sobrou a opção de liberar todas as bases");
});

test("Usuários: ao abrir os modais, os cargos que a pessoa não dá somem do seletor", () => {
    const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "usuarios-gc.js"), "utf8");
    const opcoes = ["user", "admin", "diretor", "dev"].map(value => ({ value, hidden: false, disabled: false }));
    const els = { "ngc-role": { options: opcoes, value: "" } };
    const ctx = {
        console,
        window: { _gcUser: { role: "diretor" } },
        document: { getElementById: (id) => els[id] || null },
    };
    vm.createContext(ctx);
    vm.runInContext(fonte, ctx);
    ctx._gcCargosNoSeletor("ngc-role");
    const escondidas = opcoes.filter(o => o.hidden && o.disabled).map(o => o.value);
    assert.deepStrictEqual(escondidas, ["dev"]);
});

test("trocar de cidade avisa as outras abas; a aba que recebe o aviso recarrega", async () => {
    const ouvintes = {};
    const { ctx } = carregar({
        fetch: async () => ({ ok: true, json: async () => ({ success: true, recarregar: true }) }),
        addEventListener: (ev, fn) => { ouvintes[ev] = fn; },
        Date: { now: () => 1234 },
    });
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);
    ctx.xmBaseEscolher(1);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(ctx.localStorage.dados.xm_base_trocada, "1234");
    assert.strictEqual(ctx.location.recarregou, 1);

    assert.strictEqual(typeof ouvintes.storage, "function", "escuta o aviso das outras abas");
    ouvintes.storage({ key: "token", newValue: "x" });
    ouvintes.storage({ key: "xm_base_trocada", newValue: null });
    assert.strictEqual(ctx.location.recarregou, 1, "outra chave, ou aviso apagado, não recarrega");
    ouvintes.storage({ key: "xm_base_trocada", newValue: "5678" });
    assert.strictEqual(ctx.location.recarregou, 2);
});

test("trocar de empresa não usa o aviso: o token novo já avisa as outras abas", async () => {
    const { ctx } = carregar({
        fetch: async () => ({ ok: true, json: async () => ({ success: true, token: "token-novo" }) }),
    });
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);
    ctx.xmBaseEscolher(2);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(ctx.localStorage.dados.xm_base_trocada, undefined);
});

test("na conta de outra pessoa: a troca vai com o token dela, sem aviso, e o aviso de fora não recarrega", async () => {
    const pedidos = [];
    const { ctx } = carregar({
        fetch: async (url, op) => { pedidos.push(op); return { ok: true, json: async () => ({ success: true, recarregar: true }) }; },
        gcEstaComo: () => true,
        gcTokenComo: () => "token-da-pessoa",
    });
    vm.runInContext(`_xmBases = ${JSON.stringify({ atual: ATUAL, bases: BASES })}`, ctx);
    ctx.xmBaseEscolher(1);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(pedidos[0].headers.Authorization, "Bearer token-da-pessoa");
    assert.strictEqual(ctx.localStorage.dados.xm_base_trocada, undefined, "o polo do dev não mudou");
    assert.strictEqual(ctx.location.recarregou, 1, "a própria aba recarrega");
    ctx._xmBaseOutraAbaTrocou({ key: "xm_base_trocada", newValue: "1" });
    assert.strictEqual(ctx.location.recarregou, 1, "o dev trocou de cidade na aba dele: esta segue na pessoa");
});

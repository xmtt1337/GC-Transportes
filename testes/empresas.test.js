/**
 * Tela Sistema › Empresas (js/empresas.js) e o menu do que cada empresa usa (js/modulos.js).
 *
 * O que se protege:
 *   - empresa com tudo ligado (a GC) não perde nada do menu;
 *   - parte desligada some do menu — no menu DE VERDADE do index.html —, grupo que ficou vazio
 *     some com o título, e o resto continua;
 *   - o endereço direto de uma tela desligada não abre, e o de uma ligada abre;
 *   - a tela: busca sem acento, situação de cada empresa com o texto certo, interruptores pelo
 *     catálogo do servidor, e nada do que vem do servidor entra no HTML sem escapar.
 * Empresas inventadas.
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");

// ── DOM mínimo, montado a partir do HTML do menu: só ul, li e a (o resto é ignorado). ──
function montarMenu(html) {
    const todos = [];
    function no(tag, attrs, pai) {
        const classes = new Set(String(attrs.class || "").split(/\s+/).filter(Boolean));
        const display = /display\s*:\s*none/.test(attrs.style || "") ? "none" : "";
        const n = {
            tagName: tag.toUpperCase(), attrs, children: [], parentElement: pai, style: { display },
            classList: {
                add: (...c) => c.forEach(x => classes.add(x)),
                remove: (...c) => c.forEach(x => classes.delete(x)),
                contains: c => classes.has(c),
            },
            classes,
            getAttribute: (k) => (k in attrs ? attrs[k] : null),
            closest(tagBusca) {
                for (let x = this; x; x = x.parentElement) if (x.tagName === tagBusca.toUpperCase()) return x;
                return null;
            },
            get previousElementSibling() {
                if (!pai) return null;
                const i = pai.children.indexOf(this);
                return i > 0 ? pai.children[i - 1] : null;
            },
            get nextElementSibling() {
                return pai ? pai.children[pai.children.indexOf(this) + 1] || null : null;
            },
            querySelectorAll(sel) {
                const dentro = todos.filter(x => x !== this && ehDentro(x, this));
                return dentro.filter(x => sel.split(",").some(s => casa(x, s.trim())));
            },
        };
        if (pai) pai.children.push(n);
        todos.push(n);
        return n;
    }
    const ehDentro = (x, raiz) => { for (let p = x.parentElement; p; p = p.parentElement) if (p === raiz) return true; return false; };
    // "a[data-rota]", "li", "ul.submenu"
    function casa(x, s) {
        const m = s.match(/^(\w+)(?:\.([\w-]+))?(?:\[([\w-]+)\])?$/);
        if (!m) throw new Error("seletor que o teste não conhece: " + s);
        if (x.tagName !== m[1].toUpperCase()) return false;
        if (m[2] && !x.classes.has(m[2])) return false;
        if (m[3] && !(m[3] in x.attrs)) return false;
        return true;
    }
    const raiz = no("nav", { id: "sidebar" }, null);
    let atual = raiz;
    const re = /<(\/?)(ul|li|a)\b([^>]*)>/g;
    let m;
    while ((m = re.exec(html))) {
        if (m[1]) { atual = atual.parentElement || raiz; continue; }
        const attrs = {};
        m[3].replace(/([\w-]+)="([^"]*)"/g, (_, k, v) => { attrs[k] = v; });
        atual = no(m[2], attrs, atual);
    }
    const porId = (id) => todos.find(x => x.attrs.id === id) || null;
    // Visível = nada nele nem acima escondido pelo módulo (o cargo fica de fora: o teste olha só o módulo).
    const some = (x) => { for (let p = x; p && p !== raiz; p = p.parentElement) if (p.classes.has("xm-sem-modulo")) return true; return false; };
    const link = (rota) => todos.filter(x => x.tagName === "A" && x.attrs["data-rota"] === rota);
    return { raiz, porId, some, link, todos };
}

function menuDoIndex() {
    const html = ler("index.html");
    const ini = html.indexOf('<nav class="sidebar" id="sidebar">');
    const fim = html.indexOf("</nav>", ini);
    assert.ok(ini > 0 && fim > ini, "achei a barra lateral no index.html");
    return montarMenu(html.slice(ini + '<nav class="sidebar" id="sidebar">'.length, fim));
}

function carregarModulos() {
    const menu = menuDoIndex();
    const sandbox = { console, document: { getElementById: (id) => (id === "sidebar" ? menu.raiz : menu.porId(id)) } };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(ler("js", "modulos.js"), sandbox);
    return { s: sandbox, menu };
}

const TUDO = {
    shopee: true, loggi: true, anjun: true, imile: true, jadlog: true, total_express: true, planejamento: true,
    transferencias: true, devolucoes: true, ativos: true, extravios: true, fechamento: true, antecipacoes: true,
    notas_entregadores: true, fiscal: true,
};

test("tudo ligado (a GC) ou sem resposta do servidor: nada some do menu", () => {
    for (const modulos of [TUDO, undefined, null]) {
        const { s, menu } = carregarModulos();
        s.xmModulosAplicar(modulos);
        assert.deepStrictEqual(menu.todos.filter(x => x.classes.has("xm-sem-modulo")), []);
        assert.strictEqual(s.xmModuloBloqueia("Fechamento/Resumo"), false);
    }
});

test("Shopee desligada: os grupos da Shopee somem com o título; Loggi e o resto ficam", () => {
    const { s, menu } = carregarModulos();
    s.xmModulosAplicar({ ...TUDO, shopee: false });
    for (const id of ["grupo-op-shopee", "grupo-torre-shopee"]) {
        const ul = menu.porId(id);
        assert.ok(ul.classes.has("xm-sem-modulo"), id);
        assert.ok(ul.previousElementSibling.classes.has("xm-sem-modulo"), "o título do grupo " + id);
    }
    assert.ok(menu.link("CriarAT").every(menu.some), "Criar AT do entregador");
    assert.ok(menu.link("Conferencia/Shopee").every(menu.some), "Conferência da rota do entregador");
    assert.ok(menu.link("ConsultaNFs").every(menu.some), "Consulta de NFs");
    assert.ok(!menu.porId("grupo-op-loggi").classes.has("xm-sem-modulo"));
    assert.ok(menu.link("Conferencias/Loggi").every(x => !menu.some(x)));
    assert.ok(menu.link("Fechamento/Resumo").every(x => !menu.some(x)));
    assert.ok(!menu.porId("grupo-op-transportadoras").classes.has("xm-sem-modulo"), "ainda há outras transportadoras");
});

test("nenhuma transportadora: o grupo Transportadoras some inteiro, na Operação e na Torre", () => {
    const { s, menu } = carregarModulos();
    s.xmModulosAplicar({ ...TUDO, shopee: false, loggi: false, anjun: false, imile: false, jadlog: false, total_express: false });
    for (const id of ["grupo-op-transportadoras", "grupo-torre-transportadoras"]) {
        const ul = menu.porId(id);
        assert.ok(ul.classes.has("xm-sem-modulo"), id);
        assert.ok(ul.previousElementSibling.classes.has("xm-sem-modulo"), "título " + id);
    }
    assert.ok(menu.porId("menu-baixas").classes.has("xm-sem-modulo"), "Baixas só tinha a Total Express");
    assert.ok(!menu.porId("menu-operacao").classes.has("xm-sem-modulo"), "a Operação tem outras telas");
    assert.ok(menu.link("Operacao/Bipagem").every(x => !menu.some(x)));
});

test("Fechamento desligado: o menu Fechamento some; Notas Fiscais dos entregadores fica (é outra parte)", () => {
    const { s, menu } = carregarModulos();
    s.xmModulosAplicar({ ...TUDO, fechamento: false });
    assert.ok(menu.porId("menu-fechamento").classes.has("xm-sem-modulo"));
    assert.ok(menu.porId("submenu-fechamento").classes.has("xm-sem-modulo"));
    assert.ok(menu.link("Fechamentos/Meus").every(menu.some));
    assert.ok(menu.link("Financeiro/Pagamentos").every(menu.some));
    assert.ok(menu.link("Fechamentos/NotasFiscais").every(x => !menu.some(x)));
    assert.ok(menu.link("Pagamentos/Configuracoes").every(x => !menu.some(x)), "Configurações de pagamento continua");
});

test("partes do meio: Planejamento, Ativos, Extravios e Devoluções somem com o título do grupo", () => {
    const { s, menu } = carregarModulos();
    s.xmModulosAplicar({ ...TUDO, planejamento: false, ativos: false, extravios: false, devolucoes: false });
    for (const id of ["menu-planejamento", "menu-ativos", "menu-extravios"]) assert.ok(menu.porId(id).classes.has("xm-sem-modulo"), id);
    assert.ok(menu.porId("subgroup-devolucoes-op").classes.has("xm-sem-modulo"));
    assert.ok(menu.porId("subgroup-devolucoes-op").previousElementSibling.classes.has("xm-sem-modulo"));
    assert.ok(menu.link("TorreControle/Loggi/Extravios").every(menu.some));
    assert.ok(menu.link("Ativos/Conversas").every(menu.some), "o Ativos dentro de cada transportadora também");
    assert.ok(menu.link("TorreControle/NaRua/Loggi").every(x => !menu.some(x)));
});

test("endereço direto: tela desligada não abre; ligada abre", () => {
    const { s } = carregarModulos();
    s.xmModulosAplicar({ ...TUDO, fechamento: false, shopee: false, devolucoes: false });
    for (const rota of ["Fechamento/Resumo", "Fechamentos/Meus", "Shopee/LineHaul", "CriarAT", "SPX/AgencyRouter",
        "TorreControle/Shopee/POD", "Operacao/DevolucoesReceber", "DevolucoesMotorista/Buscar"]) {
        assert.strictEqual(s.xmModuloBloqueia(rota), true, rota);
    }
    for (const rota of ["Fechamentos/NotasFiscais", "Conferencias/Loggi", "Operacao/Bipagem", "Cadastros/Usuarios",
        "Sistema/Empresas", "Macros", ""]) {
        assert.strictEqual(s.xmModuloBloqueia(rota), false, rota);
    }
});

test("toda parte do catálogo do servidor tem regra aqui, e toda regra acha algum link no menu", () => {
    const { s, menu } = carregarModulos();
    const catalogo = ["shopee", "loggi", "anjun", "imile", "jadlog", "total_express", "planejamento", "transferencias",
        "devolucoes", "custodia", "onhold", "ativos", "extravios", "tickets_pnr", "fechamento", "viagens", "antecipacoes", "notas_entregadores", "fiscal"];
    // Partes sem link no menu: o servidor some com elas (onhold = item de Macros + programa XM - OnHold).
    const semMenu = ["onhold"];
    assert.deepStrictEqual(Object.keys(vm.runInContext("_XM_MODULOS_REGRAS", s)).sort(), [...catalogo].sort());
    for (const chave of semMenu) assert.deepStrictEqual([...vm.runInContext(`_XM_MODULOS_REGRAS.${chave}.rotas`, s)], [], chave);
    for (const chave of catalogo.filter(c => !semMenu.includes(c))) {
        const { s: s2, menu: m2 } = carregarModulos();
        s2.xmModulosAplicar({ ...TUDO, [chave]: false });
        assert.ok(m2.todos.some(x => x.classes.has("xm-sem-modulo")), `${chave} desligado esconde alguma coisa`);
    }
    assert.ok(menu);
});

// ── A tela (js/empresas.js) ──
function carregarTela() {
    const sandbox = { console, API: "https://api.teste", document: { getElementById: () => null } };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(ler("js", "empresas.js"), sandbox);
    return sandbox;
}

const EMPRESAS = [
    { id: 1, slug: "gc", nome: "Empresa Principal Teste", sigla: "EP", cnpj: null, principal: true, cidades: ["Cidade A", "Cidade B"], situacao: { status: "ok" } },
    { id: 2, slug: "norte", nome: "Logística Norte Teste", sigla: "LN", cnpj: "12345678000100", cidades: [], situacao: { status: "fora" } },
    { id: 3, slug: "sul", nome: "Sul Entregas Teste", sigla: "SE", cnpj: null, cidades: [], situacao: { status: "erro" } },
];

test("tela: busca por nome sem acento, por sigla e pelo CNPJ", () => {
    const s = carregarTela();
    assert.deepStrictEqual(s.xmEmpFiltrar(EMPRESAS, "logistica").map(e => e.id), [2]);
    assert.deepStrictEqual(s.xmEmpFiltrar(EMPRESAS, "SE").map(e => e.id), [3]);
    assert.deepStrictEqual(s.xmEmpFiltrar(EMPRESAS, "345678").map(e => e.id), [2]);
    assert.strictEqual(s.xmEmpFiltrar(EMPRESAS, "  ").length, 3);
});

test("tela: situação com texto pra gente, e a linha mostra as cidades", () => {
    const s = carregarTela();
    assert.strictEqual(s.xmEmpSituacao({ status: "ok" }).texto, "Funcionando");
    assert.strictEqual(s.xmEmpSituacao({ status: "fora" }).texto, "Esperando ligar");
    assert.strictEqual(s.xmEmpSituacao({ status: "pendente" }).texto, "Preparando…");
    assert.strictEqual(s.xmEmpSituacao({ status: "erro" }).classe, "erro");
    assert.strictEqual(s.xmEmpSituacao({ status: "desativada" }).texto, "Desativada");
    const linha = s.xmEmpLinhaHtml(EMPRESAS[0], true);
    assert.match(linha, /Funcionando · 2 cidades/);
    assert.match(linha, /emp-item atual/);
});

test("tela: interruptores pelo catálogo, em grupos, ligado conforme a empresa", () => {
    const s = carregarTela();
    const catalogo = [
        { chave: "shopee", nome: "Shopee", grupo: "Transportadoras" },
        { chave: "loggi", nome: "Loggi", grupo: "Transportadoras" },
        { chave: "fechamento", nome: "Fechamento da quinzena", grupo: "Financeiro" },
    ];
    assert.deepStrictEqual(JSON.parse(JSON.stringify(s.xmEmpGrupos(catalogo).map(g => [g.grupo, g.itens.length]))),
        [["Transportadoras", 2], ["Financeiro", 1]]);
    const html = s.xmEmpModulosHtml(catalogo, { shopee: true, loggi: false, fechamento: true });
    assert.strictEqual((html.match(/gc-toggle--on/g) || []).length, 2);
    assert.match(html, /xmEmpModulo\('loggi', true\)/, "o desligado liga no clique");
    assert.match(html, /xmEmpModulo\('shopee', false\)/, "o ligado desliga no clique");
});

test("tela: o que vem do servidor entra escapado", () => {
    const s = carregarTela();
    const ruim = { id: 9, slug: "x", nome: '<img src=x onerror="alert(1)">', sigla: "X", razao_social: '"><script>', cidades: ['<b>c</b>'], situacao: { status: "ok" } };
    const tudo = s.xmEmpLinhaHtml(ruim, false) + s.xmEmpDadosHtml(ruim) + s.xmEmpCidadesHtml(ruim);
    assert.ok(!/<img src=x/.test(tudo) && !/<script>/.test(tudo) && !/<b>c<\/b>/.test(tudo));
    assert.match(tudo, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
});

test("tela: a empresa nova não tem logo nem cancela pra lugar nenhum; a logo reduz sem aumentar", () => {
    const s = carregarTela();
    const nova = s.xmEmpDadosHtml(null);
    assert.match(nova, /Criar empresa/);
    assert.doesNotMatch(nova, /Trocar logo/);
    assert.match(s.xmEmpDadosHtml(EMPRESAS[1]), /Trocar logo/);
    assert.deepStrictEqual({ ...s.xmEmpMedidas(1024, 512) }, { largura: 256, altura: 128 });
    assert.deepStrictEqual({ ...s.xmEmpMedidas(100, 80) }, { largura: 100, altura: 80 });
});

test("index.html: menu Empresas no Sistema, a tela e os scripts com versão", () => {
    const html = ler("index.html");
    assert.match(html, /<li id="menu-item-empresas" style="display:none"><a href="#" data-rota="Sistema\/Empresas" onclick="abrirEmpresas\(event\)">/);
    assert.match(html, /<div id="tela-empresas" class="view tela-full">/);
    assert.match(html, /<script src="js\/modulos\.js\?v=\d{8}[a-z]"><\/script>/);
    assert.match(html, /<script src="js\/empresas\.js\?v=\d{8}[a-z]"><\/script>/);
    const router = ler("js", "router.js");
    assert.match(router, /"Sistema\/Empresas":\s+\(\) => abrirEmpresas\(\)/);
    assert.match(router, /"tela-empresas":\s+"Sistema\/Empresas"/);
    assert.match(router, /xmModuloBloqueia\(caminho\)/, "o endereço direto passa pela regra");
    assert.match(ler("js", "core.js"), /xmModulosAplicar\(data\.modulos\)/);
});

test("logo enviada (js/bases.js): baixada uma vez com login, entra no lugar da sigla; sem logo, a fixa ou a sigla", async () => {
    const pedidos = [];
    const marcados = [];
    const sandbox = {
        console, API: "https://api.teste",
        localStorage: { getItem: () => "token-teste" },
        URL: { createObjectURL: () => "blob:logo-teste" },
        fetch: (url, op) => { pedidos.push([url, op.headers.Authorization]); return Promise.resolve({ ok: true, blob: () => Promise.resolve({}) }); },
        document: {
            getElementById: () => null,
            querySelectorAll: () => marcados,
        },
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(ler("js", "bases.js"), sandbox);

    const antes = sandbox.xmLogoSeloHtml("emp-selo", "norte", "2026-12-14T10:00:00Z", "NT");
    assert.match(antes, /data-xm-logo="norte\|2026-12-14T10:00:00Z">NT</, "enquanto baixa, a sigla");
    sandbox.xmLogoSeloHtml("emp-selo", "norte", "2026-12-14T10:00:00Z", "NT");
    assert.strictEqual(pedidos.length, 1, "uma descida só");
    assert.deepStrictEqual(pedidos[0], ["https://api.teste/empresas/norte/logo?v=2026-12-14T10%3A00%3A00Z", "Bearer token-teste"]);

    // O selo que esperava ganha a imagem quando a descida termina.
    const atrs = { "data-xm-logo": "norte|2026-12-14T10:00:00Z" };
    const selo = { innerHTML: "NT", getAttribute: (k) => atrs[k], removeAttribute: (k) => { delete atrs[k]; } };
    marcados.push(selo);
    await new Promise(r => setTimeout(r, 0));
    assert.strictEqual(selo.innerHTML, '<img src="blob:logo-teste" alt="">');
    assert.match(sandbox.xmLogoSeloHtml("emp-selo", "norte", "2026-12-14T10:00:00Z", "NT"), /<img src="blob:logo-teste"/);

    assert.match(sandbox.xmLogoSeloHtml("emp-selo", "gc", null, "GC"), /<img src="img\/branca%20completa\.png"/, "a principal sem logo enviada: a fixa");
    assert.match(sandbox.xmLogoSeloHtml("emp-selo", "sul", null, "Sul Teste"), />SUL</, "sem logo: a sigla");
    assert.strictEqual(pedidos.length, 1);
});

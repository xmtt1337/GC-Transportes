// Tela inicial: os atalhos de cada cargo (js/admin.js) e o resumo da quinzena (js/inicio.js).
//
// O que se protege:
//   - cada cargo tem os seus atalhos, todos com o data-rota da tela (rodinha abre em outra
//     aba, router.js) e sem descrição; parte que a empresa não usa não vira atalho;
//   - o resumo é só do topo, do Fechamento e do Finance; os outros cargos nem pedem;
//   - nada fica "carregando": o último resumo guardado (por empresa) aparece na hora, e o do
//     servidor só troca a tela se for mais novo; sem resumo, não aparece nada;
//   - quinzena pela metade diz "até" e "no mesmo ponto"; completa, não; sem quinzena anterior
//     no sistema, as colunas dela somem; Loggi/Jadlog sem prazo saem com "—";
//   - nome que veio do banco não vira HTML; sem cor de enfeite (regra de 22/12).
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");

const RESUMO = {
    quinzena: { ano: 2026, mes: 12, quinzena: 2, inicio: "2026-12-16", fim: "2026-12-31" },
    anterior: { ano: 2026, mes: 12, quinzena: 1 }, tem_anterior: true, ate: "2026-12-29", completo: false,
    transportadoras: [
        { nome: "Shopee", entregues: 8412, anterior: 8081, prazo: 98.41 },
        { nome: "Loggi", entregues: 2130, anterior: 2180, prazo: null },
        { nome: "Anjun", entregues: 1204, anterior: 0, prazo: 97 },
    ],
    total: { entregues: 11746, anterior: 10261, prazo: 98.1 },
    dias: [{ dia: "2026-12-16", baixas: 812 }, { dia: "2026-12-17", baixas: 0 }, { dia: "2026-12-18", baixas: 1240 }],
    pico: { dia: "2026-12-18", baixas: 1240 },
    gerado_em: "2026-12-30T02:59:04.000Z",
};

function elemento() {
    return { innerHTML: "", children: [], querySelectorAll: () => [] };
}

/** Carrega inicio.js (e admin.js, se pedir) num contexto com DOM e fetch de mentira. */
function carregar({ comAdmin = false, guardado = {}, resposta = RESUMO, bloqueia = null } = {}) {
    const els = { "home-actions": elemento(), "home-painel": elemento(), "home-nf-status": elemento() };
    const pedidos = [];
    const armazem = { ...guardado };
    const ctx = vm.createContext({
        API: "https://api.teste",
        token: "x.e30.y",
        console,
        Intl, Date, JSON, Math, Number, String, Object, Array, isNaN,
        document: { getElementById: (id) => els[id] || null, querySelectorAll: () => [] },
        localStorage: {
            getItem: (k) => (k in armazem ? armazem[k] : null),
            setItem: (k, v) => { armazem[k] = String(v); },
        },
        fetch: (url) => { pedidos.push(url); return Promise.resolve({ ok: true, json: async () => resposta }); },
        gcEmpresaDoToken: () => "e7",
    });
    ctx.globalThis = ctx;
    if (bloqueia) ctx.xmModuloBloqueia = bloqueia;
    vm.runInContext(ler("js", "inicio.js") + "\n;globalThis.__ini = { iniPainelHtml, iniCarregar };", ctx, { filename: "inicio.js" });
    if (comAdmin) {
        // Só o que a tela inicial usa; o resto do admin.js fica de fora.
        ctx.carregarHomeNFStatus = () => {};
        ctx._carregarHomeUser = () => {};
        ctx._carregarHomeVideira = () => {};
        const fonte = ler("js", "admin.js");
        const ini = fonte.indexOf("// ───── TELA INICIAL: ATALHOS ─────");
        const fim = fonte.indexOf("function _carregarHomeUser()");
        assert.ok(ini > 0 && fim > ini, "os atalhos sumiram do admin.js");
        vm.runInContext(fonte.slice(ini, fim) + "\n;globalThis.__home = { renderHomeActions, homeAtalhosDoCargo };", ctx, { filename: "admin.js" });
    }
    return { ctx, els, pedidos, armazem, ini: ctx.__ini, home: ctx.__home };
}

const esperar = () => new Promise((r) => setImmediate(r));

test("painel: título com 'até', comparação no mesmo ponto, linhas, total, pico e hora de Brasília", () => {
    const { ini } = carregar();
    const h = ini.iniPainelHtml(RESUMO);
    assert.match(h, /<b>Q2 Dez\/2026, até 29\/12<\/b>/);
    assert.match(h, /comparado com a Q1 Dez\/2026 no mesmo ponto/);
    assert.match(h, /<th>Q1 Dez\/2026<\/th><th>Variação<\/th>/);
    assert.match(h, /<td>Shopee<\/td>\s*<td>8\.412<\/td>\s*<td class="ini-m">8\.081<\/td><td class="ini-m">\+4,1%<\/td>\s*<td>98,41%<\/td>/);
    assert.match(h, /<td>Loggi<\/td>[\s\S]*?-2,3%<\/td>\s*<td>—<\/td>/, "sem prazo: traço");
    assert.match(h, /<td>Anjun<\/td>[\s\S]*?<td class="ini-m">—<\/td>\s*<td>97,00%<\/td>/, "sem anterior: variação com traço");
    assert.match(h, /<tr class="ini-total">\s*<td>Total<\/td>\s*<td>11\.746<\/td>/);
    assert.match(h, /Pico em 18\/12: <b>1\.240<\/b>/);
    assert.match(h, /class="ini-b ini-pico-b"/);
    assert.match(h, /style="height:0px" title="17\/12: 0"/, "dia sem baixa fica no lugar, com altura zero");
    assert.match(h, /Atualizado em 29\/12 às 23:59/);
});

test("quinzena completa: sem 'até' nem 'no mesmo ponto'; sem anterior no sistema, colunas dela somem", () => {
    const { ini } = carregar();
    const completa = ini.iniPainelHtml({ ...RESUMO, completo: true, ate: "2026-12-31" });
    assert.match(completa, /<b>Q2 Dez\/2026<\/b>/);
    assert.match(completa, /comparado com a Q1 Dez\/2026<\/span>/);

    const sem = ini.iniPainelHtml({ ...RESUMO, tem_anterior: false });
    assert.ok(!/Variação|comparado/.test(sem));
    assert.match(sem, /<th>Transportadora<\/th><th>Entregues<\/th><th>No prazo<\/th>/);
});

test("sem resumo (vazio, erro, sem transportadora): nada na tela", () => {
    const { ini } = carregar();
    assert.strictEqual(ini.iniPainelHtml(null), "");
    assert.strictEqual(ini.iniPainelHtml({ vazio: true, gerado_em: null }), "");
    assert.strictEqual(ini.iniPainelHtml({ error: "x" }), "");
    assert.strictEqual(ini.iniPainelHtml({ ...RESUMO, transportadoras: [] }), "");
});

test("nome do banco não vira HTML", () => {
    const { ini } = carregar();
    const h = ini.iniPainelHtml({ ...RESUMO, transportadoras: [{ nome: "<img src=x onerror=alert(1)>", entregues: 1, anterior: 1, prazo: 50 }] });
    assert.ok(!h.includes("<img"));
    assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test("só topo, Fechamento e Finance pedem o resumo", async () => {
    for (const role of ["admin", "user", "sac", "entregador", "motorista", "ADM Videira"]) {
        const { ini, pedidos, els } = carregar();
        ini.iniCarregar(role);
        await esperar();
        assert.strictEqual(pedidos.length, 0, role);
        assert.strictEqual(els["home-painel"].innerHTML, "", role);
    }
    for (const role of ["dev", "diretor", "fechamento", "finance"]) {
        const { ini, pedidos, els } = carregar();
        ini.iniCarregar(role);
        await esperar(); await esperar();
        assert.deepStrictEqual(pedidos, ["https://api.teste/inicio/resumo"], role);
        assert.match(els["home-painel"].innerHTML, /Q2 Dez\/2026/, role);
    }
});

test("o guardado aparece na hora; o do servidor só troca se for mais novo, e fica guardado por empresa", async () => {
    const velho = { ...RESUMO, ate: "2026-12-28", gerado_em: "2026-12-29T02:59:04.000Z" };
    const { ini, els, armazem } = carregar({ guardado: { "xm.inicio.e7": JSON.stringify(velho) } });
    ini.iniCarregar("diretor");
    assert.match(els["home-painel"].innerHTML, /até 28\/12/, "antes de o servidor responder");
    await esperar(); await esperar();
    assert.match(els["home-painel"].innerHTML, /até 29\/12/);
    assert.strictEqual(JSON.parse(armazem["xm.inicio.e7"]).ate, "2026-12-29");

    // Mesmo resumo: a tela não é refeita.
    const mesmo = carregar({ guardado: { "xm.inicio.e7": JSON.stringify(RESUMO) } });
    mesmo.ini.iniCarregar("finance");
    mesmo.els["home-painel"].innerHTML = "marcado";
    await esperar(); await esperar();
    assert.strictEqual(mesmo.els["home-painel"].innerHTML, "marcado");
});

test("atalhos: cada cargo os seus, com data-rota e sem descrição", () => {
    const { home } = carregar({ comAdmin: true });
    // Objetos do vm têm outro protótipo: compara pelo JSON.
    const titulos = (role) => JSON.parse(JSON.stringify(home.homeAtalhosDoCargo(role).map(a => a.titulo)));
    assert.deepStrictEqual(titulos("diretor"), ["Conferência NF", "Antecipações", "Pagamentos", "Extravios", "Viagens"]);
    assert.deepStrictEqual(titulos("dev"), titulos("diretor"), "dev e diretor veem o mesmo");
    assert.deepStrictEqual(titulos("finance"), ["Conferência NF", "Antecipações", "Pagamentos", "Extravios"]);
    assert.deepStrictEqual(titulos("admin"), ["Bipagem", "Desempenho", "Usuários", "Histórico de pedidos", "Extravios"]);
    assert.deepStrictEqual(titulos("entregador"), ["Meus Fechamentos"]);
    assert.deepStrictEqual(titulos("sac"), []);

    // Toda rota de atalho é uma rota do menu (o router sabe abrir e o modulos.js sabe esconder).
    const html = ler("index.html");
    for (const role of ["entregador", "admin", "user", "dev", "fechamento", "finance", "ADM Videira"]) {
        for (const a of home.homeAtalhosDoCargo(role)) {
            assert.ok(html.includes(`data-rota="${a.rota}"`), `${a.rota} não está no menu`);
        }
    }
});

test("renderHomeActions: links com data-rota e onclick, e o resumo pedido pro diretor", async () => {
    const { home, els, pedidos } = carregar({ comAdmin: true });
    home.renderHomeActions("diretor");
    const h = els["home-actions"].innerHTML;
    assert.match(h, /<a href="#" class="ini-atalho" data-rota="Financeiro\/ConferenciaNF" onclick="abrirConfNFs\(event\)">/);
    assert.strictEqual((h.match(/class="ini-atalho"/g) || []).length, 5);
    assert.ok(!/Abrir →|Conferir notas fiscais/.test(h), "sem descrição nem 'Abrir →'");
    await esperar(); await esperar();
    assert.deepStrictEqual(pedidos, ["https://api.teste/inicio/resumo"]);
});

test("parte que a empresa não usa não vira atalho", () => {
    const { home } = carregar({ comAdmin: true, bloqueia: (rota) => rota === "Financeiro/Antecipacoes" || rota === "Extravios/Dashboard" });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(home.homeAtalhosDoCargo("diretor").map(a => a.titulo))), ["Conferência NF", "Pagamentos", "Viagens"]);
});

test("modulos.js esconde também os atalhos da tela inicial", () => {
    const fonte = ler("js", "modulos.js");
    assert.match(fonte, /getElementById\("home-actions"\)[\s\S]{0,120}querySelectorAll\("a\[data-rota\]"\)/);
});

test("index.html: o painel, o script e a home sem o 'Painel de Controle' nem o painel antigo", () => {
    const html = ler("index.html");
    assert.match(html, /<div id="home-painel"><\/div>/);
    assert.match(html, /<script src="js\/inicio\.js\?v=\d{8}[a-z]"><\/script>/);
    assert.ok(html.indexOf('src="js/admin.js') < html.indexOf('src="js/inicio.js'));
    assert.ok(!html.includes("home-eyebrow"), "o 'Painel de Controle' saiu");
    assert.ok(!html.includes("home-admin-dash"), "o painel antigo saiu");
    assert.ok(!ler("js", "admin.js").includes("_carregarHomeAdmin"), "a função do painel antigo saiu");
});

test("sem cor de enfeite no painel nem no rótulo do cargo", () => {
    const fonte = ler("js", "inicio.js");
    assert.ok(!/#34d399|#4ade80|#22c55e|#fbbf24|#f59e0b|#f87171|#ef4444|#fb923c/i.test(fonte));
    const core = ler("js", "core.js");
    assert.ok(!core.includes("role-dot"), "o cargo é texto simples");
    assert.match(core, /badge\.textContent = badgeLabels\[role\] \|\| role/);
});

// Tela inicial: os atalhos de cada cargo (js/admin.js) e o resumo do mês (js/inicio.js).
//
// O que se protege:
//   - cada cargo tem os seus atalhos, todos com o data-rota da tela (rodinha abre em outra
//     aba, router.js) e sem descrição; parte que a empresa não usa não vira atalho;
//   - o resumo é só do topo, do Fechamento e do Finance; os outros cargos nem pedem;
//   - nada fica "carregando": o último resumo guardado (por empresa) aparece na hora, e o do
//     servidor só troca a tela se for mais novo; sem resumo, não aparece nada;
//   - o mês: título, comparação com o mês anterior (some sem ele) e a hora na mesma linha, sem
//     coluna de prazo; a rosca com a parte de cada transportadora na cor dela, sem legenda: o
//     furo mostra o total, e o mouse tira a fatia pra fora e põe os números dela no furo; as
//     baixas de cada dia têm o dia da semana embaixo e aparecem ao passar o mouse (data-dica,
//     sem o title que demora);
//   - tamanho fixo de 150%: o zoom do navegador é compensado; falta de largura amplia menos mas
//     nunca deixa menor que o normal; com o resumo, a tela cabe na altura (até o tamanho de 100%);
//   - nome que veio do banco não vira HTML; cor só a de cada transportadora.
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");

const RESUMO = {
    versao: 2,
    mes: { ano: 2026, mes: 11, inicio: "2026-11-01", fim: "2026-11-30" },
    anterior: { ano: 2026, mes: 10 }, tem_anterior: true,
    transportadoras: [
        { nome: "Shopee", entregues: 7500, anterior: 7200 },
        { nome: "Loggi", entregues: 2000, anterior: 2100 },
        { nome: "Anjun", entregues: 500, anterior: 0 },
        { nome: "Imile", entregues: 0, anterior: 40 },
    ],
    total: { entregues: 10000, anterior: 9340 },
    dias: [{ dia: "2026-11-01", baixas: 0 }, { dia: "2026-11-02", baixas: 812 }, { dia: "2026-11-03", baixas: 1240 }],
    pico: { dia: "2026-11-03", baixas: 1240 },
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
    vm.runInContext(ler("js", "inicio.js") + "\n;globalThis.__ini = { iniPainelHtml, iniCarregar, iniCorDa, iniZoomDoNavegador, iniEscala, iniPizzaFoco, iniAjustarTamanho };", ctx, { filename: "inicio.js" });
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

test("painel: mês, comparação com o mês anterior, linhas, total e hora de Brasília; sem prazo", () => {
    const { ini } = carregar();
    const h = ini.iniPainelHtml(RESUMO);
    assert.match(h, /<b>Novembro\/2026<\/b><span>comparado com Outubro\/2026<\/span>/);
    assert.match(h, /<th>Transportadora<\/th><th>Entregues<\/th><th>Out\/2026<\/th><th>Variação<\/th><\/tr>/);
    assert.match(h, /<td>Shopee<\/td>\s*<td>7\.500<\/td>\s*<td class="ini-m">7\.200<\/td><td class="ini-m">\+4,2%<\/td>/);
    assert.match(h, /<td>Anjun<\/td>\s*<td>500<\/td>\s*<td class="ini-m">0<\/td><td class="ini-m">—<\/td>/, "sem anterior: traço");
    assert.match(h, /<tr class="ini-total">\s*<td>Total<\/td>\s*<td>10\.000<\/td>/);
    assert.ok(!/prazo/i.test(h), "a coluna de prazo saiu");
    assert.match(h, /<span class="ini-quando">Atualizado em 29\/12 às 23:59<\/span><\/div>/, "a hora na linha do mês");
    assert.ok(!/ini-rod/.test(h), "sem rodapé: uma linha a menos");
});

test("rosca: a parte de cada transportadora, na cor dela, sem quem não entregou e sem legenda", () => {
    const { ini } = carregar();
    const h = ini.iniPainelHtml(RESUMO);
    assert.strictEqual((h.match(/<g class="ini-fatia"/g) || []).length, 3);
    const cores = [...h.matchAll(/class="ini-fatia-cor" d="[^"]+" fill="(#[0-9A-F]{6})"/g)].map(m => m[1]);
    assert.deepStrictEqual(cores, ["#F97316", "#12A5E8", "#22C55E"]);
    // Shopee: 75% a partir de cima (com o vão), arco grande; sai pra fora no meio dela (135°).
    assert.match(h, /<g class="ini-fatia" style="--dx:2\.83px;--dy:2\.83px" data-nome="Shopee" data-pct="75,00%" data-qtd="7\.500" data-cor="#F97316" onmouseenter="iniPizzaFoco\(this, true\)" onmouseleave="iniPizzaFoco\(this, false\)">/);
    assert.match(h, /class="ini-fatia-cor" d="M0\.77 -43\.99A44 44 0 1 1 /);
    assert.match(h, /data-nome="Anjun" data-pct="5,00%" data-qtd="500"/);
    assert.match(h, /class="ini-fatia-area" d="[^"]+" fill="transparent"/, "a área do mouse fica parada");
    assert.ok(!/data-nome="Imile"/.test(h), "quem não entregou no mês não entra na rosca");
    assert.match(h, /<svg class="ini-rosca" viewBox="-50 -50 100 100" role="img" aria-label="Shopee 75,00%, Loggi 20,00%, Anjun 5,00%">/);
    // No furo: o total; os números da fatia entram no mouse.
    assert.match(h, /<div class="ini-pc-repouso"><span>Total<\/span><b>10\.000<\/b><span>entregues<\/span><\/div>\s*<div class="ini-pc-foco" hidden><\/div>/);
    assert.ok(!/<li>|ini-legenda|conic-gradient|<title>/.test(h), "sem legenda nem dica do navegador");
    assert.strictEqual(ini.iniCorDa("Total Express"), "#EAB308");
    assert.strictEqual(ini.iniCorDa("iMile"), "#9333EA");
    assert.strictEqual(ini.iniCorDa("J&T"), "#EF4444");
    assert.strictEqual(ini.iniCorDa("Transportadora Nova"), "#6E7681");
});

test("rosca com uma transportadora só: o anel inteiro, sem sair do lugar", () => {
    const { ini } = carregar();
    const h = ini.iniPainelHtml({ ...RESUMO, transportadoras: [{ nome: "Loggi", entregues: 300, anterior: 0 }], total: { entregues: 300, anterior: 0 } });
    assert.match(h, /style="--dx:0\.00px;--dy:0\.00px" data-nome="Loggi" data-pct="100,00%"/);
    assert.match(h, /class="ini-fatia-cor" d="M0 -44A44 44 0 1 1 0 44A44 44 0 1 1 0 -44ZM0 -32A32 32 0 1 0 0 32A32 32 0 1 0 0 -32Z"/);
});

test("mouse na fatia: ela sai, as outras apagam e o furo mostra a transportadora; ao sair, volta o total", () => {
    const { ini } = carregar();
    const classes = () => { const c = new Set(); return { c, toggle: (n, on) => (on ? c.add(n) : c.delete(n)) }; };
    const rosca = { classList: classes() };
    const repouso = { hidden: false, innerHTML: "total" };
    const foco = { hidden: true, innerHTML: "" };
    const pega = { ".ini-rosca": rosca, ".ini-pc-repouso": repouso, ".ini-pc-foco": foco };
    const caixa = { querySelectorAll: () => fatias, querySelector: (s) => pega[s] || null };
    const fatia = (dataset) => ({ classList: classes(), dataset, closest: (s) => (s === ".ini-pizza-caixa" ? caixa : null) });
    const fatias = [
        fatia({ nome: "Shopee", pct: "75,00%", qtd: "7.500", cor: "#F97316" }),
        fatia({ nome: "<b>Nova</b>", pct: "25,00%", qtd: "2.500", cor: "#64748B" }),
    ];
    ini.iniPizzaFoco(fatias[1], true);
    assert.ok(fatias[1].classList.c.has("ini-foco") && !fatias[0].classList.c.has("ini-foco"));
    assert.ok(rosca.classList.c.has("ini-com-foco"));
    assert.strictEqual(foco.hidden, false);
    assert.strictEqual(repouso.hidden, true);
    assert.strictEqual(foco.innerHTML, '<span><i style="background:#64748B"></i>&lt;b&gt;Nova&lt;/b&gt;</span><b>25,00%</b><span>2.500 entregues</span>', "nome escapado");
    ini.iniPizzaFoco(fatias[1], false);
    assert.ok(!fatias[1].classList.c.has("ini-foco") && !rosca.classList.c.has("ini-com-foco"));
    assert.strictEqual(foco.hidden, true);
    assert.strictEqual(repouso.hidden, false);
    assert.strictEqual(repouso.innerHTML, "total", "o total não é refeito");
    ini.iniPizzaFoco(null, true); // sem fatia: nada quebra
    const css = ler("style.css");
    assert.match(css, /\.ini-fatia-cor \{ pointer-events: none;/, "só a área parada pega o mouse");
    assert.match(css, /\.ini-fatia\.ini-foco \.ini-fatia-cor \{[^}]*transform: translate\(var\(--dx\), var\(--dy\)\)/);
    assert.match(css, /\.ini-pc-repouso\[hidden\], \.ini-pc-foco\[hidden\] \{ display: none; \}/);
    assert.match(css, /\.ini-pizza-caixa \{[^}]*width: 144px; height: 144px;/, "quase da altura da tabela");
});

test("baixas por dia: o dia da semana embaixo, o dia e a quantidade ao passar o mouse, o pico e os dias vazios", () => {
    const { ini } = carregar();
    const h = ini.iniPainelHtml(RESUMO);
    assert.match(h, /<div class="ini-col" data-dica="Dom, 01\/11: 0"><i style="height:0px"><\/i><span>Dom<\/span><\/div>/);
    assert.match(h, /<div class="ini-col" data-dica="Seg, 02\/11: 812"><i style="height:31px"><\/i><span>Seg<\/span><\/div>/);
    assert.match(h, /<div class="ini-col ini-pico-b" data-dica="Ter, 03\/11: 1\.240"><i style="height:48px"><\/i><span>Ter<\/span><\/div>/);
    assert.ok(!/title=/.test(h), "sem title: a dica do navegador demora");
    assert.match(h, /Pico em Ter, 03\/11: <b>1\.240<\/b>/);
    // A semana inteira e a virada do ano (a data é só o dia: o fuso não muda o dia da semana).
    const semana = ini.iniPainelHtml({ ...RESUMO, pico: null, dias: ["2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-12-31", "2027-01-01"].map(dia => ({ dia, baixas: 1 })) });
    assert.deepStrictEqual([...semana.matchAll(/<span>([^<]+)<\/span><\/div>/g)].map(m => m[1]).filter(s => s.length === 3), ["Qua", "Qui", "Sex", "Sáb", "Qui", "Sex"]);
    const css = ler("style.css");
    assert.match(css, /\.ini-col::after \{[^}]*content: attr\(data-dica\)/);
    assert.match(css, /\.ini-col:hover::after \{ display: block; \}/);
    assert.match(css, /@media \(max-width: 760px\) \{[^}]*\}[^@]*\.ini-col span \{ display: none; \}/, "no celular não cabe: só o primeiro e o último dia");
});

test("sem mês anterior no sistema: colunas e comparação somem", () => {
    const { ini } = carregar();
    const sem = ini.iniPainelHtml({ ...RESUMO, tem_anterior: false });
    assert.ok(!/Variação|comparado/.test(sem));
    assert.match(sem, /<th>Transportadora<\/th><th>Entregues<\/th><\/tr>/);
});

test("sem resumo (vazio, erro, sem transportadora, formato antigo): nada na tela", () => {
    const { ini } = carregar();
    assert.strictEqual(ini.iniPainelHtml(null), "");
    assert.strictEqual(ini.iniPainelHtml({ vazio: true, gerado_em: null }), "");
    assert.strictEqual(ini.iniPainelHtml({ error: "x" }), "");
    assert.strictEqual(ini.iniPainelHtml({ ...RESUMO, transportadoras: [] }), "");
    const { mes, ...antigo } = RESUMO;
    assert.strictEqual(ini.iniPainelHtml({ ...antigo, quinzena: { ano: 2026, mes: 12, quinzena: 2 } }), "", "resumo por quinzena guardado no navegador");
});

test("tamanho fixo: compensa o zoom do navegador; sem espaço amplia menos, nunca menor que o normal", () => {
    const { ini } = carregar();
    assert.strictEqual(ini.iniZoomDoNavegador(1936, 1920), 1, "100% (a janela maximizada passa uns pixels)");
    assert.strictEqual(ini.iniZoomDoNavegador(1936, 2866), 0.67);
    assert.strictEqual(ini.iniZoomDoNavegador(1936, 1291), 1.5);
    assert.strictEqual(ini.iniZoomDoNavegador(0, 1920), 1);
    // Tela larga: como em 150%, seja qual for o zoom.
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 1920, disponivel: 1700 }), 1.5);
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 2866, disponivel: 2600 }), 2.239);
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 1291, disponivel: 1100 }), 1);
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 968, disponivel: 800 }), 0.75, "200%: encolhe pra ficar do tamanho de 150%");
    // Sem espaço: amplia só o que cabe; nunca menor que o normal.
    assert.strictEqual(ini.iniEscala({ janela: 1366, pagina: 1366, disponivel: 1118 }), 1.3);
    assert.strictEqual(ini.iniEscala({ janela: 520, pagina: 520, disponivel: 520 }), 1);
});

test("tamanho fixo na altura: com o resumo, a tela inteira cabe, até o tamanho de 100%", () => {
    const { ini } = carregar();
    // Navegador em 100%, tela de 1080: cabe em 150%; tela mais alta que o espaço: amplia menos.
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 1920, disponivel: 1700, altura: 790, natural: 480 }), 1.5);
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 1920, disponivel: 1700, altura: 790, natural: 600 }), 1.317);
    // Navegador em 150% (o caso da reclamação): encolhe um pouco pra caber.
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 1291, disponivel: 1100, altura: 490, natural: 520 }), 0.942);
    // Não fica menor que em 100%: daí pra baixo, rola.
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 1920, disponivel: 1700, altura: 300, natural: 600 }), 1);
    assert.strictEqual(ini.iniEscala({ janela: 1936, pagina: 1291, disponivel: 1100, altura: 200, natural: 600 }), 0.667);
});

test("iniAjustarTamanho: mede a tela sem ampliar e só olha a altura com o resumo na tela", () => {
    const { ctx, ini } = carregar();
    const montar = (comPainel, alturaHome) => {
        const caixa = {
            style: { zoom: "1.5" }, classList: { add() {}, remove() {} },
            querySelector: (s) => (s === ".ini-painel" && comPainel ? {} : null),
            getBoundingClientRect: () => ({ height: caixa.style.zoom === "1" ? 520 : 780 }),
        };
        const home = { clientHeight: alturaHome, parentElement: { clientWidth: 1100 }, querySelector: () => caixa };
        ctx.document = { getElementById: (id) => (id === "tela-home" ? home : null) };
        ctx.window = { outerWidth: 1936, innerWidth: 1291, matchMedia: () => ({ matches: false }) };
        ini.iniAjustarTamanho();
        return caixa.style.zoom;
    };
    assert.strictEqual(montar(true, 492), "0.942", "navegador em 150%: cabe na altura");
    assert.strictEqual(montar(false, 492), "1", "sem o resumo (outros cargos), a altura não conta");
    assert.strictEqual(montar(true, 0), "1", "home escondida: a altura fica pra quando aparecer");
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
        assert.match(els["home-painel"].innerHTML, /Novembro\/2026/, role);
    }
});

test("o guardado aparece na hora; o do servidor só troca se for mais novo, e fica guardado por empresa", async () => {
    const velho = { ...RESUMO, mes: { ano: 2026, mes: 10, inicio: "2026-10-01", fim: "2026-10-31" }, gerado_em: "2026-12-29T02:59:04.000Z" };
    const { ini, els, armazem } = carregar({ guardado: { "xm.inicio.e7": JSON.stringify(velho) } });
    ini.iniCarregar("diretor");
    assert.match(els["home-painel"].innerHTML, /<b>Outubro\/2026<\/b>/, "antes de o servidor responder");
    await esperar(); await esperar();
    assert.match(els["home-painel"].innerHTML, /<b>Novembro\/2026<\/b>/);
    assert.strictEqual(JSON.parse(armazem["xm.inicio.e7"]).mes.mes, 11);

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

test("cor só a de cada transportadora; o cargo é texto simples", () => {
    const fonte = ler("js", "inicio.js");
    const semTabela = fonte.replace(/const _INI_CORES = \{[\s\S]*?\};/, "").replace(/const _INI_COR_OUTRA = "#[0-9A-F]+";/, "");
    assert.ok(!/#[0-9a-f]{6}\b/i.test(semTabela), "cor fora da tabela de cores das transportadoras");
    const core = ler("js", "core.js");
    assert.ok(!core.includes("role-dot"), "o cargo é texto simples");
    assert.match(core, /badge\.textContent = badgeLabels\[role\] \|\| role/);
});

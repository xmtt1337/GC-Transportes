// Torre de Controle › Shopee › Conferidos x Shopee (js/torre-conferidos-shopee.js): o que o
// entregador conferiu no app e o último disparo da Shopee (webhook) de cada pacote.
// Menu, rota, a lista "O que usa", as regras da tela e o desenho com um DOM de mentira.
// Dados de TESTE, inventados.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = f => fs.readFileSync(path.join(raiz, f), "utf8");
const grupoDoMenu = (menu, id) => { const ini = menu.indexOf(`id="${id}"`); return menu.slice(ini, menu.indexOf("</ul>", ini)); };

test("menu: Torre › Shopee › Conferidos x Shopee, com tela, script versionado, rota e título", () => {
    const html = ler("index.html");
    assert.ok(grupoDoMenu(html, "grupo-torre-shopee").includes(
        '<a href="#" data-rota="TorreControle/Shopee/Conferidos" onclick="abrirTorreConferidosShopee(event)">Conferidos x Shopee</a>'));
    for (const id of ["tela-torre-conferidos-shopee", "tcs-barra", "tcs-resultado"]) assert.ok(html.includes(`id="${id}"`), id);
    assert.match(html, /<script src="js\/torre-conferidos-shopee\.js\?v=\d{8}[a-z]"><\/script>/);
    const router = ler("js/router.js");
    assert.ok(router.includes('"TorreControle/Shopee/Conferidos": () => abrirTorreConferidosShopee()'));
    assert.ok(router.includes('"tela-torre-conferidos-shopee": "TorreControle/Shopee/Conferidos"'));
    assert.ok(ler("js/nav.js").includes('"tela-torre-conferidos-shopee": "Shopee — Conferidos x Shopee"'));
});

test("O que usa: empresa sem Shopee não vê a tela (rota e grupo do menu)", () => {
    const ctx = { console };
    vm.createContext(ctx);
    vm.runInContext(ler("js/modulos.js") + "\nthis.xmModuloDaRota = xmModuloDaRota; this.R = _XM_MODULOS_REGRAS;", ctx);
    assert.strictEqual(ctx.xmModuloDaRota("TorreControle/Shopee/Conferidos", { shopee: false }), "shopee");
    assert.strictEqual(ctx.xmModuloDaRota("TorreControle/Shopee/Conferidos", { shopee: true }), null);
    assert.ok(ctx.R.shopee.grupos.includes("grupo-torre-shopee"));
});

// ── carregar a tela num DOM de mentira ──
function carregar() {
    const els = {};
    const novo = (id) => {
        const el = {
            _id: id, innerHTML: "", style: {}, dataset: {}, classList: { contains: () => false, add() {} },
            ouvintes: {},
            addEventListener(tipo, fn) { this.ouvintes[tipo] = fn; },
            contains: () => false, querySelector: () => null,
            remove() { delete els[this._id]; },
            set id(v) { this._id = v; els[v] = this; }, get id() { return this._id; },
        };
        if (id) els[id] = el;
        return el;
    };
    ["tcs-barra", "tcs-resultado", "tcs-conteudo", "tela-torre-conferidos-shopee"].forEach(novo);
    const copiados = [];
    const ctx = {
        console, API: "http://x", token: "T", URLSearchParams, Intl, Date, Math, Promise, setTimeout, clearInterval, setInterval: () => 1,
        gcCopiar: (t) => { copiados.push(t); return Promise.resolve(); },
        mostrarTela: () => {},
        document: {
            head: { appendChild() {} }, body: { appendChild() {} },
            getElementById: (id) => els[id] || null,
            createElement: () => novo(null),
            addEventListener() {}, removeEventListener() {},
        },
    };
    vm.createContext(ctx);
    vm.runInContext(ler("js/torre-conferidos-shopee.js")
        + "\nthis._tcs=_tcs;this._tcsPintar=_tcsPintar;this._tcsFiltrar=_tcsFiltrar;this._tcsSituacao=_tcsSituacao;"
        + "this._tcsPct=_tcsPct;this._tcsHora=_tcsHora;this._tcsAvisoWebhook=_tcsAvisoWebhook;this._tcsComBaixa=_tcsComBaixa;"
        + "this._tcsAbrirJanela=_tcsAbrirJanela;this._tcsListaDaAba=_tcsListaDaAba;this._tcsCopiar=_tcsCopiar;", ctx);
    return { ctx, els, copiados };
}

const PACOTES = [
    { codigo: "BRTESTE0000001", entregador: "Entregador Um", base: "Caçador", cluster: "CTB", grupo: "sem_movimento", status: null, conferido_em: "2026-12-15T10:00:00.000Z" },
    { codigo: "BRTESTE0000002", entregador: "Entregador Um", base: "Caçador", cluster: "CTB", grupo: "em_rota", status: "Delivering", saiu_em: "2026-12-15T11:30:00.000Z", ultimo_em: "2026-12-15T11:30:00.000Z" },
    { codigo: "BRTESTE0000003", entregador: "Entregador Dois", base: "Caçador", cluster: "TBG", grupo: "insucesso", status: "OnHold", motivo: "Cliente Ausente", ultimo_em: "2026-12-15T15:00:00.000Z" },
    { codigo: "BRTESTE0000004", entregador: "Entregador Dois", base: "Caçador", cluster: "TBG", grupo: "entregue", status: "Delivered", ultimo_em: "2026-12-16T02:30:00.000Z" },
];
const DADOS = {
    dia: "2026-12-15", hoje: "2026-12-15", polo: "cacador", ve_tudo: false,
    dias: [{ dia: "2026-12-15", entregadores: 2 }],
    contagem: { total: 4, sem_movimento: 1, em_rota: 1, insucesso: 1, devolucao: 0, outro: 0, entregue: 1 },
    entregadores: [
        { nome: "Entregador Um", base: "Caçador", total: 2, sem_movimento: 1, em_rota: 1, insucesso: 0, devolucao: 0, outro: 0, entregue: 0, ultimo_em: "2026-12-15T11:30:00.000Z" },
        { nome: "Entregador Dois", base: "Caçador", total: 2, sem_movimento: 0, em_rota: 0, insucesso: 1, devolucao: 0, outro: 0, entregue: 1, ultimo_em: "2026-12-16T02:30:00.000Z" },
    ],
    pacotes: PACOTES,
    webhook: { disparos: 30, ultimo_em: new Date().toISOString() },
    lido_em: "2026-12-15T16:00:00.000Z",
};

test("situação de cada pacote, no horário de Brasília (outro dia leva a data)", () => {
    const { ctx } = carregar();
    assert.strictEqual(ctx._tcsSituacao(PACOTES[0], "2026-12-15"), "Sem movimentação na Shopee");
    assert.strictEqual(ctx._tcsSituacao(PACOTES[1], "2026-12-15"), "Em rota desde 08:30");
    assert.strictEqual(ctx._tcsSituacao(PACOTES[2], "2026-12-15"), "Insucesso · Cliente Ausente");
    // 02:30 UTC do dia 16 = 23:30 do dia 15 em Brasília
    assert.strictEqual(ctx._tcsSituacao(PACOTES[3], "2026-12-15"), "Entregue às 23:30");
    assert.strictEqual(ctx._tcsHora("2026-12-16T12:00:00.000Z", "2026-12-15"), "16/12 09:00");
    assert.strictEqual(ctx._tcsSituacao({ grupo: "devolucao", status: "Return_LMHub_Returning" }), "Devolução · Return_LMHub_Returning");
    assert.strictEqual(ctx._tcsSituacao({ grupo: "outro", status: "Lost" }), "Lost");
});

test("porcentagem com 2 casas, para baixo; com baixa = tudo menos sem movimento e em rota", () => {
    const { ctx } = carregar();
    assert.strictEqual(ctx._tcsPct(9999, 10000), "99,99%");
    assert.strictEqual(ctx._tcsPct(29999, 30000), "99,99%");
    assert.strictEqual(ctx._tcsPct(1, 0), "—");
    assert.strictEqual(ctx._tcsComBaixa(DADOS.contagem), 2);
    assert.strictEqual(ctx._tcsComBaixa({ todos: 3, sem_movimento: 1, em_rota: 0 }), 2);
});

test("filtro: grupo, entregador e busca (código, cluster, motivo)", () => {
    const { ctx } = carregar();
    assert.strictEqual(ctx._tcsFiltrar(PACOTES, { grupo: "sem_movimento" }).length, 1);
    assert.strictEqual(ctx._tcsFiltrar(PACOTES, { entregador: "Entregador Dois" }).length, 2);
    assert.strictEqual(ctx._tcsFiltrar(PACOTES, { busca: "tbg" }).length, 2);
    assert.strictEqual(ctx._tcsFiltrar(PACOTES, { busca: "ausente" })[0].codigo, "BRTESTE0000003");
    assert.strictEqual(ctx._tcsFiltrar(PACOTES, { grupo: "todos", busca: "0000004" }).length, 1);
});

test("aviso do webhook: dia sem disparo nenhum, ou hoje parado há mais de 2 horas", () => {
    const { ctx } = carregar();
    assert.strictEqual(ctx._tcsAvisoWebhook(DADOS), null);
    assert.match(ctx._tcsAvisoWebhook({ ...DADOS, webhook: { disparos: 0, ultimo_em: null } }), /não mandou nenhum disparo de entrega para este dia/);
    const agora = Date.parse("2026-12-15T20:00:00Z");
    assert.match(ctx._tcsAvisoWebhook({ ...DADOS, webhook: { disparos: 5, ultimo_em: "2026-12-15T17:00:00Z" } }, agora), /mais de 2 horas/);
    // dia que já passou: parado não importa
    assert.strictEqual(ctx._tcsAvisoWebhook({ ...DADOS, hoje: "2026-12-16", webhook: { disparos: 5, ultimo_em: "2026-12-15T17:00:00Z" } }, agora), null);
    // sem pacote conferido, nada a avisar
    assert.strictEqual(ctx._tcsAvisoWebhook({ ...DADOS, contagem: { total: 0 }, webhook: { disparos: 0 } }), null);
});

test("desenho: números, abas com contagem, entregador com mais pendência e aviso do webhook", () => {
    const { ctx, els } = carregar();
    ctx._tcs.dados = DADOS;
    ctx._tcsPintar();
    const html = els["tcs-resultado"].innerHTML;
    assert.match(html, /Com baixa na Shopee/);
    assert.match(html, /2 de 4/);
    assert.match(html, /50,00%/);
    assert.match(html, /Sem movimentação/);
    assert.match(html, /data-aba="sem_movimento">Sem movimentação<em>1<\/em>/);
    assert.match(html, /data-aba="em_rota">Em rota<em>1<\/em>/);
    assert.ok(!html.includes('data-aba="devolucao"'), "devolução só aparece quando tem");
    assert.ok(!html.includes("tcs-aviso"), "webhook chegando: sem aviso");
    const tabela = els["tcs-conteudo"].innerHTML;
    assert.ok(tabela.indexOf("Entregador Um") < tabela.indexOf("Entregador Dois"));
    assert.ok(!tabela.includes("<th>Polo</th>"), "polo escolhido: sem a coluna do polo");
    assert.match(els["tcs-barra"].innerHTML, /15\/12\/2026 \(hoje\) · 2 entregadores/);

    ctx._tcs.dados = { ...DADOS, webhook: { disparos: 0, ultimo_em: null } };
    ctx._tcsPintar();
    assert.match(els["tcs-resultado"].innerHTML, /class="tcs-aviso"/);
});

test("aba de grupo lista os pacotes e Copiar leva os códigos da aba", async () => {
    const { ctx, els, copiados } = carregar();
    ctx._tcs.dados = DADOS;
    ctx._tcs.aba = "sem_movimento";
    ctx._tcsPintar();
    assert.match(els["tcs-conteudo"].innerHTML, /BRTESTE0000001/);
    assert.ok(!els["tcs-conteudo"].innerHTML.includes("BRTESTE0000002"));
    ctx._tcsCopiar(ctx._tcsListaDaAba(), { querySelector: () => null });
    await new Promise(r => setTimeout(r, 0));
    assert.deepStrictEqual(copiados, ["BRTESTE0000001"]);
});

test("Visualizar do entregador mostra só os pacotes dele, com as abas do que ele tem", () => {
    const { ctx, els } = carregar();
    ctx._tcs.dados = DADOS;
    ctx._tcsAbrirJanela("entregador", "Entregador Dois");
    const janela = els["tcs-fundo"].innerHTML;
    assert.match(janela, /<h3>Entregador Dois<\/h3>/);
    assert.match(janela, /BRTESTE0000003/);
    assert.match(janela, /BRTESTE0000004/);
    assert.ok(!janela.includes("BRTESTE0000001"));
    assert.match(janela, /data-chip="insucesso">Insucesso<em>1<\/em>/);
    assert.ok(!janela.includes('data-chip="sem_movimento"'), "aba sem pacote não aparece");
});

test("sem dado real no arquivo (o site é público)", () => {
    const js = ler("js/torre-conferidos-shopee.js");
    assert.ok(!/BR\d{10,}/.test(js), "nenhum código de pacote");
    assert.ok(!/\d{3}\.\d{3}\.\d{3}-\d{2}/.test(js), "nenhum CPF");
});

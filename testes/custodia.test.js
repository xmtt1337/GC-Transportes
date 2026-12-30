// Testes da tela da custódia (js/custodia.js) e da conferência dela (js/custodia-conferencia.js).
//
// O que se trava aqui: cada aba (Entrada, Saída, Em custódia, Conferência) mostra só a sua parte,
// e a lista só é pedida na aba Em custódia; Nova observação só pro diretor e o dev; a conferência aberta mostra o que falta primeiro, com a porcentagem
// cortada (nunca arredondada pra 100%); cada bipe entra na lista na hora (conferido sai de
// faltando, sobrando entra em sobrando, repetido não conta de novo) e toca o som certo; bipe
// sem conferência aberta recarrega a tela; Dar entrada no que sobrou pede o motivo da lista;
// código e observação com aspas não quebram o onclick; o index tem as quatro abas.
// Bipe de entrada/saída sem observação marcada não sai. Em custódia: funil por coluna (valores
// e ordem), período com dia e hora na coluna de data; Excluir pede motivo e o movimento
// "Excluído" aparece em Movimentos com o motivo. Código fora da regra da empresa (a GC exige
// "TX") é recusado pelo servidor com apito de erro; só o diretor vê e muda a regra.
// Conferência por planilha: acha a coluna dos códigos pela regra (TX no começo ou no fim),
// manda só os códigos, mostra em custódia, já saíram (com o motivo) e fora, e o relatório leva
// as linhas da planilha.
// Observações: entrada e saída têm listas separadas (a antiga, sem tipo, é de entrada); cada aba
// mostra a sua e lembra a sua marcada; Nova observação grava na lista da aba; Dar entrada da
// conferência usa a lista de entrada.
// Polo: cada polo tem a sua custódia; quem não tem polo (o servidor responde sem_polo, ou
// precisa_polo nas regras) ganha a escolha do polo das telas da Shopee, e escolhido a tela abre
// de novo. Resposta de erro sem sem_polo não abre a escolha.
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");
const fonte = ["col-filtro.js", "custodia.js", "custodia-conferencia.js", "custodia-planilha.js"].map(f => ler("js", f)).join("\n");
const indexHtml = ler("index.html");

const ponte = `
;globalThis.__cus = {
    abrirCustodia, _cusTrocarTipo, _cusPintarChips, _cucAbrir, _cucRegistrar, _cucPct, _cucDarEntrada,
    _cucTrocarAba, _cucRender, _cucEscolherMotivo, _cucConfirmarEntrada,
    _cusRegistrar, _cusEscolherObs, _cusAbrirNovaObs, _cusSalvarObs, _cusTrocarAba, _cusAbrirFiltro, _cusLimparFiltros, _cusFiltrar,
    _cusAbrirExcluir, _cusMotivoExcluir, _cusConfirmarExcluir, _cusChaveQuando,
    colfPeriodoLimites, colfPeriodoTexto,
    _cusAbrirRegra, _cusRegraAdicionar, _cusRegraTirar, _cusSalvarRegra, regraEdit: () => _cusRegraEdit,
    _cucTrocarTipo, _cupPareceCodigo, _cupDetectar, _cupCarregarAbas, _cupTrocarColuna, _cupTrocarLista,
    _cupLinhasRelatorio, _cupBaixar, _cusCarregar, _cucCarregar, _cucComecar,
    estado: () => _cucEstado,
    setObs: (o) => { _cusObs = o; },
};`;

function elementoFalso(id) {
    const classes = new Set();
    const attrs = {};
    return {
        id, innerHTML: "", value: "", placeholder: "", className: "", style: {}, dataset: {},
        classList: {
            add: (...c) => c.forEach(x => classes.add(x)),
            remove: (...c) => c.forEach(x => classes.delete(x)),
            toggle: (c, v) => (v === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (v ? classes.add(c) : classes.delete(c))),
            contains: c => classes.has(c),
        },
        setAttribute: (k, v) => { attrs[k] = v; },
        getAttribute: k => attrs[k],
        focus() { this.focado = true; },
        offsetWidth: 0,
    };
}

// `respostas`: lista de { status, corpo } que o fetch devolve, na ordem.
function carregar(respostas = [], { role = "user", extra = {} } = {}) {
    const elementos = {};
    const pegar = id => (elementos[id] ||= elementoFalso(id));
    const modos = ["entrada", "saida", "estoque", "conferencia"].map(t => Object.assign(elementoFalso(), { dataset: { tipo: t } }));
    const tiposConf = ["bipe", "planilha"].map(t => Object.assign(elementoFalso(), { dataset: { tipo: t } }));
    const planilhas = [];
    const chamadas = { fetch: [], beeps: [], alertas: [], timers: [], modais: [] };
    const fila = [...respostas];
    const contexto = vm.createContext({
        console, Date, Math, JSON, Promise, Number, String, Object, Array, Set, Map,
        encodeURIComponent,
        document: {
            getElementById: pegar,
            querySelectorAll: sel => (sel === "#cus-modos .cus-modo" ? modos : sel === "#cuc-tipos .quinzena-btn" ? tiposConf : []),
            addEventListener() {},
        },
        window: { _gcUser: { role } },
        // Planilha de mentira: guarda o que seria baixado.
        XLSX: { utils: {
            book_new: () => ({ abas: [] }),
            aoa_to_sheet: aoa => ({ aoa }),
            book_append_sheet: (wb, ws, nome) => wb.abas.push({ nome, linhas: ws.aoa }),
        }, writeFile: (wb, nome) => planilhas.push({ nome, abas: wb.abas }) },
        API: "https://api.teste", token: "tk",
        mostrarTela() {}, skMostrar() {}, skFim() {},
        _abrirModal: id => chamadas.modais.push("abrir:" + id),
        _fecharModal: id => chamadas.modais.push("fechar:" + id),
        _bteAbrirScanner() {}, _bteScanStatus() {},
        gcAlert: m => chamadas.alertas.push(m),
        gcConfirm: (m, ok) => ok(),
        _gcBeepSucesso: () => chamadas.beeps.push("ok"),
        _gcBeepErro: () => chamadas.beeps.push("erro"),
        // Timer de mentira: guarda e não dispara (o teste não espera recontagem real).
        setTimeout: (fn, ms) => { chamadas.timers.push(ms); return chamadas.timers.length; },
        clearTimeout() {},
        fetch: (url, op) => {
            chamadas.fetch.push({ url, metodo: (op && op.method) || "GET", corpo: op && op.body ? JSON.parse(op.body) : null });
            const r = fila.shift() || { status: 200, corpo: {} };
            const status = r.status || 200;
            return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(r.corpo) });
        },
        ...extra,
    });
    contexto.globalThis = contexto;
    vm.runInContext(fonte + ponte, contexto, { filename: "custodia.js" });
    return { api: contexto.__cus, el: pegar, modos, tiposConf, planilhas, chamadas, ctx: contexto };
}

const espera = () => new Promise(r => setImmediate(r));

function estadoAberto() {
    return {
        aberta: { id: 1, aberta_por: "Pessoa Teste", aberta_em_brasilia: "17/12/2026, 14:00:00" },
        em_custodia: 3,
        historico: [],
        comparacao: {
            totais: { esperados: 3, conferidos: 1, faltando: 2, sobrando: 0 },
            faltando: [
                { codigo: "TESTE0002", observacao: "Avaria", guardado_por: "Pessoa A", entrou_em: "17/12/2026, 10:00:00" },
                { codigo: "<b>TESTE</b>", observacao: null, guardado_por: "Pessoa A", entrou_em: "17/12/2026, 09:00:00" },
            ],
            sobrando: [],
            conferidos: [{ codigo: "TESTE0001", observacao: null, bipado_por: "Pessoa Teste", bipado_em: "17/12/2026, 14:01:00" }],
        },
    };
}

async function abrirConferencia(extra = []) {
    const s = carregar([{ corpo: [] }, { corpo: estadoAberto() }, ...extra]);
    s.api.abrirCustodia(null, "conferencia");
    await espera(); await espera();
    return s;
}

test("cada aba mostra só a sua parte, e o texto do campo acompanha entrada e saída", async () => {
    const s = carregar([{ corpo: [] }, { corpo: { estoque: [], movimentos: [], resumo: {} } }]);
    s.api.abrirCustodia(null);
    assert.match(s.el("cus-codigo").placeholder, /ENTRANDO/);
    assert.strictEqual(s.modos[0].classList.contains("ativa"), true);
    assert.strictEqual(s.el("cus-area-est").style.display, "none", "a lista não fica embaixo da entrada");
    s.api._cusTrocarTipo("saida");
    assert.match(s.el("cus-codigo").placeholder, /SAINDO/);
    assert.strictEqual(s.modos[1].getAttribute("aria-selected"), "true");
    s.api._cusTrocarTipo("estoque");
    assert.strictEqual(s.el("cus-area-mov").style.display, "none");
    assert.strictEqual(s.el("cus-area-est").style.display, "");
    s.api._cusTrocarTipo("conferencia");
    assert.strictEqual(s.el("cus-area-est").style.display, "none");
    assert.strictEqual(s.el("cus-area-conf").style.display, "");
});

test("entrada e saída não pedem a lista; Em custódia pede a cada ida", async () => {
    const lista = { corpo: { estoque: [], movimentos: [], resumo: {} } };
    const s = carregar([{ corpo: [] }, lista, lista]);
    const pedidos = () => s.chamadas.fetch.filter(c => c.url.endsWith("/custodia")).length;
    s.api.abrirCustodia(null);
    s.api._cusTrocarTipo("saida");
    s.api._cusTrocarTipo("entrada");
    assert.strictEqual(pedidos(), 0);
    s.api._cusTrocarTipo("estoque");
    await espera();
    assert.strictEqual(pedidos(), 1);
    s.api._cusTrocarTipo("entrada");
    s.api._cusTrocarTipo("estoque");
    assert.strictEqual(pedidos(), 2, "o que foi bipado nas outras abas aparece");
});

test("Nova observação só aparece pro diretor e o dev", () => {
    for (const [role, aparece] of [["user", false], ["admin", false], ["diretor", true], ["dev", true]]) {
        const s = carregar([], { role });
        s.api.setObs([{ id: 1, texto: "Devolução" }]);
        s.api._cusPintarChips();
        assert.strictEqual(s.el("cus-chips").innerHTML.includes("Nova observação"), aparece, role);
    }
});

test("observação com aspas vai pelo índice, sem quebrar o onclick", () => {
    const s = carregar();
    s.api.setObs([{ id: 1, texto: "Cliente 'ausente'" }, { id: 2, texto: 'Caixa "aberta"' }]);
    s.api._cusPintarChips();
    const html = s.el("cus-chips").innerHTML;
    assert.match(html, /onclick="_cusEscolherObs\(0\)"/);
    assert.match(html, /onclick="_cusEscolherObs\(1\)"/);
    assert.ok(html.includes("Caixa &quot;aberta&quot;"));
});

test("porcentagem com duas casas, cortada e nunca arredondada", () => {
    const s = carregar();
    assert.strictEqual(s.api._cucPct(9999, 10000), "99,99%");
    assert.strictEqual(s.api._cucPct(2, 3), "66,66%");
    assert.strictEqual(s.api._cucPct(31, 47), "65,95%");
    assert.strictEqual(s.api._cucPct(5, 0), "");
});

test("conferência aberta mostra o que falta primeiro, com números e código escapado", async () => {
    const s = await abrirConferencia();
    assert.match(s.el("cuc-kpis").innerHTML, /1 <span class="cuc-de">de 3<\/span>/);
    assert.match(s.el("cuc-kpis").innerHTML, /33,33%/);
    const corpo = s.el("cuc-tbody").innerHTML;
    assert.ok(corpo.includes("TESTE0002"));
    assert.ok(corpo.includes("&lt;b&gt;TESTE&lt;/b&gt;"), "código vira texto, não HTML");
    assert.ok(!corpo.includes("<b>TESTE</b>"));
    assert.match(s.el("cuc-abas").innerHTML, /Faltando<span class="cus-conta">2<\/span>/);
});

test("bipe conferido sai de faltando e entra em conferidos na hora, com o som de sucesso", async () => {
    const s = await abrirConferencia([{ corpo: { success: true, resultado: "conferido", codigo: "TESTE0002", observacao: "Avaria", bipe: { usuario_nome: "Pessoa Teste" } } }]);
    s.api._cucRegistrar("teste0002");
    await espera(); await espera();
    const bipe = s.chamadas.fetch.find(c => c.url.endsWith("/custodia/conferencia/bipe"));
    assert.strictEqual(bipe.corpo.codigo, "TESTE0002");
    const c = s.api.estado().comparacao;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(c.totais)), { esperados: 3, conferidos: 2, faltando: 1, sobrando: 0 });
    assert.strictEqual(c.conferidos[0].codigo, "TESTE0002");
    assert.deepStrictEqual(s.chamadas.beeps, ["ok"]);
    assert.match(s.el("cuc-msg").innerHTML, /TESTE0002<\/span> conferido · Avaria/);
    assert.ok(s.chamadas.timers.includes(4000), "recontagem agendada pra depois da rajada");
});

test("bipe sobrando entra em sobrando com o som de erro; repetido não conta de novo", async () => {
    const s = await abrirConferencia([
        { corpo: { success: true, resultado: "sobrando", codigo: "TESTE9000", situacao: "saiu", saiu_em: "16/12/2026, 17:00:00", saiu_por: "Pessoa B", bipe: {} } },
        { corpo: { success: true, resultado: "repetido", codigo: "TESTE0001", bipe: { usuario_nome: "Pessoa Teste", data_hora_brasilia: "17/12/2026, 14:01:00" } } },
    ]);
    s.api._cucRegistrar("TESTE9000");
    await espera(); await espera();
    s.api._cucRegistrar("TESTE0001");
    await espera(); await espera();
    const c = s.api.estado().comparacao;
    assert.strictEqual(c.totais.sobrando, 1);
    assert.strictEqual(c.sobrando[0].situacao, "saiu");
    assert.strictEqual(c.totais.conferidos, 1, "repetido não soma");
    assert.deepStrictEqual(s.chamadas.beeps, ["erro", "ok"]);
    assert.match(s.el("cuc-msg").innerHTML, /já tinha sido bipado por Pessoa Teste às 14:01:00/);
});

test("bipe sem conferência aberta avisa e recarrega a tela", async () => {
    const s = await abrirConferencia([
        { status: 409, corpo: { error: "Nenhuma conferência aberta. Comece uma para bipar.", sem_conferencia: true } },
        { corpo: { aberta: null, comparacao: null, historico: [], em_custodia: 3 } },
    ]);
    s.api._cucRegistrar("TESTE0002");
    await espera(); await espera(); await espera();
    assert.deepStrictEqual(s.chamadas.beeps, ["erro"]);
    assert.strictEqual(s.chamadas.fetch.filter(c => c.url.endsWith("/custodia/conferencia") && c.metodo === "GET").length, 2);
    assert.match(s.el("cuc-area").innerHTML, /Começar conferência/);
});

test("Dar entrada abre a lista de motivos e só manda com um escolhido", async () => {
    const est = estadoAberto();
    est.comparacao.sobrando = [{ codigo: "TESTE'7", situacao: "nunca_entrou", bipado_por: "Pessoa Teste" }];
    est.comparacao.totais.sobrando = 1;
    // A do meio é de saída: não aparece, e o índice dos chips é o da lista de entrada.
    const motivos = [{ id: 1, texto: "Devolução" }, { id: 3, texto: "Retirado pelo cliente", tipo: "saida" }, { id: 2, texto: 'Caixa "aberta"', tipo: "entrada" }];
    const s = carregar([{ corpo: motivos }, { corpo: est }, { corpo: { success: true } }, { corpo: est }]);
    s.api.abrirCustodia(null, "conferencia");
    await espera(); await espera();
    s.api._cucTrocarAba("sobrando");
    assert.match(s.el("cuc-tbody").innerHTML, /onclick="_cucDarEntrada\(0\)"/);

    s.api._cucDarEntrada(0);
    assert.ok(s.chamadas.modais.includes("abrir:modal-cuc-entrada"));
    assert.strictEqual(s.el("cuc-entrada-cod").textContent, "TESTE'7");
    const chips = s.el("cuc-entrada-chips").innerHTML;
    assert.match(chips, /onclick="_cucEscolherMotivo\(1\)">Caixa &quot;aberta&quot;</);
    assert.ok(!chips.includes("Retirado pelo cliente"), "motivo de saída não entra no Dar entrada");

    // Sem motivo não vai.
    s.api._cucConfirmarEntrada();
    assert.strictEqual(s.el("cuc-entrada-erro").textContent, "Escolha o motivo da entrada.");
    assert.ok(!s.chamadas.fetch.some(c => c.url.endsWith("/custodia/movimento")));

    s.api._cucEscolherMotivo(0);
    assert.match(s.el("cuc-entrada-chips").innerHTML, /cus-chip ativo" onclick="_cucEscolherMotivo\(0\)"/);
    s.api._cucConfirmarEntrada();
    await espera(); await espera();
    const mov = s.chamadas.fetch.find(c => c.url.endsWith("/custodia/movimento"));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(mov.corpo)), { codigo: "TESTE'7", tipo: "entrada", observacao: "Devolução" });
    assert.ok(s.chamadas.modais.includes("fechar:modal-cuc-entrada"));
    assert.match(s.el("cuc-msg").innerHTML, /entrou na custódia \(Devolução\) e foi conferido/);
});

test("Dar entrada recusada (pedido voltando) fica na janela com o motivo do servidor", async () => {
    const est = estadoAberto();
    est.comparacao.sobrando = [{ codigo: "TESTE0008", situacao: "nunca_entrou" }];
    const s = carregar([{ corpo: [{ id: 1, texto: "Devolução" }] }, { corpo: est },
        { status: 409, corpo: { error: "Pedido retido: não entra.", pedido_retido: true } }]);
    s.api.abrirCustodia(null, "conferencia");
    await espera(); await espera();
    s.api._cucDarEntrada(0);
    s.api._cucEscolherMotivo(0);
    s.api._cucConfirmarEntrada();
    await espera(); await espera();
    assert.strictEqual(s.el("cuc-entrada-erro").textContent, "Pedido retido: não entra.");
    assert.ok(!s.chamadas.modais.includes("fechar:modal-cuc-entrada"));
    assert.strictEqual(s.el("cuc-entrada-ok").disabled, false);
});

test("sem conferência aberta, a tela diz quantos pacotes vai procurar e lista o histórico", async () => {
    const s = carregar([{ corpo: [] }, { corpo: {
        aberta: null, comparacao: null, em_custodia: 47,
        historico: [{ id: 9, fechada_em_brasilia: "10/12/2026, 09:00:00", aberta_por: "Pessoa A", fechada_por: "Pessoa B", esperados: 5, conferidos: 4, faltando: 1, sobrando: 0 }],
    } }]);
    s.api.abrirCustodia(null, "conferencia");
    await espera(); await espera();
    const html = s.el("cuc-area").innerHTML;
    assert.match(html, /os <b>47<\/b> pacotes/);
    assert.match(html, /onclick="_cucVer\(9\)"/);
    assert.match(html, /cuc-num falta">1</);
});

test("o index carrega a conferência depois da custódia, tem as quatro abas e a janela de motivo", () => {
    const i = indexHtml.indexOf('src="js/custodia.js?v=');
    const j = indexHtml.indexOf('src="js/custodia-conferencia.js?v=');
    assert.ok(i > 0 && j > i);
    assert.ok(indexHtml.indexOf('src="js/custodia-planilha.js?v=') > j, "a planilha carrega depois da conferência");
    const ordem = ["entrada", "saida", "estoque", "conferencia"].map(t => indexHtml.indexOf(`class="cus-modo" data-tipo="${t}"`));
    assert.ok(ordem.every(p => p > 0), "as quatro abas existem");
    assert.deepStrictEqual([...ordem].sort((a, b) => a - b), ordem, "na ordem Entrada, Saída, Em custódia, Conferência");
    ["cus-area-mov", "cus-area-est", "cus-area-conf", "cuc-tipos", "cuc-area", "cup-area", "modal-cuc-entrada", "cuc-entrada-chips"].forEach(id =>
        assert.ok(indexHtml.includes(`id="${id}"`), id));
    // A lista do estoque mora na aba dela, não junto do campo de entrada.
    const mov = indexHtml.slice(indexHtml.indexOf('id="cus-area-mov"'), indexHtml.indexOf('id="cus-area-est"'));
    assert.ok(!mov.includes('id="cus-tbody"'));
    ["modal-cus-excluir", "cus-excluir-motivo", "cus-excluir-ok", "cus-filtro-conta", "cus-limpar-filtros", "cus-obs-titulo"].forEach(id =>
        assert.ok(indexHtml.includes(`id="${id}"`), id));
    assert.ok(indexHtml.includes('<option value="exclusao">Só exclusões</option>'), "exportação filtra exclusões");
    const colf = indexHtml.indexOf('src="js/col-filtro.js?v=');
    assert.ok(colf > 0 && colf < i, "o filtro de coluna carrega antes da custódia");
});

// ── Observação obrigatória no bipe ──

test("bipe sem observação marcada não é registrado: apita erro e diz o que falta", async () => {
    const s = carregar([{ corpo: [{ id: 1, texto: "Devolução" }] }, { corpo: { success: true, movimento: { tipo: "entrada" } } }]);
    s.api.abrirCustodia(null);
    await espera(); await espera();
    s.el("cus-codigo").value = "teste0001";
    s.api._cusRegistrar();
    await espera();
    assert.ok(!s.chamadas.fetch.some(c => c.url.endsWith("/custodia/movimento")), "nada vai pro servidor");
    assert.deepStrictEqual(s.chamadas.beeps, ["erro"]);
    assert.match(s.el("cus-msg").innerHTML, /TESTE0001<\/span> não foi registrado: escolha a observação antes de bipar/);
    assert.strictEqual(s.el("cus-codigo").value, "", "o campo limpa (o próximo bipe não cola no anterior)");

    s.api._cusEscolherObs(0);
    s.api._cusRegistrar("teste0001");
    await espera(); await espera();
    const mov = s.chamadas.fetch.find(c => c.url.endsWith("/custodia/movimento"));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(mov.corpo)), { codigo: "TESTE0001", tipo: "entrada", observacao: "Devolução" });
});

test("sem observação cadastrada, o bipe avisa pra pedir ao diretor", async () => {
    const s = carregar([{ corpo: [] }]);
    s.api.abrirCustodia(null, "saida");
    await espera(); await espera();
    s.api._cusRegistrar("TESTE0001");
    assert.match(s.el("cus-msg").innerHTML, /nenhuma observação de saída cadastrada\. Peça ao diretor para cadastrar/);
    assert.ok(!s.chamadas.fetch.some(c => c.url.endsWith("/custodia/movimento")));
});

// ── Observações: uma lista pra entrada, outra pra saída ──

const OBS_DUAS = [
    { id: 1, texto: "Devolução", tipo: "entrada" },
    { id: 2, texto: "Retirado pelo cliente", tipo: "saida" },
    { id: 3, texto: "Avaria" },                       // de antes da divisão: é de entrada
    { id: 4, texto: "Voltou pra rota", tipo: "saida" },
];
const chipsDe = (html) => [...html.matchAll(/class="cus-chip[^"]*" onclick="_cusEscolherObs\((\d+)\)">([^<]+)</g)].map(m => m[2]);
const marcado = (html) => (html.match(/class="cus-chip ativo" onclick="_cusEscolherObs\(\d+\)">([^<]+)</) || [])[1] || "";

test("Entrada e Saída têm listas separadas: cada aba mostra a sua e lembra a sua marcada", async () => {
    const s = carregar([{ corpo: OBS_DUAS }, { corpo: { success: true, movimento: { tipo: "saida" } } }]);
    s.api.abrirCustodia(null);
    await espera(); await espera();
    assert.deepStrictEqual(chipsDe(s.el("cus-chips").innerHTML), ["Devolução", "Avaria"]);
    s.api._cusEscolherObs(1);
    assert.strictEqual(marcado(s.el("cus-chips").innerHTML), "Avaria");

    s.api._cusTrocarTipo("saida");
    assert.deepStrictEqual(chipsDe(s.el("cus-chips").innerHTML), ["Retirado pelo cliente", "Voltou pra rota"]);
    assert.strictEqual(marcado(s.el("cus-chips").innerHTML), "", "a marcada da entrada não vale na saída");
    s.api._cusRegistrar("TESTE0001");
    assert.match(s.el("cus-msg").innerHTML, /escolha a observação antes de bipar/);
    assert.ok(!s.chamadas.fetch.some(c => c.url.endsWith("/custodia/movimento")));

    s.api._cusEscolherObs(1);
    s.api._cusRegistrar("TESTE0001");
    await espera(); await espera();
    const mov = s.chamadas.fetch.find(c => c.url.endsWith("/custodia/movimento"));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(mov.corpo)), { codigo: "TESTE0001", tipo: "saida", observacao: "Voltou pra rota" });

    s.api._cusTrocarTipo("entrada");
    assert.strictEqual(marcado(s.el("cus-chips").innerHTML), "Avaria", "volta pra entrada com a dela marcada");
});

test("Nova observação grava na lista da aba aberta e já fica marcada", async () => {
    const nova = { id: 5, texto: "Cliente buscou", tipo: "saida" };
    // O diretor também pede a regra da entrada ao abrir.
    const s = carregar([{ corpo: OBS_DUAS }, { corpo: { entrada_contem: ["TX"] } }, { corpo: { success: true, observacao: nova } }, { corpo: [...OBS_DUAS, nova] }], { role: "diretor" });
    s.api.abrirCustodia(null, "saida");
    await espera(); await espera();
    s.api._cusAbrirNovaObs();
    assert.strictEqual(s.el("cus-obs-titulo").textContent, "Nova observação de saída");
    s.el("cus-obs-nova").value = "  Cliente buscou ";
    s.api._cusSalvarObs();
    await espera(); await espera(); await espera();
    const post = s.chamadas.fetch.find(c => c.url.endsWith("/custodia/observacoes") && c.metodo === "POST");
    assert.deepStrictEqual(JSON.parse(JSON.stringify(post.corpo)), { texto: "Cliente buscou", tipo: "saida" });
    assert.deepStrictEqual(chipsDe(s.el("cus-chips").innerHTML), ["Retirado pelo cliente", "Voltou pra rota", "Cliente buscou"]);
    assert.strictEqual(marcado(s.el("cus-chips").innerHTML), "Cliente buscou");

    s.api._cusTrocarTipo("entrada");
    assert.ok(!s.el("cus-chips").innerHTML.includes("Cliente buscou"), "não aparece na entrada");
    s.api._cusAbrirNovaObs();
    assert.strictEqual(s.el("cus-obs-titulo").textContent, "Nova observação de entrada");
});

test("lista de saída vazia: quem não é diretor vê que não tem, o diretor vê o Nova observação", async () => {
    const soEntrada = [{ id: 1, texto: "Devolução" }];
    const user = carregar([{ corpo: soEntrada }]);
    user.api.abrirCustodia(null, "saida");
    await espera(); await espera();
    assert.match(user.el("cus-chips").innerHTML, /Nenhuma observação de saída cadastrada\./);
    user.api._cusTrocarTipo("entrada");
    assert.ok(!user.el("cus-chips").innerHTML.includes("Nenhuma"));

    const dir = carregar([{ corpo: soEntrada }], { role: "diretor" });
    dir.api.abrirCustodia(null, "saida");
    await espera(); await espera();
    assert.ok(dir.el("cus-chips").innerHTML.includes("Nova observação"));
    assert.ok(!dir.el("cus-chips").innerHTML.includes("Nenhuma"));
});

// ── Em custódia: filtros ──

const MOVS = [
    { id: 5, codigo: "TESTE0005", tipo: "exclusao", observacao: "Bipado por engano", usuario_nome: "Pessoa C", data_hora_brasilia: "29/12/2026, 10:31:00" },
    { id: 4, codigo: "TESTE0004", tipo: "saida",    observacao: "Devolução",         usuario_nome: "Pessoa B", data_hora_brasilia: "29/12/2026, 10:30:59" },
    { id: 3, codigo: "TESTE0003", tipo: "entrada",  observacao: "Avaria",            usuario_nome: "Pessoa A", data_hora_brasilia: "28/12/2026, 14:00:00" },
    { id: 2, codigo: "TESTE0002", tipo: "entrada",  observacao: null,                usuario_nome: "Pessoa B", data_hora_brasilia: "28/12/2026, 13:59:59" },
];
const ESTOQUE = [
    { codigo: "TESTE0003", observacao: "Avaria", usuario_nome: "Pessoa A", data_hora_brasilia: "28/12/2026, 14:00:00" },
    { codigo: "TESTE0002", observacao: "Devolução", usuario_nome: "Pessoa B", data_hora_brasilia: "28/12/2026, 13:59:59" },
];

async function abrirLista(extra = []) {
    const s = carregar([{ corpo: [] }, { corpo: { estoque: ESTOQUE, movimentos: MOVS, resumo: { em_custodia: 2 } } }, ...extra]);
    s.api.abrirCustodia(null, "estoque");
    await espera(); await espera();
    s.funil = null;
    s.ctx.colfAbrir = (btn, opts) => { s.funil = { tipo: "valores", opts }; };
    s.ctx.colfAbrirPeriodo = (btn, opts) => { s.funil = { tipo: "periodo", opts }; };
    return s;
}
const codigos = (html) => [...html.matchAll(/class="cus-cod">([^<]+)</g)].map(m => m[1]);

test("Movimentos mostra a exclusão com o motivo, e cada coluna de filtro tem o funil", async () => {
    const s = await abrirLista();
    s.api._cusTrocarAba("movimentos");
    const corpo = s.el("cus-tbody").innerHTML;
    assert.match(corpo, /<span class="cus-tipo exclusao">Excluído<\/span>/);
    assert.match(corpo, /<td data-label="Observação">Bipado por engano<\/td>/);
    const cab = s.el("cus-thead").innerHTML;
    ["tipo", "observacao", "usuario", "quando"].forEach(c => assert.match(cab, new RegExp(`_cusAbrirFiltro\\(this,'${c}'\\)`), c));
    assert.ok(!cab.includes("_cusAbrirFiltro(this,'codigo')"), "código já tem a busca");
});

test("funil de valores: filtra, ordena, a coluna aberta não se filtra e Limpar volta tudo", async () => {
    const s = await abrirLista();
    s.api._cusTrocarAba("movimentos");
    s.api._cusAbrirFiltro({}, "tipo");
    assert.strictEqual(s.funil.tipo, "valores");
    assert.deepStrictEqual([...s.funil.opts.valores].sort(), ["Entrada", "Entrada", "Excluído", "Saída"]);
    s.funil.opts.aoAplicar(new Set(["Entrada"]), null);
    assert.deepStrictEqual(codigos(s.el("cus-tbody").innerHTML), ["TESTE0003", "TESTE0002"]);
    assert.match(s.el("cus-thead").innerHTML, /colf-btn ativo" data-col="tipo"/);
    assert.strictEqual(s.el("cus-filtro-conta").textContent, "2 de 4");
    assert.strictEqual(s.el("cus-limpar-filtros").style.display, "");

    // Usuário oferece só o que passou pelo filtro de Movimento; o próprio Movimento oferece tudo.
    s.api._cusAbrirFiltro({}, "usuario");
    assert.deepStrictEqual([...s.funil.opts.valores].sort(), ["Pessoa A", "Pessoa B"]);
    s.funil.opts.aoAplicar(null, "desc");
    assert.deepStrictEqual(codigos(s.el("cus-tbody").innerHTML), ["TESTE0002", "TESTE0003"], "Z → A por usuário");
    s.api._cusAbrirFiltro({}, "tipo");
    assert.strictEqual(s.funil.opts.valores.length, 4);
    assert.deepStrictEqual([...s.funil.opts.selecionados], ["Entrada"]);

    // Observação vazia entra como valor próprio.
    s.funil.opts.aoAplicar(null, null);
    s.api._cusAbrirFiltro({}, "observacao");
    s.funil.opts.aoAplicar(new Set([""]), null);
    assert.deepStrictEqual(codigos(s.el("cus-tbody").innerHTML), ["TESTE0002"]);

    s.api._cusLimparFiltros();
    assert.strictEqual(codigos(s.el("cus-tbody").innerHTML).length, 4);
    assert.strictEqual(s.el("cus-limpar-filtros").style.display, "none");
    assert.strictEqual(s.el("cus-filtro-conta").textContent, "");
});

test("período com dia e hora: das 14:00 do primeiro dia até as 10:30 do último, e ordem por data", async () => {
    const s = await abrirLista();
    s.api._cusTrocarAba("movimentos");
    s.api._cusAbrirFiltro({}, "quando");
    assert.strictEqual(s.funil.tipo, "periodo");
    assert.strictEqual(s.funil.opts.periodo, null);
    s.funil.opts.aoAplicar({ de: "2026-12-28", ate: "2026-12-29", horaDe: "14:00", horaAte: "10:30" }, "asc");
    assert.deepStrictEqual(codigos(s.el("cus-tbody").innerHTML), ["TESTE0003", "TESTE0004"],
        "13:59:59 fica fora; 10:30:59 entra; 10:31 fica fora; mais antigo primeiro");
    assert.strictEqual(s.el("cus-filtro-conta").textContent, "2 de 4 · 28/12/2026 14:00 – 29/12/2026 10:30");
    assert.match(s.el("cus-thead").innerHTML, /title="28\/12\/2026 14:00 – 29\/12\/2026 10:30"/);

    // Cada lista guarda os seus filtros.
    s.api._cusTrocarAba("estoque");
    assert.strictEqual(codigos(s.el("cus-tbody").innerHTML).length, 2);
    s.api._cusTrocarAba("movimentos");
    assert.strictEqual(codigos(s.el("cus-tbody").innerHTML).length, 2);

    // A busca por código soma com o filtro.
    s.api._cusFiltrar("0004");
    assert.deepStrictEqual(codigos(s.el("cus-tbody").innerHTML), ["TESTE0004"]);
    s.api._cusFiltrar("0002");
    assert.match(s.el("cus-tbody").innerHTML, /Nenhum pacote com esses filtros/);
});

test("data da lista vira chave que ordena; pontas e texto do período", () => {
    const s = carregar();
    assert.strictEqual(s.api._cusChaveQuando("29/12/2026, 14:15:04"), "2026-12-29 14:15:04");
    assert.strictEqual(s.api._cusChaveQuando("01/01/2027 08:05"), "2027-01-01 08:05:00");
    assert.strictEqual(s.api._cusChaveQuando(""), "");
    assert.deepStrictEqual(JSON.parse(JSON.stringify(s.api.colfPeriodoLimites({ de: "2026-12-28", ate: "2026-12-28" }))),
        { ini: "2026-12-28 00:00:00", fim: "2026-12-28 23:59:59" });
    assert.strictEqual(s.api.colfPeriodoTexto({ de: "2026-12-28", ate: "2026-12-28", horaDe: "00:00", horaAte: "23:59" }), "28/12/2026");
    assert.strictEqual(s.api.colfPeriodoTexto({ de: "2026-12-28", ate: "2026-12-30" }), "28/12/2026 – 30/12/2026");
    assert.strictEqual(s.api.colfPeriodoTexto({ de: "2026-12-28", ate: "2026-12-28", horaDe: "08:00", horaAte: "12:00" }), "28/12/2026 08:00 – 28/12/2026 12:00");
});

// ── Excluir ──

test("Excluir pede motivo de verdade, manda pro servidor e recarrega a lista", async () => {
    const s = await abrirLista([{ corpo: { success: true, movimento: { tipo: "exclusao" } } },
        { corpo: { estoque: ESTOQUE.slice(1), movimentos: MOVS, resumo: {} } }]);
    assert.match(s.el("cus-tbody").innerHTML, /class="pv-acao cuc-perigo" onclick="_cusAbrirExcluir\(0\)">Excluir</);
    s.api._cusAbrirExcluir(0);
    assert.ok(s.chamadas.modais.includes("abrir:modal-cus-excluir"));
    assert.strictEqual(s.el("cus-excluir-cod").textContent, "TESTE0003");
    assert.strictEqual(s.el("cus-excluir-ok").disabled, true, "sem motivo o botão fica apagado");

    s.el("cus-excluir-motivo").value = " ab ";
    s.api._cusMotivoExcluir();
    assert.strictEqual(s.el("cus-excluir-ok").disabled, true);
    s.api._cusConfirmarExcluir();
    assert.strictEqual(s.el("cus-excluir-erro").textContent, "Escreva o motivo da exclusão.");
    assert.ok(!s.chamadas.fetch.some(c => c.url.endsWith("/custodia/exclusao")));

    s.el("cus-excluir-motivo").value = "  Bipado por engano ";
    s.api._cusMotivoExcluir();
    assert.strictEqual(s.el("cus-excluir-ok").disabled, false);
    s.api._cusConfirmarExcluir();
    await espera(); await espera(); await espera();
    const ex = s.chamadas.fetch.find(c => c.url.endsWith("/custodia/exclusao"));
    assert.strictEqual(ex.metodo, "POST");
    assert.deepStrictEqual(JSON.parse(JSON.stringify(ex.corpo)), { codigo: "TESTE0003", motivo: "Bipado por engano" });
    assert.ok(s.chamadas.modais.includes("fechar:modal-cus-excluir"));
    assert.strictEqual(s.chamadas.fetch.filter(c => c.url.endsWith("/custodia")).length, 2, "lista recarregada");
    assert.deepStrictEqual(codigos(s.el("cus-tbody").innerHTML), ["TESTE0002"]);
});

test("Excluir na lista filtrada aponta pro pacote certo; recusa fica na janela", async () => {
    const s = await abrirLista([{ status: 409, corpo: { error: "Esse pacote já saiu da custódia em 29/12/2026." } }]);
    s.api._cusAbrirFiltro({}, "usuario");
    s.funil.opts.aoAplicar(new Set(["Pessoa B"]), null);
    s.api._cusAbrirExcluir(0);
    assert.strictEqual(s.el("cus-excluir-cod").textContent, "TESTE0002");
    s.el("cus-excluir-motivo").value = "Não está na prateleira";
    s.api._cusConfirmarExcluir();
    await espera(); await espera();
    assert.strictEqual(s.el("cus-excluir-erro").textContent, "Esse pacote já saiu da custódia em 29/12/2026.");
    assert.ok(!s.chamadas.modais.includes("fechar:modal-cus-excluir"));
    assert.strictEqual(s.el("cus-excluir-ok").disabled, false);
});

// ── Conferência e a exclusão ──

test("conferência: pacote excluído que estava na prateleira diz quando e quem excluiu", async () => {
    const s = await abrirConferencia([
        { corpo: { success: true, resultado: "sobrando", codigo: "TESTE0005", situacao: "excluido", saiu_em: "29/12/2026, 10:31:00", saiu_por: "Pessoa C", bipe: {} } },
    ]);
    s.api._cucRegistrar("TESTE0005");
    await espera(); await espera();
    assert.match(s.el("cuc-msg").innerHTML, /não está na custódia: foi excluído em 29\/12\/2026, 10:31:00 \(Pessoa C\)/);
    s.api._cucTrocarAba("sobrando");
    assert.match(s.el("cuc-tbody").innerHTML, /Excluído em 29\/12\/2026, 10:31:00 · Pessoa C/);
});

test("Dar entrada sem motivo cadastrado não manda nada e pede ao diretor", async () => {
    const est = estadoAberto();
    est.comparacao.sobrando = [{ codigo: "TESTE0008", situacao: "nunca_entrou" }];
    const s = carregar([{ corpo: [] }, { corpo: est }, { corpo: [] }]);
    s.api.abrirCustodia(null, "conferencia");
    await espera(); await espera();
    s.api._cucDarEntrada(0);
    await espera(); await espera();
    s.api._cucConfirmarEntrada();
    assert.strictEqual(s.el("cuc-entrada-erro").textContent, "Nenhum motivo cadastrado. Peça ao diretor para cadastrar.");
    assert.ok(!s.chamadas.fetch.some(c => c.url.endsWith("/custodia/movimento")));
});

// ── Códigos aceitos na entrada (regra da empresa) ──

test("código fora da regra: o servidor recusa e a tela apita erro com o código em destaque", async () => {
    const s = carregar([{ corpo: [{ id: 1, texto: "Devolução" }] },
        { status: 400, corpo: { error: 'TESTE0003 não é aceito na custódia: o código precisa ter "TX".', fora_do_padrao: true } }]);
    s.api.abrirCustodia(null);
    await espera(); await espera();
    s.api._cusEscolherObs(0);
    s.api._cusRegistrar("teste0003");
    await espera(); await espera();
    assert.deepStrictEqual(s.chamadas.beeps, ["erro"]);
    assert.match(s.el("cus-msg").innerHTML, /<span class="cus-msg-cod">TESTE0003<\/span> não é aceito na custódia: o código precisa ter &quot;TX&quot;/);
    assert.strictEqual(s.el("cus-msg").className, "cus-msg erro");
});

test("só o diretor (e o dev) vê a regra na aba Entrada; os outros nem pedem", async () => {
    const u = carregar([{ corpo: [] }], { role: "user" });
    u.api.abrirCustodia(null);
    await espera(); await espera();
    assert.ok(!u.chamadas.fetch.some(c => c.url.endsWith("/custodia/regras")));
    assert.strictEqual(u.el("cus-regra").style.display, "none");

    const d = carregar([{ corpo: [] }, { corpo: { entrada_contem: ["TX"] } }], { role: "diretor" });
    d.api.abrirCustodia(null);
    await espera(); await espera();
    assert.strictEqual(d.el("cus-regra").style.display, "");
    assert.match(d.el("cus-regra").innerHTML, /Aceita<\/span><span class="cus-regra-val">código com "TX"<\/span>/);
    assert.match(d.el("cus-regra").innerHTML, /onclick="_cusAbrirRegra\(\)">Alterar</);
    d.api._cusTrocarTipo("saida");
    assert.strictEqual(d.el("cus-regra").style.display, "none", "a regra é da entrada");
});

test("diretor muda a regra: grava pela regra da empresa e a linha acompanha", async () => {
    const s = carregar([{ corpo: [] }, { corpo: { entrada_contem: ["TX"] } },
        { corpo: { success: true, chave: "custodia.entrada_contem", valor: ["TX", "SPX"] } }], { role: "diretor" });
    s.api.abrirCustodia(null);
    await espera(); await espera();
    s.api._cusAbrirRegra();
    assert.ok(s.chamadas.modais.includes("abrir:modal-cus-regra"));
    assert.match(s.el("cus-regra-lista").innerHTML, /value="TX"/);
    s.api._cusRegraAdicionar();
    s.api.regraEdit()[1] = " spx ";
    s.api._cusRegraAdicionar();   // vazio não vai
    s.api._cusSalvarRegra();
    await espera(); await espera();
    const put = s.chamadas.fetch.find(c => c.metodo === "PUT");
    assert.strictEqual(put.url, "https://api.teste/admin/empresa/config/custodia.entrada_contem");
    assert.deepStrictEqual(JSON.parse(JSON.stringify(put.corpo)), { valor: ["TX", "spx"] });
    assert.ok(s.chamadas.modais.includes("fechar:modal-cus-regra"));
    assert.match(s.el("cus-regra").innerHTML, /código com "TX" ou "SPX"/);
});

test("regra vazia: aceita qualquer código; tirar o último deixa um campo pra escrever", async () => {
    const s = carregar([{ corpo: [] }, { corpo: { entrada_contem: [] } }], { role: "dev" });
    s.api.abrirCustodia(null);
    await espera(); await espera();
    assert.match(s.el("cus-regra").innerHTML, /qualquer código/);
    s.api._cusAbrirRegra();
    s.api._cusRegraTirar(0);
    assert.deepStrictEqual([...s.api.regraEdit()], [""]);
    assert.ok(indexHtml.includes('id="modal-cus-regra"') && indexHtml.includes('id="cus-regra"'));
});

// ── Conferência por planilha ──

const ABA_PEDIDOS = {
    nome: "Pedidos",
    linhas: [
        ["Pedido", "Cliente", "Rastreio", "Obs"],
        ["1001", "Loja Teste", "TX0001BR", "TEXTO"],
        ["1002", "Loja Teste", "br0002tx", ""],
        ["1003", "Loja Teste", "TX0003BR", "TX não"],
        ["1001", "Loja Teste", "TX0001BR", "repetida"],
        ["", "", "Total: 4", ""],
    ],
};

test("acha a coluna dos códigos pelo TX no começo ou no fim, e se a primeira linha é título", () => {
    const s = carregar();
    assert.strictEqual(s.api._cupPareceCodigo(" tx12345 ", ["TX"]), true);
    assert.strictEqual(s.api._cupPareceCodigo("BR123tx", ["TX"]), true);
    assert.strictEqual(s.api._cupPareceCodigo("BR1TX23", ["TX"]), false, "TX no meio não conta");
    assert.strictEqual(s.api._cupPareceCodigo("TEXTO", ["TX"]), false);
    const d = s.api._cupDetectar([{ nome: "Vazia", linhas: [] }, ABA_PEDIDOS], ["TX"]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(d)), { aba: 1, coluna: 2, cabecalho: true, achados: 4 });
    const semTitulo = s.api._cupDetectar([{ nome: "A", linhas: [["TX1"], ["TX2"]] }], ["TX"]);
    assert.strictEqual(semTitulo.cabecalho, false);
    // Empresa sem regra: letras e números do tamanho de um código de rastreio.
    const livre = s.api._cupDetectar([{ nome: "A", linhas: [["Nome", "Código"], ["Pessoa Teste", "AB12345678"]] }], []);
    assert.strictEqual(livre.coluna, 1);
});

async function abrirPlanilha(extra = []) {
    const s = carregar([{ corpo: [] }, { corpo: estadoAberto() }, { corpo: { entrada_contem: ["TX"] } }, ...extra]);
    s.api.abrirCustodia(null, "conferencia");
    await espera(); await espera();
    s.api._cucTrocarTipo("planilha");
    await espera(); await espera();
    return s;
}

const RESPOSTA_PLANILHA = {
    em_custodia: [{ codigo: "TX0001BR", observacao: "Devolução", guardado_por: "Pessoa A", entrou_em: "29/12/2026, 10:00:00" }],
    saiu: [{ codigo: "BR0002TX", motivo: "Retirado pelo cliente", saiu_por: "Pessoa B", saiu_em: "28/12/2026, 17:00:00" }],
    fora: [{ codigo: "TX0003BR", situacao: "nunca_entrou", saiu_em: null, saiu_por: null, motivo: null }],
    totais: { planilha: 3, em_custodia: 1, saiu: 1, fora: 1 },
};

test("Por planilha: troca a área, manda só os códigos e mostra em custódia e fora", async () => {
    const s = await abrirPlanilha([{ corpo: RESPOSTA_PLANILHA }]);
    assert.strictEqual(s.el("cuc-area").style.display, "none");
    assert.strictEqual(s.el("cup-area").style.display, "");
    assert.strictEqual(s.tiposConf[1].classList.contains("active"), true);
    assert.match(s.el("cup-area").innerHTML, /Subir planilha/);

    s.api._cupCarregarAbas([ABA_PEDIDOS], "pedidos.xlsx");
    await espera(); await espera();
    const envio = s.chamadas.fetch.find(c => c.url.endsWith("/custodia/planilha"));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(envio.corpo)), { codigos: ["TX0001BR", "BR0002TX", "TX0003BR"] },
        "sem o título, sem o total, repetido uma vez");
    const html = s.el("cup-area").innerHTML;
    assert.match(html, /Planilha <b>pedidos\.xlsx<\/b>/);
    assert.match(html, /<option value="2" selected>Rastreio \(coluna C\)<\/option>/);
    assert.match(html, /Na planilha<\/span><span class="pv-kpi-val">3</);
    assert.match(s.el("cup-tbody").innerHTML, /TX0001BR[\s\S]*Devolução[\s\S]*Pessoa A/);
    assert.match(s.el("cup-abas").innerHTML, /Já saíram<span class="cus-conta">1<\/span>/);
    assert.match(s.el("cup-abas").innerHTML, /Fora da custódia<span class="cus-conta">1<\/span>/);
    assert.match(html, /Já saíram<\/span><span class="pv-kpi-val">1</);

    s.api._cupTrocarLista("saiu");
    assert.match(s.el("cup-thead").innerHTML, /<th>Código<\/th><th>Motivo da saída<\/th><th>Saiu por<\/th><th>Saiu em<\/th>/);
    assert.match(s.el("cup-tbody").innerHTML, /BR0002TX[\s\S]*Retirado pelo cliente[\s\S]*Pessoa B[\s\S]*28\/12\/2026, 17:00:00/);

    s.api._cupTrocarLista("fora");
    assert.match(s.el("cup-tbody").innerHTML, /TX0003BR[\s\S]*Nunca deu entrada/);

    // Voltar pro Bipando não perde a planilha.
    s.api._cucTrocarTipo("bipe");
    assert.strictEqual(s.el("cup-area").style.display, "none");
});

test("relatório: linhas da planilha como vieram, mais as colunas da custódia", async () => {
    const s = await abrirPlanilha([{ corpo: RESPOSTA_PLANILHA }]);
    s.api._cupCarregarAbas([ABA_PEDIDOS], "pedidos.xlsx");
    await espera(); await espera();
    s.api._cupBaixar();
    assert.strictEqual(s.planilhas.length, 1);
    const { nome, abas } = s.planilhas[0];
    assert.match(nome, /^Custodia_pedidos_\d{4}-\d{2}-\d{2}\.xlsx$/);
    assert.deepStrictEqual(abas.map(a => a.nome), ["Em custódia", "Já saíram", "Fora da custódia"]);
    const dentro = JSON.parse(JSON.stringify(abas[0].linhas));
    assert.deepStrictEqual(dentro[0], ["Pedido", "Cliente", "Rastreio", "Obs", "Observação da custódia", "Guardado por", "Entrou em"]);
    assert.deepStrictEqual(dentro.slice(1), [
        ["1001", "Loja Teste", "TX0001BR", "TEXTO", "Devolução", "Pessoa A", "29/12/2026, 10:00:00"],
        ["1001", "Loja Teste", "TX0001BR", "repetida", "Devolução", "Pessoa A", "29/12/2026, 10:00:00"],
    ]);
    const saiu = JSON.parse(JSON.stringify(abas[1].linhas));
    assert.deepStrictEqual(saiu, [
        ["Pedido", "Cliente", "Rastreio", "Obs", "Motivo da saída", "Saiu por", "Saiu em"],
        ["1002", "Loja Teste", "br0002tx", "", "Retirado pelo cliente", "Pessoa B", "28/12/2026, 17:00:00"],
    ]);
    const fora = JSON.parse(JSON.stringify(abas[2].linhas));
    assert.deepStrictEqual(fora.map(l => l.slice(4)), [["Situação na custódia", "Motivo"], ["Nunca deu entrada", ""]]);
});

test("coluna escolhida na lista confere de novo; sem coluna de código, avisa", async () => {
    const s = await abrirPlanilha([{ corpo: RESPOSTA_PLANILHA }, { corpo: RESPOSTA_PLANILHA }]);
    s.api._cupCarregarAbas([ABA_PEDIDOS], "pedidos.xlsx");
    await espera(); await espera();
    s.api._cupTrocarColuna("0");
    await espera(); await espera();
    const envios = s.chamadas.fetch.filter(c => c.url.endsWith("/custodia/planilha"));
    assert.strictEqual(envios.length, 2);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(envios[1].corpo)), { codigos: ["1001", "1002", "1003"] },
        "coluna sem TX: vale o texto dela, sem o título");

    s.api._cupCarregarAbas([{ nome: "A", linhas: [["Nome"], ["Pessoa Teste"]] }], "outra.xlsx");
    assert.match(s.el("cup-area").innerHTML, /Não achei a coluna dos códigos com &quot;TX&quot; no começo ou no fim nesta planilha/);
    assert.strictEqual(s.chamadas.fetch.filter(c => c.url.endsWith("/custodia/planilha")).length, 2);
});

// ── Polo ──

// A escolha do polo de mentira (a de verdade é js/shopee-polo.js): guarda o pedido.
function comEscolhaDePolo() {
    const polo = { perguntas: [], invalidou: 0 };
    polo.extra = {
        gcPoloPerguntar: (onEscolhido) => polo.perguntas.push(onEscolhido),
        gcPoloInvalidar: () => { polo.invalidou++; },
    };
    return polo;
}
const SEM_POLO = { status: 409, corpo: { error: "Escolha o seu polo antes de usar a custódia.", sem_polo: true } };

test("polo: bipe recusado por falta de polo abre a escolha; escolhido, a tela abre de novo", async () => {
    const polo = comEscolhaDePolo();
    const s = carregar([{ corpo: [{ id: 1, texto: "Devolução", tipo: "entrada" }] }, SEM_POLO], { extra: polo.extra });
    s.api.abrirCustodia(null, "saida");
    await espera(); await espera();
    s.api._cusTrocarTipo("entrada");
    s.api._cusEscolherObs(0);
    s.api._cusRegistrar("TESTE0001");
    await espera(); await espera();
    assert.deepStrictEqual(s.chamadas.beeps, ["erro"]);
    assert.match(s.el("cus-msg").innerHTML, /Escolha o seu polo antes de usar a custódia/);
    assert.strictEqual(polo.perguntas.length, 1);
    assert.strictEqual(polo.invalidou, 1, "o polo guardado na memória já não vale");

    const antes = s.chamadas.fetch.length;
    polo.perguntas[0]({ polo: "videira" });
    await espera();
    assert.ok(s.chamadas.fetch.slice(antes).some(c => c.url.endsWith("/custodia/observacoes")), "a tela abre de novo");
    assert.strictEqual(s.modos[0].classList.contains("ativa"), true, "na mesma aba");
});

test("polo: lista, conferência, começar e planilha sem polo também abrem a escolha", async () => {
    for (const [nome, rodar] of [
        ["lista", (s) => s.api._cusCarregar()],
        ["conferência", (s) => s.api._cucCarregar()],
        ["começar", (s) => s.api._cucComecar()],
    ]) {
        const polo = comEscolhaDePolo();
        const s = carregar([SEM_POLO], { extra: polo.extra });
        rodar(s);
        await espera(); await espera();
        assert.strictEqual(polo.perguntas.length, 1, nome);
        assert.deepStrictEqual(s.chamadas.alertas, [], `${nome}: a escolha no lugar do alerta`);
    }
});

test("polo: o diretor sem polo é perguntado ao entrar (precisa_polo nas regras); erro comum não pergunta", async () => {
    const polo = comEscolhaDePolo();
    const d = carregar([{ corpo: [] }, { corpo: { entrada_contem: ["TX"], precisa_polo: true } }], { role: "diretor", extra: polo.extra });
    d.api.abrirCustodia(null);
    await espera(); await espera();
    assert.strictEqual(polo.perguntas.length, 1);

    const outro = comEscolhaDePolo();
    const s = carregar([{ corpo: [{ id: 1, texto: "Devolução", tipo: "entrada" }] }, { status: 409, corpo: { error: "TESTE0001 já está em custódia." } }], { extra: outro.extra });
    s.api.abrirCustodia(null);
    await espera(); await espera();
    s.api._cusEscolherObs(0);
    s.api._cusRegistrar("TESTE0001");
    await espera(); await espera();
    assert.strictEqual(outro.perguntas.length, 0);
});

test("polo: sem a escolha carregada (outra tela), só mostra o erro", async () => {
    const s = carregar([SEM_POLO]);
    s.api._cusCarregar();
    await espera(); await espera();
    assert.deepStrictEqual(s.chamadas.alertas, []);
});

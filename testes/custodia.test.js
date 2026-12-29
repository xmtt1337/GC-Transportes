// Testes da tela da custódia (js/custodia.js) e da conferência dela (js/custodia-conferencia.js).
//
// O que se trava aqui: cada aba (Entrada, Saída, Em custódia, Conferência) mostra só a sua parte,
// e a lista só é pedida na aba Em custódia; Nova observação só pro diretor e o dev; a conferência aberta mostra o que falta primeiro, com a porcentagem
// cortada (nunca arredondada pra 100%); cada bipe entra na lista na hora (conferido sai de
// faltando, sobrando entra em sobrando, repetido não conta de novo) e toca o som certo; bipe
// sem conferência aberta recarrega a tela; Dar entrada no que sobrou pede o motivo da lista;
// código e observação com aspas não quebram o onclick; o index tem as quatro abas.
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");
const fonte = ler("js", "custodia.js") + "\n" + ler("js", "custodia-conferencia.js");
const indexHtml = ler("index.html");

const ponte = `
;globalThis.__cus = {
    abrirCustodia, _cusTrocarTipo, _cusPintarChips, _cucAbrir, _cucRegistrar, _cucPct, _cucDarEntrada,
    _cucTrocarAba, _cucRender, _cucEscolherMotivo, _cucConfirmarEntrada,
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
function carregar(respostas = [], { role = "user" } = {}) {
    const elementos = {};
    const pegar = id => (elementos[id] ||= elementoFalso(id));
    const modos = ["entrada", "saida", "estoque", "conferencia"].map(t => Object.assign(elementoFalso(), { dataset: { tipo: t } }));
    const chamadas = { fetch: [], beeps: [], alertas: [], timers: [], modais: [] };
    const fila = [...respostas];
    const contexto = vm.createContext({
        console, Date, Math, JSON, Promise, Number, String, Object, Array, Set, Map,
        encodeURIComponent,
        document: {
            getElementById: pegar,
            querySelectorAll: sel => (sel === "#cus-modos .cus-modo" ? modos : []),
            addEventListener() {},
        },
        window: { _gcUser: { role } },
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
    });
    contexto.globalThis = contexto;
    vm.runInContext(fonte + ponte, contexto, { filename: "custodia.js" });
    return { api: contexto.__cus, el: pegar, modos, chamadas };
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
    assert.match(s.el("cus-area-conf").innerHTML, /Começar conferência/);
});

test("Dar entrada abre a lista de motivos e só manda com um escolhido", async () => {
    const est = estadoAberto();
    est.comparacao.sobrando = [{ codigo: "TESTE'7", situacao: "nunca_entrou", bipado_por: "Pessoa Teste" }];
    est.comparacao.totais.sobrando = 1;
    const motivos = [{ id: 1, texto: "Devolução" }, { id: 2, texto: 'Caixa "aberta"' }];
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
    const html = s.el("cus-area-conf").innerHTML;
    assert.match(html, /os <b>47<\/b> pacotes/);
    assert.match(html, /onclick="_cucVer\(9\)"/);
    assert.match(html, /cuc-num falta">1</);
});

test("o index carrega a conferência depois da custódia, tem as quatro abas e a janela de motivo", () => {
    const i = indexHtml.indexOf('src="js/custodia.js?v=');
    const j = indexHtml.indexOf('src="js/custodia-conferencia.js?v=');
    assert.ok(i > 0 && j > i);
    const ordem = ["entrada", "saida", "estoque", "conferencia"].map(t => indexHtml.indexOf(`class="cus-modo" data-tipo="${t}"`));
    assert.ok(ordem.every(p => p > 0), "as quatro abas existem");
    assert.deepStrictEqual([...ordem].sort((a, b) => a - b), ordem, "na ordem Entrada, Saída, Em custódia, Conferência");
    ["cus-area-mov", "cus-area-est", "cus-area-conf", "modal-cuc-entrada", "cuc-entrada-chips"].forEach(id =>
        assert.ok(indexHtml.includes(`id="${id}"`), id));
    // A lista do estoque mora na aba dela, não junto do campo de entrada.
    const mov = indexHtml.slice(indexHtml.indexOf('id="cus-area-mov"'), indexHtml.indexOf('id="cus-area-est"'));
    assert.ok(!mov.includes('id="cus-tbody"'));
});

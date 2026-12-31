// Tickets de PNR (js/tickets-pnr.js) e o link do WhatsApp aberto sem sessão (js/core.js).
// node --test testes/tickets-pnr.test.js
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

function carregar(role, respostas = []) {
    const els = {};
    const el = id => (els[id] ||= { id, value: "", innerHTML: "", textContent: "", style: {}, classList: { contains: () => true, toggle() {} }, insertAdjacentHTML() {} });
    const chamadas = [], telas = [], polo = [];
    const ctx = vm.createContext({
        console, Date, Math, JSON, Promise, Number, String, Object, Array, Infinity,
        document: { getElementById: el, querySelectorAll: () => [] },
        window: { _gcUser: { role } }, API: "https://api.teste", token: "tk",
        mostrarTela: (id, rota) => telas.push([id, rota]), skLogo: () => "", setInterval: () => 1,
        _abrirModal() {}, _fecharModal() {}, gcPoloPerguntar: f => polo.push(f),
        _waFormatarTelefone: v => v,
        _gcEsc: t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
        fetch: (url, op) => {
            chamadas.push({ url, metodo: op.method, corpo: op.body && JSON.parse(op.body) });
            const r = respostas.shift() || { corpo: {} };
            return Promise.resolve({ ok: (r.status || 200) < 400, json: () => Promise.resolve(r.corpo) });
        },
    });
    vm.runInContext(ler("js/tickets-pnr.js") + ";globalThis.t = { _tpnTempo, _tpnColuna, _tpnAbrir, abrirTicketsPnr, abrirTicketPnrRegistrar, _tpnEscolherMotorista, _tpnRegistrar };", ctx);
    return { t: ctx.t, el, chamadas, telas, polo };
}
const pausa = () => new Promise(r => setTimeout(r, 5));
const TICKET = { id: 1, ticket: "XT000001TR", transportadora_nome: "Shopee", codigo: "BR1", entregador_nome: "FULANO TESTE", destinatario_nome: "<img src=x>", status: "pendente", restante_seg: 5 * 3600, restante_entregador_seg: -10, mensagem_padrao: "MSG", instrucoes: "FAZER" };

test("cada ticket cai na coluna do tempo que falta", () => {
    const { t } = carregar("sac");
    const h = 3600;
    assert.deepStrictEqual([13 * h, 12 * h, 6 * h + 1, 6 * h, 2 * h, h + 1, h, 60].map(t._tpnColuna), [0, 1, 1, 2, 3, 3, 4, 4]);
    assert.strictEqual(t._tpnTempo(5 * h + 1200), "5h20");
    assert.strictEqual(t._tpnTempo(45 * 60), "45min");
    assert.strictEqual(t._tpnTempo(0), "Encerrado");
});

test("equipe: Pendentes em colunas, texto escapado e prazo do motorista avisado", async () => {
    const c = carregar("sac", [{ corpo: { tickets: [TICKET] } }]);
    c.t.abrirTicketsPnr(null, "pendentes");
    await pausa();
    assert.strictEqual(c.chamadas[0].url, "https://api.teste/tickets-pnr?aba=pendentes");
    const html = c.el("tpn-corpo").innerHTML;
    assert.match(html, /Até 6h<\/span><span>1</);
    assert.match(html, /Prazo do motorista encerrado/);
    assert.ok(!html.includes("<img"));
});

test("entregador: mesma rota, mas só os dele, com mensagem e instruções ao abrir", async () => {
    const c = carregar("entregador", [{ corpo: { tickets: [TICKET] } }]);
    c.t.abrirTicketsPnr(null, "pendentes");
    await pausa();
    assert.deepStrictEqual(c.telas, [["tela-tickets-pnr", "tickets_pnr/pendentes"]]);
    assert.strictEqual(c.chamadas[0].url, "https://api.teste/tickets-pnr/meus?aba=pendentes");
    c.t._tpnAbrir(1);
    const html = c.el("tpn-modal-corpo").innerHTML;
    assert.match(html, /MSG/);
    assert.match(html, /FAZER/);
    assert.ok(!html.includes("<img"));
    assert.strictEqual(c.el("tpn-modal-decisao").innerHTML, "");
    assert.strictEqual(c.chamadas.length, 1, "não pede o detalhe da equipe");
});

test("sem polo no cadastro abre a escolha do polo", async () => {
    const c = carregar("admin", [{ status: 409, corpo: { error: "Escolha o polo", sem_polo: true } }]);
    c.t.abrirTicketsPnr(null, "pendentes");
    await pausa();
    assert.strictEqual(c.polo.length, 1);
});

test("registrar: exige motorista da lista e mostra o que houve com cada mensagem", async () => {
    const c = carregar("sac", [
        { corpo: { entregadores: [{ id: "9", nome: "FULANO TESTE", telefone: null }], transportadoras: [{ chave: "shopee", nome: "Shopee", prazo_horas: 24 }] } },
        { corpo: { ticket: { ticket: "XT000001TR" }, envios: { entregador: { sucesso: true }, destinatario: { sucesso: false, erro: "Sem modelo" } } } },
    ]);
    await c.t.abrirTicketPnrRegistrar();
    await c.t._tpnRegistrar();
    assert.match(c.el("tpn-reg-erro").textContent, /Escolha o motorista/);
    assert.strictEqual(c.chamadas.length, 1);
    c.t._tpnEscolherMotorista(9);
    assert.match(c.el("tpn-reg-contato").textContent, /Sem telefone/);
    await c.t._tpnRegistrar();
    assert.strictEqual(c.chamadas[1].corpo.entregador_id, 9);
    assert.match(c.el("tpn-reg-resultado").innerHTML, /XT000001TR registrado[\s\S]*Mensagem enviada[\s\S]*Sem modelo/);
});

test("o endereço do modelo da Meta existe e não é traduzido pra outro", () => {
    const router = ler("js/router.js");
    assert.match(router, /"tickets_pnr\/pendentes":\s+\(\) => abrirTicketsPnr\(null, "pendentes"\)/);
    assert.ok(!/"tickets_pnr\/pendentes":\s+"/.test(router.split("const _ROTAS_URL")[1]), "a barra mostra o mesmo endereço");
});

test("menu da equipe: tickets só pro SAC e dev; configurar também pro diretor", () => {
    const html = ler("index.html");
    const menu = html.slice(html.indexOf('id="submenu-tickets-pnr"'));
    const itens = menu.slice(0, menu.indexOf("</ul>")).match(/<li.*<\/li>/g);
    assert.strictEqual(itens.length, 5);
    itens.forEach(li => assert.ok(li.includes(li.includes("tickets_pnr/configurar") ? 'data-roles="sac dev diretor"' : 'data-roles="sac dev"'), li));
});

// ── Link aberto sem sessão ──
function link(pathname, guardado) {
    const core = ler("js/core.js");
    const trecho = core.slice(core.indexOf("const GC_LINK"), core.indexOf("if (!token) gcLinkGuardar"));
    const s = guardado ? { gc_link: guardado } : {};
    const trocas = [];
    const ctx = vm.createContext({
        location: { pathname }, history: { replaceState: (a, b, u) => trocas.push(u) },
        sessionStorage: { getItem: k => s[k] || null, setItem: (k, v) => { s[k] = v; }, removeItem: k => { delete s[k]; } },
    });
    vm.runInContext(trecho + ";gcLinkGuardar_ = gcLinkGuardar; gcLinkRetomar_ = gcLinkRetomar;", ctx);
    return { guardar: ctx.gcLinkGuardar_, retomar: ctx.gcLinkRetomar_, s, trocas };
}

test("sem sessão, o caminho do link é guardado e retomado uma vez só depois do login", () => {
    const a = link("/tickets_pnr/pendentes");
    a.guardar();
    assert.strictEqual(a.s.gc_link, "/tickets_pnr/pendentes");
    const b = link("/", "/tickets_pnr/pendentes");
    b.retomar(); b.retomar();
    assert.deepStrictEqual(b.trocas, ["/tickets_pnr/pendentes"]);
});

test("tela inicial não guarda nada; link já aberto e endereço de fora não são trocados", () => {
    for (const p of ["/", "/index.html", "/login.html", "/GC-Transportes/"]) { const l = link(p); l.guardar(); assert.deepStrictEqual(l.s, {}, p); }
    for (const [p, g] of [["/Macros", "/tickets_pnr/pendentes"], ["/", "//outro.teste"], ["/", "/\\outro.teste"]]) {
        const l = link(p, g); l.retomar(); assert.deepStrictEqual(l.trocas, [], g);
    }
});

// ── Configurar ──
function configurar(dados) {
    const els = {}, alertas = [], chamadas = [];
    const el = id => (els[id] ||= { value: "", innerHTML: "", textContent: "" });
    const ctx = vm.createContext({
        document: { getElementById: el }, mostrarTela() {}, skLogo: () => "", gcAlert: m => alertas.push(m), gcConfirm() {},
        _gcEsc: t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])),
        _tpnApi: async (url, metodo, corpo) => { chamadas.push({ url, metodo, corpo }); return metodo === "PUT" ? { pedido: 9 } : dados; },
    });
    vm.runInContext(ler("js/tickets-pnr-config.js") + ";globalThis.t = { abrirTicketsPnrConfig, _tpcSalvar, _tpcDecidirPedido };", ctx);
    return { ...ctx.t, el, alertas, chamadas };
}
const fichas = extra => ({
    transportadoras: [{
        chave: "shopee", nome: "Shopee", config: { prazo_horas: 24 },
        pedido: { id: 9, status: "solicitado", solicitado_por: "SAC <b>", mudancas: [{ rotulo: "Prazo da transportadora", de: "24h", para: "48h" }], config: { prazo_horas: 48 } },
        modelos: { entregador: {}, destinatario: {} },
    }],
    campos: { entregador: [], destinatario: [] }, padrao_entregador: "Oi", ...extra,
});

test("configurar pelo SAC: parte do pedido que espera, envia pra aprovação e não decide", async () => {
    const c = configurar(fichas({ salva_direto: false, decide_modelo: false }));
    await c.abrirTicketsPnrConfig();
    const html = c.el("tpc-corpo").innerHTML;
    assert.match(html, /id="tpc-prazo"[^>]*value="48"/);
    assert.match(html, /24h → 48h/);
    assert.match(html, /_tpcSalvar\(this\)">Enviar para aprovação/);
    assert.ok(!html.includes("_tpcDecidirPedido") && !html.includes("SAC <b>"));
    await c._tpcSalvar({});
    assert.match(c.alertas[0], /enviada para aprovação/);
});

test("configurar pelo dev: vê a ficha que vale, salva direto e decide o pedido", async () => {
    const c = configurar(fichas({ salva_direto: true, decide_modelo: true }));
    await c.abrirTicketsPnrConfig();
    const html = c.el("tpc-corpo").innerHTML;
    assert.match(html, /id="tpc-prazo"[^>]*value="24"/);
    assert.match(html, /_tpcSalvar\(this\)">Salvar/);
    assert.match(html, /_tpcDecidirPedido\(9, true/);
    c._tpcDecidirPedido(9, true, {});
    await pausa();
    assert.strictEqual(c.chamadas[1].url, "/config-pedidos/9/decidir");
    assert.deepStrictEqual({ ...c.chamadas[1].corpo }, { aprovar: true });
});

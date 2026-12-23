// Testes de js/macros.js: o "Relatório por e-mail" (formato "email", hoje o Relatório de OnHold).
//
// O que se protege, e por quê:
//   - na lista: "Configurado" com destino, "Sem e-mail de destino" sem; nada de interruptor;
//   - os destinos abrem nos campos, até 5; adicionar e remover mexem no campo certo;
//   - salvar grava a regra da empresa que o item diz (PUT /admin/empresa/config/<regra>), sem
//     linha em branco; recusa do servidor (e-mail inválido) aparece embaixo do botão;
//   - os últimos envios vêm da rota que o item diz; texto de fora nunca vira HTML;
//   - o que muda sozinho (atividade) não apaga o que está sendo digitado.
//
// Script carregado num contexto isolado, com DOM, fetch e timers de mentira. Dados de TESTE.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SK_LOGO = require("./_sk-logo");

const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "macros.js"), "utf8");
const ACESSOR = `
;globalThis.__m = {
  get lista() { return _macLista; }, set lista(v) { _macLista = v; },
  get selecionado() { return _macSelecionado; }, set selecionado(v) { _macSelecionado = v; },
  get emails() { return _macEmails; },
};`;

const escapar = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function criarElemento(id) {
  const classes = new Set();
  const o = {
    id, innerHTML: "", style: {}, value: "", disabled: false, textContent: "",
    setAttribute() {}, querySelector() { return null; }, focus() { o.focado = true; },
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle() {} },
  };
  Object.defineProperty(o, "innerText", { set(v) { o.innerHTML = escapar(v); }, get() { return o.innerHTML; } });
  return o;
}

function carregar(rotas = {}) {
  const els = {};
  const existe = (id) => {
    if (els[id]) return els[id];
    if (Object.values(els).some((e) => String(e.innerHTML).includes(`id="${id}"`))) return (els[id] = criarElemento(id));
    return null;
  };
  for (const id of ["mac-lista", "mac-empty", "tela-macros"]) els[id] = criarElemento(id);
  els["tela-macros"].classList.add("active-view");
  const chamadas = [];
  const fetchFalso = async (url, opcoes = {}) => {
    const metodo = opcoes.method || "GET";
    const caminho = url.replace("http://api.test", "");
    chamadas.push({ metodo, caminho, corpo: opcoes.body ? JSON.parse(opcoes.body) : undefined });
    const r = rotas[`${metodo} ${caminho}`];
    if (r === undefined) return { ok: false, status: 404, json: async () => ({}) };
    const { status = 200, corpo = {} } = typeof r === "function" ? r(opcoes.body ? JSON.parse(opcoes.body) : undefined) : r;
    return { ok: status < 400, status, json: async () => corpo };
  };
  const ctx = vm.createContext({
    console, Date, Intl, Promise, JSON, Set, Map, Math, Number, String, Array, Object, isNaN,
    document: {
      getElementById: existe, hidden: false, addEventListener() {}, removeEventListener() {},
      querySelectorAll: () => [],
    },
    API: "http://api.test", token: "tok", fetch: fetchFalso,
    gcAlert() {}, gcConfirm: (m, ok) => ok(), _abrirModal() {}, _fecharModal() {}, skMostrar() {}, skFim() {},
    localStorage: { getItem: () => null, setItem() {} },
    window: { addEventListener() {}, removeEventListener() {}, innerHeight: 800, innerWidth: 1400, _gcUser: { role: "diretor" } },
    setTimeout: () => 0, clearTimeout() {},
  });
  vm.runInContext(SK_LOGO, ctx);
  vm.runInContext(fonte + ACESSOR, ctx, { filename: "macros.js" });
  const esperar = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  const html = (id) => (existe(id) ? existe(id).innerHTML : "");
  return { ctx, m: ctx.__m, el: existe, html, chamadas, esperar };
}

const ONHOLD = (destinos = ["um@exemplo.com.br"]) => ({
  chave: "onhold", nome: "Relatório de OnHold", descricao: "O programa manda a planilha.", grupo: "Relatórios por e-mail",
  formato: "email", regra: "onhold.email_destino", historico: "/admin/onhold/envios",
  ativo: destinos.length > 0, destinos, resumo: destinos.join(", ") || "sem e-mail de destino",
});
const ENVIOS = (envios = []) => ({ "GET /admin/onhold/envios": { corpo: { envios } } });

function abrir(a, item = ONHOLD()) {
  a.m.lista = [JSON.parse(JSON.stringify(item))];
  a.m.selecionado = "av:onhold";
  a.ctx._macRedesenhar();
}

test("lista: Configurado com destino, Sem e-mail sem destino; nada de interruptor", async () => {
  const a = carregar(ENVIOS());
  abrir(a);
  const nav = a.html("macl-nav");
  assert.ok(nav.includes("Relatórios por e-mail"));
  assert.match(nav.split("Relatório de OnHold")[1], /Configurado/);
  assert.ok(!a.html("macd-cab").includes("gc-toggle"), "sem interruptor no topo");

  const b = carregar(ENVIOS());
  abrir(b, ONHOLD([]));
  assert.match(b.html("macl-nav"), /Sem e-mail de destino/);
});

test("abre os destinos nos campos; sem destino abre um campo vazio", () => {
  const a = carregar(ENVIOS());
  abrir(a, ONHOLD(["um@exemplo.com.br", "dois@exemplo.com.br"]));
  const lista = a.html("mac-email-lista");
  assert.strictEqual((lista.match(/type="email"/g) || []).length, 2);
  assert.ok(lista.includes('value="dois@exemplo.com.br"'));

  const b = carregar(ENVIOS());
  abrir(b, ONHOLD([]));
  assert.strictEqual((b.html("mac-email-lista").match(/type="email"/g) || []).length, 1);
  assert.deepStrictEqual([...b.m.emails], [""]);
});

test("adicionar ate 5 (o botao some no quinto); remover tira o certo", () => {
  const a = carregar(ENVIOS());
  abrir(a, ONHOLD(["a@exemplo.com.br", "b@exemplo.com.br", "c@exemplo.com.br"]));
  a.ctx._macEmailAdicionar();
  assert.notStrictEqual(a.el("mac-email-mais").style.display, "none");
  a.ctx._macEmailAdicionar();
  a.ctx._macEmailAdicionar(); // passou de 5: ignora
  assert.strictEqual(a.m.emails.length, 5);
  assert.strictEqual(a.el("mac-email-mais").style.display, "none");
  a.ctx._macEmailTirar(1);
  assert.deepStrictEqual([...a.m.emails], ["a@exemplo.com.br", "c@exemplo.com.br", "", ""]);
  assert.notStrictEqual(a.el("mac-email-mais").style.display, "none");
});

test("salvar grava a regra que o item diz, sem linha em branco, e mostra Salvo", async () => {
  const a = carregar(Object.assign(ENVIOS(), {
    "PUT /admin/empresa/config/onhold.email_destino": (corpo) => ({ corpo: { success: true, valor: corpo.valor.map((e) => e.toLowerCase()) } }),
    "GET /admin/macros": { corpo: { macros: [ONHOLD(["novo@exemplo.com.br"])] } },
  }));
  abrir(a);
  a.m.emails[0] = " Novo@Exemplo.com.br ";
  a.ctx._macEmailAdicionar(); // fica em branco
  a.ctx._macSalvarEmail();
  await a.esperar();
  const put = a.chamadas.find((c) => c.metodo === "PUT");
  assert.deepStrictEqual(put.corpo, { valor: ["Novo@Exemplo.com.br"] });
  assert.match(a.html("mac-email-erro"), /Salvo/);
  assert.deepStrictEqual([...a.m.emails], ["novo@exemplo.com.br"], "os campos mostram o que o servidor guardou");
  assert.match(a.html("macl-nav"), /Configurado/);
});

test("salvar recusado (e-mail invalido) mostra o motivo embaixo do botao, sem virar HTML", async () => {
  const a = carregar(Object.assign(ENVIOS(), {
    "PUT /admin/empresa/config/onhold.email_destino": { status: 400, corpo: { error: "\"<b>x</b>\" não é um e-mail." } },
  }));
  abrir(a);
  a.m.emails[0] = "<b>x</b>";
  a.ctx._macSalvarEmail();
  await a.esperar();
  assert.ok(a.html("mac-email-erro").includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.strictEqual(a.el("mac-email-salvar").disabled, false);
});

test("ultimos envios: quando, total, quem e destinos; recusado aparece como erro; texto de fora nao vira HTML", async () => {
  const a = carregar(ENVIOS([
    { em: "2026-12-23T12:30:00Z", total: 483, quem_nome: "Pessoa <i>Teste</i>", computador: "PC-1", destinos: ["um@exemplo.com.br"], ok: true },
    { em: "2026-12-22T21:05:00Z", total: 10, quem_nome: "Pessoa", computador: "PC-1", destinos: [], ok: false },
  ]));
  abrir(a);
  await a.esperar();
  const envios = a.html("mac-email-envios");
  assert.ok(envios.includes("23/12 09:30"));
  assert.ok(envios.includes("483 pedido(s)"));
  assert.ok(envios.includes("Pessoa &lt;i&gt;Teste&lt;/i&gt; · PC-1 · um@exemplo.com.br"));
  assert.ok(envios.includes("mac-hist-erro"));
  assert.ok(envios.includes("o serviço de e-mail recusou"));
});

test("sem envios: diz que nao tem; item sem historico nem mostra o bloco", async () => {
  const a = carregar(ENVIOS([]));
  abrir(a);
  await a.esperar();
  assert.match(a.html("mac-email-envios"), /Nenhum envio ainda/);

  const b = carregar({});
  abrir(b, Object.assign(ONHOLD(), { historico: undefined }));
  assert.ok(!b.html("macd-config").includes("Últimos envios"));
  assert.ok(!b.chamadas.some((c) => c.caminho.includes("onhold/envios")));
});

test("o que muda sozinho (atividade) nao apaga o que esta sendo digitado", () => {
  const a = carregar(ENVIOS());
  abrir(a);
  a.m.emails[0] = "digitando@exemplo";
  const antes = a.html("macd-config");
  a.ctx._macRedesenhar();
  assert.strictEqual(a.html("macd-config"), antes);
  assert.strictEqual(a.m.emails[0], "digitando@exemplo");
});

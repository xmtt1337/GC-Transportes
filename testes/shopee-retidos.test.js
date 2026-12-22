// Shopee › Item avariado (js/shopee-retidos.js): quem vê o botão Remover e a linha de quem
// mais pode remover.
//
// O que se protege: o Remover segue o pode_remover do servidor (a liberação não muda o
// cargo), o topo continua vendo pelo cargo, e só o topo recebe e vê a lista de liberados,
// com os nomes escapados.
//
// Script carregado num contexto isolado, com DOM e fetch de mentira. Dados de TESTE.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SCRIPT = fs.readFileSync(path.join(__dirname, "..", "js", "shopee-retidos.js"), "utf8");

const LINHAS = [
  { id: 1, codigo: "BRTESTE00000001", tipo: "avariado", usuario_nome: "Operador Teste", dia: "2026-12-21", data_hora_brasilia: "21/12/2026, 10:00:00" },
];

function carregar({ role = "user", resposta = {} } = {}) {
  const els = {};
  const el = (id) => els[id] || (els[id] = {
    id, style: {}, innerHTML: "", innerText: "", value: "", className: "",
    focus() {}, classList: { add() {}, remove() {}, toggle() {} },
  });
  const ctx = vm.createContext({
    console,
    API: "https://api.teste",
    token: "tk",
    window: { _gcUser: { role } },
    document: { getElementById: el, querySelectorAll: () => [] },
    mostrarTela() {},
    skMostrar() {},
    skFim(e, t) { e.innerText = t; },
    gcPoloGarantir(aoTer) {
      aoTer({ polo: "a", polo_label: "Polo A", xpt: "XPT_A" });
      return Promise.resolve({ polo: "a" });
    },
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ linhas: LINHAS, dias: [{ dia: "2026-12-21", total: 1 }], ...resposta }) }),
  });
  vm.runInContext(SCRIPT, ctx, { filename: "shopee-retidos.js" });
  return { ctx, els };
}
const esperar = () => new Promise((resolve) => setImmediate(resolve));

test("liberado pelo diretor ve o Remover, mesmo com cargo comum", async () => {
  const { ctx, els } = carregar({ role: "user", resposta: { pode_remover: true } });
  ctx.abrirShopeeAvariado();
  await esperar();
  assert.ok(els["sav-tbody"].innerHTML.includes("_savRemover(1,'BRTESTE00000001')"));
  assert.strictEqual(els["sav-th-acao"].style.display, "");
});

test("sem liberacao, cargo comum nao ve o Remover", async () => {
  const { ctx, els } = carregar({ role: "admin", resposta: { pode_remover: false } });
  ctx.abrirShopeeAvariado();
  await esperar();
  assert.ok(!els["sav-tbody"].innerHTML.includes("_savRemover("));
  assert.strictEqual(els["sav-th-acao"].style.display, "none");
});

test("topo ve quem mais pode remover, com os nomes escapados e o caminho pra mudar", async () => {
  const { ctx, els } = carregar({ role: "diretor", resposta: { pode_remover: true, quem_pode_remover: ["Ana Teste", "<b>Bruno</b>"] } });
  ctx.abrirShopeeAvariado();
  await esperar();
  const linha = els["sav-quem-remove"];
  assert.strictEqual(linha.style.display, "");
  assert.ok(linha.innerHTML.startsWith("Além do diretor, podem remover: Ana Teste, &lt;b&gt;Bruno&lt;/b&gt;."));
  assert.ok(linha.innerHTML.includes('onclick="abrirAdminUsuariosGC()">Mudar em Cadastros › Usuários<'));
  assert.ok(linha.innerHTML.includes('class="mac-link"'), "link em texto, sem botao colorido");
});

test("topo sem ninguem liberado: diz que so o diretor remove e oferece liberar", async () => {
  const { ctx, els } = carregar({ role: "dev", resposta: { pode_remover: true, quem_pode_remover: [] } });
  ctx.abrirShopeeAvariado();
  await esperar();
  assert.ok(els["sav-quem-remove"].innerHTML.startsWith("Só o diretor remove."));
  assert.ok(els["sav-quem-remove"].innerHTML.includes("Liberar outra pessoa em Cadastros › Usuários"));
});

test("quem nao e do topo nao ve a linha de liberados", async () => {
  const { ctx, els } = carregar({ role: "user", resposta: { pode_remover: true } });
  ctx.abrirShopeeAvariado();
  await esperar();
  assert.strictEqual(els["sav-quem-remove"].style.display, "none");
  assert.strictEqual(els["sav-quem-remove"].innerHTML, "");
});

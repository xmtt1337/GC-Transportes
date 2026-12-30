// Financeiro › Pagamentos com o visual sóbrio (paleta Grafite, 30/12/2026).
//
// O pedido foi "não parecer IA": nada de pílula colorida no Tipo e na Conferência, nada de
// verde/laranja vivo nos valores e no contador, botões só texto, cantos retos. A quinzena
// virou um alternador reto ao lado do mês e do ano. Aqui se trava isso pra não voltar, e
// também que o nome do entregador vira texto (nunca HTML) na tabela.
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");

/** Elemento de mentira: guarda o que escreveram nele e as classes/atributos. */
function fazerElemento(id) {
    const classes = new Set();
    const attrs = {};
    return {
        id, value: "", innerHTML: "", innerText: "", style: {},
        classList: {
            add: (c) => classes.add(c),
            remove: (c) => classes.delete(c),
            toggle: (c, on) => { (on === undefined ? !classes.has(c) : on) ? classes.add(c) : classes.delete(c); },
            contains: (c) => classes.has(c),
        },
        setAttribute: (k, v) => { attrs[k] = String(v); },
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
    };
}

function montar() {
    const elementos = new Map();
    const pegar = (id) => {
        if (!elementos.has(id)) elementos.set(id, fazerElemento(id));
        return elementos.get(id);
    };
    const ctx = {
        console, API: "https://api.teste", token: "tok",
        document: { getElementById: pegar },
        moedaJS: (n) => "R$ " + Number(n).toFixed(2).replace(".", ","),
        fetch: () => new Promise(() => {}),
        skMostrar() {}, skFim() {}, gcAlert() {}, gcConfirm() {}, mostrarTela() {},
        xmPreencherAnos() {},
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(ler("js", "financeiro-busca.js"), ctx, { filename: "financeiro-busca.js" });
    vm.runInContext(ler("js", "pagamentos.js"), ctx, { filename: "pagamentos.js" });
    return { rodar: (c) => vm.runInContext(c, ctx), elemento: pegar };
}

const LINHAS = [
    { nome: "Ana Teste - Videira", total: "R$ 100,00", total_num: 100, documento: "11122233344",
      chave_pix: "11122233344", tipo_pix: "cpf", emitiu_nf: true, status_nf: "confere",
      anexada_em: "2026-12-28T14:32:00Z", nota_id: 7, tem_pdf: true },
    { nome: "Bruno Teste - Caçador", total: "R$ 200,00", total_num: 200, antecipado: "R$ 50,00",
      antecipado_num: 50, liquido: "R$ 150,00", liquido_num: 150, documento: "12345678000190",
      chave_pix: "bruno@exemplo.com", tipo_pix: "email", emitiu_nf: true, status_nf: "diverge" },
    { nome: "Carla <img src=x onerror=alert(1)> - Fraiburgo", total: "R$ 300,00", total_num: 300,
      tipo_pix: "aleatorio", chave_pix: "chave-teste", emitiu_nf: false },
];

function renderizar() {
    const t = montar();
    t.rodar(`_pagRows = ${JSON.stringify(LINHAS)}; _pagRenderTabela();`);
    return { t, html: t.elemento("pag-tbody").innerHTML };
}

test("tipo da chave Pix sai por extenso, em texto", () => {
    const t = montar();
    const tipo = (v) => t.rodar(`_pagTipoPix(${JSON.stringify(v)})`);
    assert.strictEqual(tipo("cpf"), "CPF");
    assert.strictEqual(tipo("CNPJ"), "CNPJ");
    assert.strictEqual(tipo("email"), "E-mail");
    assert.strictEqual(tipo("telefone"), "Telefone");
    assert.strictEqual(tipo("aleatorio"), "Aleatória");
    assert.strictEqual(tipo(""), "");
    assert.strictEqual(tipo("<b>x</b>"), "&lt;b&gt;x&lt;/b&gt;", "tipo desconhecido vira texto");
});

test("tabela sem pílula, sem glifo e sem cor viva", () => {
    const { html } = renderizar();
    assert.ok(!/pag-pix-badge|adm-nf-badge|adm-nf-pdf-btn/.test(html), "voltou pílula/botão com caixa");
    assert.ok(!/style=/.test(html), "cor ou estilo solto na linha");
    assert.ok(!/✓|⚠/.test(html), "glifo na conferência");
    assert.match(html, /<td class="pag-mudo">CPF<\/td>/);
    assert.match(html, /<td class="pag-mudo">E-mail<\/td>/);
    assert.match(html, /<td>Confere<\/td>/);
    assert.match(html, /<span class="pag-erro">Diverge<\/span>/, "só a divergência tem cor (é erro)");
    assert.match(html, /<span class="pag-mudo">Não enviou<\/span>/);
    assert.match(html, /class="pag-acao"[^>]*>PDF<\/button>/, "PDF da NF é botão de texto");
});

test("valores alinhados por classe; antecipado e líquido do entregador", () => {
    const { html } = renderizar();
    assert.match(html, /<td class="pag-num pag-mudo">—<\/td>/, "sem antecipação: traço apagado");
    assert.match(html, /<td class="pag-num">R\$ 50,00<\/td>/);
    assert.match(html, /<td class="pag-num pag-liq">R\$ 150,00<\/td>/);
    assert.match(html, /<td class="pag-num pag-liq">R\$ 100,00<\/td>/, "sem líquido, repete o bruto");
});

test("chave Pix em e-mail só quebra antes do @ e do ponto", () => {
    const { html } = renderizar();
    assert.match(html, /<td class="pag-pix">bruno<wbr>@exemplo<wbr>\.com<\/td>/);
    const t = montar();
    assert.strictEqual(t.rodar(`_pagChavePix("<b>x</b>")`), "&lt;b&gt;x&lt;/b&gt;", "chave vira texto");
});

test("nome do entregador vira texto, nunca HTML", () => {
    const { html } = renderizar();
    assert.ok(!/<img/.test(html));
    assert.match(html, /Carla &lt;img src=x onerror=alert\(1\)&gt; - Fraiburgo/);
});

test("contador: rótulo e valor, sem cor e sem pontinho", () => {
    const t = montar();
    const html = t.rodar(`_pagContadorHtml(${JSON.stringify(LINHAS)})`);
    assert.ok(!/style=|·|&nbsp;/.test(html));
    assert.match(html, /<strong>3<\/strong> entregadores/);
    assert.match(html, /Bruto <strong>R\$ 600,00<\/strong>/);
    assert.match(html, /Antecipado <strong>R\$ 50,00<\/strong>/);
    assert.match(html, /Líquido <strong>R\$ 550,00<\/strong>/);
    const semAnt = t.rodar(`_pagContadorHtml(${JSON.stringify([LINHAS[0]])})`);
    assert.ok(!/Antecipado/.test(semAnt), "sem antecipação, o item some");
});

test("alternador marca a quinzena escolhida (classe e aria-pressed)", () => {
    const t = montar();
    t.rodar("selecionarQuinzenaPag(2)");
    const b1 = t.elemento("pag-btn-1q"), b2 = t.elemento("pag-btn-2q");
    assert.strictEqual(b2.classList.contains("active"), true);
    assert.strictEqual(b1.classList.contains("active"), false);
    assert.strictEqual(b2.getAttribute("aria-pressed"), "true");
    assert.strictEqual(b1.getAttribute("aria-pressed"), "false");
    t.rodar("abrirAdminPagamentos()");
    assert.strictEqual(b2.classList.contains("active"), false, "reabrir desmarca");
    assert.strictEqual(b2.getAttribute("aria-pressed"), "false");
});

test("index.html: quinzena na linha do mês, botões só texto, sem pílula arredondada", () => {
    const html = ler("index.html");
    const ini = html.indexOf('id="tela-admin-pagamentos"');
    const tela = html.slice(ini, html.indexOf("<!-- /tela-admin-pagamentos -->", ini));
    const linha = tela.slice(tela.indexOf('class="fech-period-row"'), tela.indexOf('class="fech-body"'));
    assert.match(linha, /id="pag-ano"[\s\S]*class="pag-quinzenas"[\s\S]*id="pag-busca"/, "alternador entre o ano e a busca");
    assert.match(linha, /class="pag-qz" id="pag-btn-1q"/);
    assert.match(linha, /class="pag-qz" id="pag-btn-2q"/);
    assert.ok(!/quinzena-btn|quinzena-toggle/.test(tela), "voltou o seletor arredondado de largura inteira");
    assert.ok(!/border-radius|onmouseover|<svg[^>]*polyline points="20 6 9 17 4 12"/.test(tela), "botão com caixa ou ícone");
    assert.match(tela, /id="pag-pagar-btn" class="pag-acao"/);
    assert.match(tela, /class="pag-acao" onclick="_baixarCsvPagamentos\(\)"/);
});

test("style.css: alternador reto e tela de Pagamentos sem canto arredondado", () => {
    const css = ler("style.css");
    const ini = css.indexOf("/* ===== PAGAMENTOS: visual sóbrio");
    assert.ok(ini > 0, "bloco do visual sóbrio existe");
    const bloco = css.slice(ini, css.indexOf("/* =====", ini + 10));
    for (const m of bloco.matchAll(/border-radius:\s*(\d+)px/g)) {
        assert.ok(Number(m[1]) <= 2, `canto de ${m[1]}px na tela de Pagamentos`);
    }
    assert.match(bloco, /\.pag-qz \{[^}]*border-radius: 0/);
    assert.ok(!/#22c55e|#34d399|#fb923c|#3a86ff/.test(bloco), "cor viva no bloco");
});

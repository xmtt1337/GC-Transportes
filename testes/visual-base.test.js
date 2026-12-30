// A base do sistema na paleta Grafite (30/12/2026): fundo, menu lateral, barra de cima e
// seletor de base. O pedido foi "não parecer IA": nada de degradê azulado no fundo, barra de
// cima como cartão arredondado com sombra e desfoque, nem texto azul no menu. O azul (#4493f8)
// fica só na barrinha da seleção, em botão de texto e no foco.
//
// Só lê o style.css; não precisa de navegador.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
const semComentario = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
/** Corpo da primeira regra cujo seletor é exatamente `sel` (a partir de `de`). */
function regra(sel, de = 0) {
    const limpo = semComentario(css.slice(de));
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`).exec(limpo);
    assert.ok(m, `regra ${sel} existe`);
    return m[1];
}

test("paleta Grafite nas variáveis do :root", () => {
    const raiz = regra(":root");
    assert.match(raiz, /--bg:\s*#0d1117/);
    assert.match(raiz, /--surface:\s*#161b22/);
    assert.match(raiz, /--border:\s*#21262d/);
    assert.match(raiz, /--blue:\s*#4493f8/);
    assert.match(raiz, /--text:\s*#e6edf3/);
    assert.match(raiz, /--text-muted:\s*#8b949e/);
});

test("fundo liso, sem degradê", () => {
    const corpo = regra("body");
    assert.doesNotMatch(corpo, /gradient/);
    assert.match(corpo, /background:\s*var\(--bg\)/);
});

test("barra de cima reta: sem canto, sombra nem desfoque", () => {
    const topo = regra(".topbar");
    assert.doesNotMatch(topo, /border-radius|box-shadow|backdrop-filter/);
    assert.match(topo, /border-bottom:\s*1px solid var\(--border\)/);
    assert.match(topo, /margin:\s*-20px -20px/, "vai de ponta a ponta do conteúdo");
    // A faixa do "Entrar na conta" entra antes dela no .content: a barra não sobe por cima.
    assert.match(regra(".gc-como-faixa + .topbar"), /margin-top:\s*0/);
    // No celular, a mesma barra reta acompanhando o padding de 12px.
    const celular = css.indexOf(".content { padding: 12px; }");
    assert.ok(celular > 0);
    const topoCelular = regra(".topbar", celular);
    assert.doesNotMatch(topoCelular, /border-radius|backdrop-filter/);
    assert.match(topoCelular, /margin:\s*-12px -12px/);
});

test("menu lateral: faixa cinza e barrinha azul, texto sem azul", () => {
    assert.match(regra(".sidebar"), /background:\s*#010409/);
    assert.doesNotMatch(regra(".sidebar"), /box-shadow/);
    assert.match(regra(".menu-item.active"), /inset 2px 0 0 #4493f8/);
    const aberta = regra(".sidebar.expanded .menu-item.active");
    assert.match(aberta, /background:\s*#161b22/);
    assert.doesNotMatch(aberta, /7cb4ff|58,\s*134,\s*255/);
    const tela = regra(".submenu a.active");
    assert.match(tela, /color:\s*#e6edf3/);
    assert.match(tela, /inset 2px 0 0 #4493f8/);
});

test("começo do style.css (base, menu, barra de cima, seletor de base) sem o azul antigo", () => {
    const base = semComentario(css.slice(0, css.indexOf("/* ===== MAIN ===== */")));
    assert.ok(base.length > 1000);
    assert.doesNotMatch(base, /58,\s*134,\s*255|#3a86ff|#7cb4ff|#1b263b|#0d141f|#243146/i);
});

test("seletor de base e chip do perfil com canto reto", () => {
    // O .perfil-chip do celular (só gap/padding) vem antes no arquivo: lê a regra principal.
    const chip = css.indexOf("── Username clicável");
    for (const sel of [".xm-base-lista", ".xm-base-busca", ".xm-base-item", ".perfil-chip", ".logout-btn"]) {
        const m = /border-radius:\s*(\d+)px/.exec(regra(sel, sel === ".perfil-chip" ? chip : 0));
        assert.ok(m, `${sel} tem border-radius`);
        assert.ok(Number(m[1]) <= 2, `${sel} com canto de ${m[1]}px`);
    }
    assert.doesNotMatch(regra(".perfil-chip-avatar"), /gradient/);
});

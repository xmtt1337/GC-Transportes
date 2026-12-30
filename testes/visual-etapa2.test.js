// Paleta Grafite, etapa 2 (30/12/2026): as peças repetidas do sistema todo. O pedido foi "não
// parecer IA": nada de azul-marinho nem cinza azulado, canto arredondado, degradê, brilho
// colorido, "levantar" no mouse ou pílula de situação. A quinzena é o alternador reto de
// Pagamentos, dentro da linha do mês e do ano, em todas as telas.
//
// Só lê os arquivos; não precisa de navegador.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), "utf8");
const css = ler("style.css");
const html = ler("index.html");
const semComentario = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");

// js/conferencia-padrao.js é o mesmo arquivo da extensão dos portais (tema claro): fica de fora.
const COMPARTILHADOS = new Set(["js/conferencia-padrao.js"]);
const jsDoIndex = [...html.matchAll(/src="(js\/[^"?]+\.js)/g)].map((m) => m[1]).filter((f) => !COMPARTILHADOS.has(f));

// Cores antigas: o azul de antes, os fundos azul-marinho e os cinzas azulados (Tailwind slate).
const ANTIGAS = /58,\s*134,\s*255|#3a86ff|#2a72e8|#60a5fa|#93c5fd|#8494a9|#7b98b5|#e2e8f0|#94a3b8|#cbd5e1|#f1f5f9|#717f95|#7a8599|#64748b|#0f1520|#0b0f18|#111827|#0f172a|#1b263b|rgba\(\s*27,\s*38,\s*59|rgba\(\s*11,\s*16,\s*26|rgba\(\s*14,\s*22,\s*40/i;

test("nenhuma cor antiga no style.css, no index.html nem nos scripts da tela", () => {
    assert.doesNotMatch(css, ANTIGAS, "style.css");
    assert.doesNotMatch(html, ANTIGAS, "index.html");
    for (const f of jsDoIndex) assert.doesNotMatch(ler(f), ANTIGAS, f);
});

test("o arquivo compartilhado com a extensão não foi pintado de Grafite", () => {
    // tema claro dos portais: continua com as cores dele
    assert.match(ler("js/conferencia-padrao.js"), /--xcp-texto: #1d2129/);
});

test("cantos: as variáveis gerais e toda regra do style.css ficam em 2px", () => {
    const rootM = /:root\s*\{([^}]*)\}/.exec(css);
    assert.match(rootM[1], /--radius:\s*2px/);
    assert.match(rootM[1], /--radius-sm:\s*2px/);
    // O que pode passar de 2px: círculo feito em px (largura = altura), contador vermelho de
    // mensagens (min-width = altura) e a barra de rolagem.
    const px = (corpo, prop) => { const m = new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([0-9.]+)px`).exec(corpo); return m ? +m[1] : null; };
    const arredondados = [];
    for (const m of semComentario(css).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        const sel = m[1].trim(), corpo = m[2];
        for (const r of corpo.matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}]+)/g)) {
            const nums = (r[1].match(/[0-9.]+px/g) || []).map(parseFloat);
            if (!nums.some((n) => n >= 3)) continue;
            if (/scrollbar/.test(sel)) continue;
            const w = px(corpo, "width"), h = px(corpo, "height"), mw = px(corpo, "min-width");
            if ((w != null && w === h) || (mw != null && mw === h)) continue;
            arredondados.push(`${sel.split("\n").pop()} → ${r[1].trim()}`);
        }
    }
    assert.deepStrictEqual(arredondados, []);
});

test("cantos escritos direto nas telas (HTML e JS) também em 2px", () => {
    const re = /border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([0-9.]+)px/g;
    const achados = [];
    for (const [nome, txt] of [["index.html", html], ...jsDoIndex.map((f) => [f, ler(f)])]) {
        for (const m of txt.matchAll(re)) {
            if (+m[1] < 3) continue;
            // círculo em px: largura e altura iguais logo antes, no mesmo estilo
            const antes = txt.slice(Math.max(0, m.index - 160), m.index);
            const w = /width:\s*([0-9.]+)px[^"'`]*$/.exec(antes), h = /height:\s*([0-9.]+)px[^"'`]*$/.exec(antes);
            if (w && h && w[1] === h[1]) continue;
            achados.push(`${nome}: ${m[0]}`);
        }
    }
    assert.deepStrictEqual(achados, []);
});

test("sem degradê, sem brilho colorido e sem 'levantar' no mouse", () => {
    const limpo = semComentario(css);
    assert.doesNotMatch(limpo, /linear-gradient|radial-gradient/);
    assert.doesNotMatch(limpo, /:hover[^{]*\{[^}]*translateY\(-/);
    // brilho = sombra borrada colorida ("0 0 12px verde"); anel de foco ("0 0 0 3px") pode
    assert.doesNotMatch(limpo, /box-shadow:\s*(?:[^;}]*,\s*)?0 0 [1-9]\d*px rgba\((?:68,147,248|34,197,94)/);
});

test("quinzena: alternador reto dentro da linha do mês e do ano, em todas as telas", () => {
    const toggles = [...html.matchAll(/<div class="quinzena-toggle"[^>]*>([\s\S]*?)<\/div>/g)];
    assert.ok(toggles.length >= 12, `achei ${toggles.length} seletores`);
    assert.doesNotMatch(html, /Quinzena &nbsp;\(/, "voltou o texto comprido com o período");
    for (const t of toggles) {
        assert.match(t[0], /role="group" aria-label="Quinzena"/);
        assert.match(t[1], /<button type="button" class="quinzena-btn" id="[^"]+" title="Dias 1 a 15" onclick="[^"]+\(1\)">1ª quinzena<\/button>/);
        assert.match(t[1], /<button type="button" class="quinzena-btn" id="[^"]+" title="Dia 16 até o fim do mês" onclick="[^"]+\(2\)">2ª quinzena<\/button>/);
        // dentro da .fech-period-row: o que vem antes, desde a abertura da linha, não fecha div
        const antes = html.slice(0, t.index);
        const ini = antes.lastIndexOf('<div class="fech-period-row">');
        assert.ok(ini >= 0, "tem linha do período antes");
        const meio = antes.slice(ini + 1);
        // (pode estar num grupo dentro dela, como na Conferência de NFs)
        assert.ok((meio.match(/<\/div>/g) || []).length <= (meio.match(/<div\b/g) || []).length, "está dentro da linha do período");
        assert.match(meio, /<\/select>\s*$/, "logo depois do ano");
    }
});

test("quinzena e seletores de mês e ano: retos, sem sombra, o ativo em cinza", () => {
    const limpo = semComentario(css);
    const regra = (sel) => {
        const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const m = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(limpo);
        assert.ok(m, `regra ${sel}`);
        return m[1];
    };
    const btn = regra(".quinzena-btn");
    assert.match(btn, /border-radius:\s*0/);
    assert.match(btn, /height:\s*32px/);
    assert.doesNotMatch(btn, /box-shadow|flex:\s*1/);
    assert.match(regra(".quinzena-btn.active"), /background:\s*#21262d/);
    assert.doesNotMatch(regra(".quinzena-btn.active"), /box-shadow|#4493f8/);
    assert.match(regra(".quinzena-toggle"), /display:\s*inline-flex/);
    // o modo "linha única" do Fechamento não pode mais desenhar outro seletor por cima
    assert.doesNotMatch(limpo, /\.fech-header-linha \.quinzena-toggle/);
    const sel = regra(".fech-select");
    assert.match(sel, /border-radius:\s*2px/);
    assert.match(sel, /height:\s*32px/);
    assert.match(sel, /border:\s*1px solid #30363d/);
});

test("tabela padrão no desenho de Pagamentos e pílula de situação virando texto", () => {
    const limpo = semComentario(css);
    const th = /\n\.adm-nf-table th\s*\{([^}]*)\}/.exec(limpo)[1];
    assert.match(th, /background:\s*#161b22/);
    assert.match(th, /text-transform:\s*none/);
    assert.match(/\n\.adm-nf-wrap\s*\{([^}]*)\}/.exec(limpo)[1], /border:\s*0/);
    // depois das regras de cada pílula: sem fundo nem borda, a cor fica no texto
    const ultimo = limpo.lastIndexOf(".adm-nf-badge.confere");
    assert.ok(ultimo > limpo.indexOf(".adm-nf-badge.confere {"), "a regra que tira a pílula vem por último");
    assert.match(limpo.slice(ultimo, ultimo + 200), /background:\s*none;\s*border:\s*0/);
    // a caixa de "selecione o período" virou texto apagado
    const vazio = /\n\.fechamento-empty\s*\{([^}]*)\}/.exec(limpo)[1];
    assert.match(vazio, /background:\s*none/);
    assert.match(vazio, /border:\s*0/);
});

test("no celular: mês, ano e quinzena com 44px e a quinzena ocupando o resto da linha", () => {
    // a última regra de celular do arquivo é a que vale (vem depois das antigas de 40px)
    const limpo = semComentario(css);
    const ini = limpo.lastIndexOf("@media (max-width: 680px)");
    const bloco = limpo.slice(ini, limpo.indexOf("\n}", ini));
    assert.match(bloco, /\.fech-select, #tela-admin-pagamentos \.fech-select \{[^}]*height:\s*44px;[^}]*font-size:\s*16px/);
    assert.match(bloco, /\.quinzena-toggle, \.pag-quinzenas \{[^}]*flex:\s*1 1 240px/);
    assert.match(bloco, /\.quinzena-btn, \.pag-qz \{[^}]*flex:\s*1 1 0;[^}]*height:\s*44px;[^}]*font-size:\s*15px/);
});

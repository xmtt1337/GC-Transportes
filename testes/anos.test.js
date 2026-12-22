// Listas de ano até o ANO QUE VEM (js/anos.js, 22/12/2026): em 2026 aparece 2027; virando 2027,
// aparece 2028 sozinho. E a guarda: nenhuma tela volta a montar uma lista que para no ano atual.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "anos.js"), "utf8"), ctx);
const plano = (v) => JSON.parse(JSON.stringify(v));
const DEZ_2026 = new Date(2026, 11, 22), JAN_2027 = new Date(2027, 0, 2);

test("vai do ano pedido pra trás até o ano que vem, e anda sozinho com o calendário", () => {
    assert.deepStrictEqual(plano(ctx.xmAnosDaLista(1, undefined, DEZ_2026)), [2025, 2026, 2027]);
    assert.deepStrictEqual(plano(ctx.xmAnosDaLista(2, undefined, DEZ_2026)), [2024, 2025, 2026, 2027]);
    assert.deepStrictEqual(plano(ctx.xmAnosDaLista(1, undefined, JAN_2027)), [2026, 2027, 2028], "em 2027 aparece 2028");
});

test("o ano escolhido entra mesmo fora da faixa: o seletor nunca mostra um ano e a tela outro", () => {
    assert.deepStrictEqual(plano(ctx.xmAnosDaLista(1, 2023, DEZ_2026)), [2023, 2025, 2026, 2027]);
    assert.deepStrictEqual(plano(ctx.xmAnosDaLista(1, "2026", DEZ_2026)), [2025, 2026, 2027]);
    assert.deepStrictEqual(plano(ctx.xmAnosDaLista(1, "lixo", DEZ_2026)), [2025, 2026, 2027]);
});

test("options marcam o escolhido (sem escolhido, o ano atual) e preenchem o select", () => {
    const html = ctx.xmAnosOptions(1, 2027, DEZ_2026);
    assert.strictEqual((html.match(/<option/g) || []).length, 3);
    assert.match(html, /<option value="2027" selected>2027<\/option>/);
    assert.match(ctx.xmAnosOptions(1, undefined, DEZ_2026), /<option value="2026" selected>/);
    const sel = { innerHTML: "" };
    ctx.xmPreencherAnos(sel, 1, 2026, JAN_2027);
    assert.match(sel.innerHTML, /value="2028"/);
    assert.doesNotThrow(() => ctx.xmPreencherAnos(null, 1), "sem o select na página, não quebra");
});

test("rótulo da quinzena sempre com o ano", () => {
    assert.strictEqual(ctx.xmQuinzenaRotulo(12, 2026, 2), "Q2 Dez/2026");
    assert.strictEqual(ctx.xmQuinzenaRotulo("1", "2027", "1"), "Q1 Jan/2027");
});

test("guarda: nenhuma tela monta lista de ano que para no ano atual", () => {
    const dir = path.join(__dirname, "..", "js");
    const proibidos = [
        // for (let a = anoAtual - 2; a <= anoAtual; a++)  — sem o + 1
        /for\s*\(\s*let\s+a\s*=[^;]+;\s*a\s*<=\s*(anoAtual|ano)\s*;/,
        // [h.ano - 1, h.ano] / [hoje.getFullYear() - 1, hoje.getFullYear()]
        /\[\s*(h\.ano|hoje\.getFullYear\(\))\s*-\s*1\s*,\s*(h\.ano|hoje\.getFullYear\(\))\s*\]/,
        // for (let a = ano; a >= ano - 3; a--)  — começando no ano atual
        /for\s*\(\s*let\s+a\s*=\s*(anoAtual|ano)\s*;\s*a\s*>=/,
    ];
    const achados = [];
    for (const arq of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
        const fonte = fs.readFileSync(path.join(dir, arq), "utf8");
        for (const re of proibidos) if (re.test(fonte)) achados.push(`${arq}: ${fonte.match(re)[0]}`);
    }
    assert.deepStrictEqual(achados, [], "use xmPreencherAnos / xmAnosOptions (js/anos.js)");
});

test("a página carrega js/anos.js antes das telas", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const anos = html.indexOf('src="js/anos.js'), fech = html.indexOf('src="js/fechamentos.js');
    assert.ok(anos > 0, "index.html carrega js/anos.js");
    assert.ok(anos < fech, "antes das telas");
});

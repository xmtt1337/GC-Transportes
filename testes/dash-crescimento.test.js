// Testes do gráfico "Crescimento e tendência" do Dashboard do fechamento.
//
// O erro que ninguém vê de relance: a quinzena que ainda está correndo (meia quinzena) entra na
// reta e puxa a tendência pra baixo, ou a porcentagem arredonda pra cima (99,995% vira 100%).
// É isso que os testes travam.
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const arquivo = path.join(__dirname, "..", "js", "dash-crescimento.js");
const fonte = fs.readFileSync(arquivo, "utf8") + "\n;globalThis.__dc = { dashCrescimento };";
const contexto = vm.createContext({ globalThis: undefined, Date, Math, Number });
contexto.globalThis = contexto;
vm.runInContext(fonte, contexto, { filename: "dash-crescimento.js" });
const { dashCrescimento } = contexto.__dc;

const q = (mes, quinzena, total) => ({ label: `${quinzena}Q ${mes}`, mes, quinzena, total });

test("reta exata em dados que já são uma reta, e variação sobre o anterior", () => {
    const r = dashCrescimento([q(1, 1, 100), q(1, 2, 200), q(2, 1, 300)], 2026, new Date(2026, 5, 1));
    assert.strictEqual(r.inclinacao, 100);
    assert.strictEqual(r.linhas.map(l => l.tendencia).join(","), "100,200,300");
    assert.strictEqual(r.linhas[0].varPct, null);
    assert.strictEqual(r.linhas[1].varPct, 100);
    assert.strictEqual(r.linhas[2].varPct, 50);
    assert.strictEqual(r.ultima, "1Q 2");
    assert.strictEqual(r.acima, 0);
});

test("quinzena em andamento fica fora da reta e sem variação", () => {
    // hoje = 10/03: a 1Q de março (até 15/03) ainda não terminou
    const r = dashCrescimento([q(2, 1, 100), q(2, 2, 200), q(3, 1, 40)], 2026, new Date(2026, 2, 10));
    const ult = r.linhas[2];
    assert.strictEqual(ult.completo, false);
    assert.strictEqual(ult.tendencia, null);
    assert.strictEqual(ult.varPct, null);
    assert.strictEqual(r.inclinacao, 100);
    assert.strictEqual(r.ultima, "2Q 2");
});

test("a quinzena 1 termina no dia 15 e a 2 no fim do mês", () => {
    const g = [q(2, 1, 10), q(2, 2, 20)];
    assert.strictEqual(dashCrescimento(g, 2026, new Date(2026, 1, 15)).linhas[0].completo, false);
    assert.strictEqual(dashCrescimento(g, 2026, new Date(2026, 1, 16)).linhas[0].completo, true);
    assert.strictEqual(dashCrescimento(g, 2026, new Date(2026, 1, 28)).linhas[1].completo, false);
    assert.strictEqual(dashCrescimento(g, 2026, new Date(2026, 2, 1)).linhas[1].completo, true);
});

test("por mês (quinzena 0): o mês corrente fica de fora", () => {
    const m = (mes, total) => ({ label: "M" + mes, mes, quinzena: 0, total });
    const r = dashCrescimento([m(10, 300), m(11, 360), m(12, 200)], 2026, new Date(2026, 11, 16));
    assert.strictEqual(r.linhas[2].completo, false);
    assert.strictEqual(r.linhas[1].varPct, 20);
    assert.strictEqual(r.inclinacao, 60);
    assert.strictEqual(r.acima, 0);
});

test("porcentagem com 2 casas cortando o resto, nunca arredondando pra cima", () => {
    // 3 → 2 = -33,333...% ; 10000 → 19999 = +99,99%
    const r = dashCrescimento([q(1, 1, 3), q(1, 2, 2)], 2026, new Date(2026, 5, 1));
    assert.strictEqual(r.linhas[1].varPct, -33.33);
    const r2 = dashCrescimento([q(1, 1, 10000), q(1, 2, 19999)], 2026, new Date(2026, 5, 1));
    assert.strictEqual(r2.linhas[1].varPct, 99.99);
});

test("período faltando no meio: a reta usa a posição no ano, não a ordem da lista", () => {
    // falta a 2Q de janeiro: 1Q jan (pos 1) = 100, 1Q fev (pos 3) = 300 → 100 por quinzena
    const r = dashCrescimento([q(1, 1, 100), q(2, 1, 300)], 2026, new Date(2026, 5, 1));
    assert.strictEqual(r.inclinacao, 100);
});

test("menos de dois períodos terminados: sem reta", () => {
    const r = dashCrescimento([q(6, 1, 100)], 2026, new Date(2026, 5, 20));
    assert.strictEqual(r.ultima, null);
    assert.strictEqual(r.linhas[0].tendencia, null);
    assert.strictEqual(dashCrescimento(null, 2026, new Date()).linhas.length, 0);
});

test("acima/abaixo da reta na última que terminou", () => {
    const r = dashCrescimento([q(1, 1, 100), q(1, 2, 100), q(2, 1, 400)], 2026, new Date(2026, 5, 1));
    // reta: média 200, inclinação 150 → 50, 200, 350; a última (400) ficou 50 acima
    assert.strictEqual(r.acima, 50);
    // 100, 400, 100: reta parada em 200 → a última (100) ficou 100 abaixo
    const r2 = dashCrescimento([q(1, 1, 100), q(1, 2, 400), q(2, 1, 100)], 2026, new Date(2026, 5, 1));
    assert.strictEqual(r2.inclinacao, 0);
    assert.strictEqual(r2.acima, -100);
});

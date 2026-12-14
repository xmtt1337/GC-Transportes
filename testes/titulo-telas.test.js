// O cabeçalho (#titulo-pagina) só muda quando a tela tem entrada em _TELA_TITULOS (nav.js).
// Tela sem entrada herda o nome da anterior: a Conferência dos entregadores, aberta depois de
// Atribuições, aparecia como "Shopee — Atribuições".

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const nav = fs.readFileSync(path.join(__dirname, "..", "js", "nav.js"), "utf8");

function titulos() {
    const m = nav.match(/const _TELA_TITULOS = (\{[\s\S]*?\n\});/);
    assert.ok(m, "achei _TELA_TITULOS");
    return vm.runInNewContext("(" + m[1] + ")");
}

/** O pedaço de mostrarTela que troca o cabeçalho, rodado com um DOM mínimo. */
function abrir(id, tituloAntes) {
    const corpo = nav.slice(nav.indexOf("function mostrarTela"), nav.indexOf("// Recolhe a sidebar", nav.indexOf("function mostrarTela")));
    const cab = { innerText: tituloAntes };
    const tela = { classList: { add() {}, remove() {} } };
    const document = {
        querySelectorAll: () => [],
        getElementById: x => (x === "titulo-pagina" ? cab : tela),
    };
    vm.runInNewContext(corpo + "}\nmostrarTela(ID);", { document, _TELA_TITULOS: titulos(), ID: id });
    return cab.innerText;
}

test("telas da operação Shopee têm título próprio", () => {
    const t = titulos();
    for (const id of ["tela-shopee-receber", "tela-painel-alimentar", "tela-shopee-romaneiro", "tela-shopee-at",
        "tela-shopee-linehaul", "tela-shopee-atribuicoes", "tela-shopee-conf-entregadores", "tela-macros"]) {
        assert.ok(typeof t[id] === "string" && t[id].trim(), id);
    }
});

test("abrir a Conferência dos entregadores depois de Atribuições troca o cabeçalho", () => {
    assert.strictEqual(abrir("tela-shopee-conf-entregadores", "Shopee — Atribuições"), "Conferência dos entregadores");
});

test("abrir Macros não deixa o nome da tela anterior", () => {
    assert.strictEqual(abrir("tela-macros", "Shopee — Atribuições"), "Macros");
});

/**
 * A tela inicial (index.html, #tela-home) não tem marca d'água: a logo de cada empresa já sai
 * no alto da barra lateral (js/bases.js). Uma imagem fixa no fundo fazia toda transportadora
 * cliente ver a logo da GC; depois o XM ficou ali e o dono do sistema pediu para tirar.
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

test("index.html: o Início não tem marca d'água no fundo", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const inicio = html.indexOf('id="tela-home"');
    assert.ok(inicio !== -1, "não achou a tela inicial");
    const home = html.slice(inicio, html.indexOf('<div class="home-container">', inicio));
    assert.ok(!/<img\b/.test(home), "voltou uma imagem no fundo do Início");
    assert.ok(!html.includes("logo-central"), "sobrou a marca d'água no index.html");
    assert.ok(!html.includes("img/logosf.png"), "sobrou a logo da GC no index.html");

    const css = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
    assert.ok(!css.includes(".logo-central"), "sobrou o CSS da marca d'água");
});

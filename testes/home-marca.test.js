/**
 * A marca d'água da tela inicial (index.html, #tela-home) é a do sistema (XM), a mesma pra
 * toda empresa. A logo de cada empresa já sai no alto da barra lateral (js/bases.js); uma
 * imagem fixa aqui faria toda transportadora cliente ver a logo da GC no fundo do Início.
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

test("index.html: a marca d'água do Início é a do XM, não a logo fixa da GC", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const inicio = html.indexOf('id="tela-home"');
    assert.ok(inicio !== -1, "não achou a tela inicial");
    const home = html.slice(inicio, html.indexOf('<div class="home-container">', inicio));
    assert.match(home, /<img src="img\/favicon-xm-branco\.png" class="logo-central" alt="">/);
    assert.ok(!html.includes("img/logosf.png"), "sobrou a logo da GC no index.html");
});

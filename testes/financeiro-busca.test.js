// Testes da busca por entregador e da data do anexo da NF (Financeiro: Conferência NF,
// Antecipações e Pagamentos).
//
// As três telas listam a quinzena inteira (centenas de nomes "Nome Completo - Cidade") e
// quem procura digita só o que lembra: o primeiro nome, o sobrenome, a cidade sem cedilha.
// Se a busca falhar, a pessoa conclui que o entregador não está no fechamento.
//
// A fixture é sintética. Nenhum nome real entra em teste.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// ── carrega o arquivo do navegador num contexto isolado (só declara funções no topo)
const arquivo = path.join(__dirname, "..", "js", "financeiro-busca.js");
const fonte = fs.readFileSync(arquivo, "utf8") +
    "\n;globalThis.__fin = { finFiltrarPorEntregador, finTermoBusca, finAnexadaEm, finAnexadaEmHtml, finLinhaSemResultado };";

const contexto = vm.createContext({ globalThis: undefined, console });
contexto.globalThis = contexto;
vm.runInContext(fonte, contexto, { filename: "financeiro-busca.js" });
const api = contexto.__fin;

/** Linhas no formato da Conferência NF / Pagamentos (campo `nome`). */
function linhas() {
    return [
        { nome: "Ana Teste da Silva - Videira" },
        { nome: "Bruno Teste Souza - Caçador" },
        { nome: "Carla Teste Lima - Fraiburgo" },
        { nome: "Diego Teste Gavazzo - Caçador" },
    ];
}

const porNome = (l) => l.nome;
const nomes = (r) => r.map(porNome);

test("busca vazia devolve a quinzena inteira", () => {
    assert.strictEqual(api.finFiltrarPorEntregador(linhas(), "", porNome).length, 4);
    assert.strictEqual(api.finFiltrarPorEntregador(linhas(), "   ", porNome).length, 4);
    assert.strictEqual(api.finFiltrarPorEntregador(linhas(), null, porNome).length, 4);
});

test("acha por pedaço do nome, em qualquer posição", () => {
    assert.deepStrictEqual(nomes(api.finFiltrarPorEntregador(linhas(), "gavazzo", porNome)),
        ["Diego Teste Gavazzo - Caçador"]);
    assert.deepStrictEqual(nomes(api.finFiltrarPorEntregador(linhas(), "SOU", porNome)),
        ["Bruno Teste Souza - Caçador"]);
});

test("ignora acento dos dois lados", () => {
    assert.strictEqual(api.finFiltrarPorEntregador(linhas(), "cacador", porNome).length, 2);
    assert.strictEqual(api.finFiltrarPorEntregador(linhas(), "Caçador", porNome).length, 2);
});

test("várias palavras: todas têm que estar no nome, fora de ordem também", () => {
    assert.deepStrictEqual(nomes(api.finFiltrarPorEntregador(linhas(), "cacador bruno", porNome)),
        ["Bruno Teste Souza - Caçador"]);
    assert.strictEqual(api.finFiltrarPorEntregador(linhas(), "ana fraiburgo", porNome).length, 0);
});

test("lê o nome pelo campo de cada tela (Antecipações usa usuario_nome)", () => {
    const ant = [{ usuario_nome: "Eva Teste Moreira - Videira" }, { usuario_nome: null }];
    assert.strictEqual(api.finFiltrarPorEntregador(ant, "moreira", (r) => r.usuario_nome).length, 1);
    assert.strictEqual(api.finFiltrarPorEntregador(null, "moreira", porNome).length, 0);
});

test("não mexe na lista original", () => {
    const l = linhas();
    const r = api.finFiltrarPorEntregador(l, "", porNome);
    r.pop();
    assert.strictEqual(l.length, 4);
});

test("sem a caixa na página, a busca fica vazia", () => {
    assert.strictEqual(api.finTermoBusca("pag-busca"), "");
});

test("data do anexo sai em dia/mês/ano e hora:minuto, no horário de quem olha", () => {
    // Montada no horário local: o teste passa em qualquer fuso da máquina.
    const iso = new Date(2026, 11, 5, 9, 7).toISOString();
    assert.deepStrictEqual({ ...api.finAnexadaEm(iso) }, { data: "05/12/2026", hora: "09:07" });
    assert.match(api.finAnexadaEmHtml(iso), /05\/12\/2026<span class="fin-anexada-hora">09:07<\/span>/);
});

test("sem nota (ou data ilegível) mostra traço", () => {
    assert.strictEqual(api.finAnexadaEm(null), null);
    assert.strictEqual(api.finAnexadaEm("TESTE"), null);
    assert.match(api.finAnexadaEmHtml(null), /pag-sem-cad">—</);
});

test("linha de 'ninguém encontrado' ocupa a tabela inteira", () => {
    assert.match(api.finLinhaSemResultado(10), /colspan="10"/);
    assert.match(api.finLinhaSemResultado(10), /Nenhum entregador encontrado com esse nome/);
    assert.match(api.finLinhaSemResultado(8, "Nenhum entregador pendente nesta quinzena."), /pendente nesta quinzena/);
});

// ── a página liga tudo: caixa de busca e coluna "Anexada em" nas telas, script antes das telas
test("index.html tem a busca nas três telas e a coluna nas duas de NF", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const tela = (id) => {
        const ini = html.indexOf(`id="${id}"`);
        assert.ok(ini > 0, `tela ${id} existe`);
        return html.slice(ini, html.indexOf("</table>", ini));
    };
    assert.match(tela("tela-conf-nfs"), /id="conf-nf-busca"[^>]*oninput="_confNFAplicarFiltros\(\)"/);
    assert.match(tela("tela-admin-pagamentos"), /id="pag-busca"[^>]*oninput="_pagRenderTabela\(\)"/);
    assert.match(tela("tela-admin-antecipacoes"), /id="adm-ant-busca"[^>]*oninput="_admAntAplicarBusca\(\)"/);
    assert.match(tela("tela-conf-nfs"), /<th>Anexada em<\/th>/);
    assert.match(tela("tela-admin-pagamentos"), /<th>Anexada em<\/th>/);

    const posScript = (nome) => html.indexOf(`<script src="js/${nome}.js?v=`);
    assert.ok(posScript("financeiro-busca") > 0, "financeiro-busca.js carregado");
    assert.ok(posScript("financeiro-busca") < posScript("conf-nf"), "antes da Conferência NF");
});

test("Conferência NF e Pagamentos põem a data na mesma posição do cabeçalho", () => {
    // Coluna a mais no <td> sem o <th> (ou o contrário) desalinha a tabela inteira.
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const ths = (id) => {
        const ini = html.indexOf(`id="${id}"`);
        const cab = html.slice(html.indexOf("<thead>", ini), html.indexOf("</thead>", ini));
        return (cab.match(/<th>/g) || []).length;
    };
    const tds = (arq, fn) => {
        const js = fs.readFileSync(path.join(__dirname, "..", "js", arq), "utf8");
        const ini = js.indexOf(`function ${fn}`);
        const corpo = js.slice(ini, js.indexOf("\n}\n", ini));
        const linha = corpo.slice(corpo.lastIndexOf("return `<tr>"));
        return (linha.match(/<td[ >]/g) || []).length;
    };
    assert.strictEqual(ths("tela-conf-nfs"), tds("conf-nf.js", "_confNFRenderizarPagina"));
    assert.strictEqual(ths("tela-admin-pagamentos"), tds("pagamentos.js", "_pagRenderTabela"));
});

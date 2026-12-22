// Fechamento › Pacotes desconsiderados (todas as quinzenas): filtro, opções e o botão de cada linha.
//
// O que se protege: a linha manda pra rota da quinzena DELA (mês, ano, quinzena e transportadora
// certos), cada tipo com a ação certa (colado = tirar; automático = contar mesmo assim; voltou a
// contar = desconsiderar de novo), o aviso de quinzena paga, e o que voltou a contar fica escondido
// até marcar.
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "fechamento-desconsiderados.js"), "utf8")
    + "\n;globalThis.__pdg = { _pdgFiltrar, _pdgOpcoes, _pdgAcao };";
const contexto = vm.createContext({ API: "https://api.teste" });
contexto.globalThis = contexto;
vm.runInContext(fonte, contexto, { filename: "fechamento-desconsiderados.js" });
const { _pdgFiltrar, _pdgOpcoes, _pdgAcao } = contexto.__pdg;

const base = { mes: 12, ano: 2026, quinzena: 1, quinzena_label: "Q1 Dez/2026", paga: false };
const LINHAS = [
    { ...base, tipo: "Onhold", transportadora: "Shopee Caçador", transportadora_chave: "shopee_cfc", codigo: "BR0000000000001",
      entregador: "Fulano Teste", motivo_chave: "onhold_manual", motivo: "Código colado", acao: "tirar", contando: false },
    { ...base, tipo: "Onhold", transportadora: "Shopee Videira", transportadora_chave: "shopee_via", codigo: "BR0000000000002",
      entregador: "Beltrano Teste", motivo_chave: "office_closed", motivo: "Office closed no sábado/domingo", acao: "contar", contando: false },
    { mes: 11, ano: 2026, quinzena: 1, quinzena_label: "Q1 Nov/2026", paga: true, tipo: "Onhold", transportadora: "Shopee Caçador",
      transportadora_chave: "shopee_cfc", codigo: "BR0000000000003", entregador: "Fulano Teste", motivo_chave: "faltante", motivo: "Pacote faltante",
      acao: "desconsiderar", contando: true },
    { ...base, tipo: "Pedido", transportadora: "Imile", transportadora_chave: "imile", codigo: "IM0001", entregador: "Ciclano Teste",
      motivo_chave: "pedido_manual", motivo: "Pedido colado", acao: "tirar", contando: false },
    { ...base, tipo: "Entregador", transportadora: "Todas", codigo: null, entregador: "Ciclano Teste", motivo_chave: "prazo", acao: null, contando: false },
];

test("filtro: sem marcar, o que voltou a contar fica de fora; busca por código ou entregador sem acento", () => {
    const f = { qz: "", motivo: "", transp: "", busca: "", contando: false };
    assert.deepStrictEqual(_pdgFiltrar(LINHAS, f).map(l => l.codigo), ["BR0000000000001", "BR0000000000002", "IM0001", null]);
    assert.strictEqual(_pdgFiltrar(LINHAS, { ...f, contando: true }).length, 5);
    assert.deepStrictEqual(_pdgFiltrar(LINHAS, { ...f, qz: "2026-12-1", motivo: "office_closed" }).map(l => l.codigo), ["BR0000000000002"]);
    assert.deepStrictEqual(_pdgFiltrar(LINHAS, { ...f, busca: "beltrano" }).map(l => l.codigo), ["BR0000000000002"]);
    assert.deepStrictEqual(_pdgFiltrar(LINHAS, { ...f, busca: "im00", transp: "Imile" }).map(l => l.codigo), ["IM0001"]);
});

test("opções: transportadoras sem repetir e em ordem", () => {
    const o = _pdgOpcoes({ linhas: LINHAS, quinzenas: [{ label: "Q1 Dez/2026" }], resumo: [{ chave: "office_closed" }] });
    assert.deepStrictEqual([...o.transportadoras], ["Imile", "Shopee Caçador", "Shopee Videira", "Todas"]);
    assert.strictEqual(o.quinzenas.length, 1);
});

test("ação: cada linha vai pra rota da quinzena dela, com a ação do tipo", () => {
    const api = "https://api.teste/f";
    const tirar = _pdgAcao(LINHAS[0], api);
    assert.deepStrictEqual([tirar.metodo, tirar.rotulo, tirar.corpo],
        ["DELETE", "Tirar", null]);
    assert.strictEqual(tirar.url, `${api}/onholds-ignorar?mes=12&ano=2026&quinzena=1&transportadora=shopee_cfc&codigo=BR0000000000001`);

    const contar = _pdgAcao(LINHAS[1], api);
    assert.deepStrictEqual([contar.metodo, contar.url, contar.rotulo], ["POST", `${api}/onholds-contar`, "Contar mesmo assim"]);
    assert.deepStrictEqual({ ...contar.corpo }, { mes: 12, ano: 2026, quinzena: 1, transportadora: "shopee_via", codigo: "BR0000000000002" });

    const denovo = _pdgAcao(LINHAS[2], api);
    assert.deepStrictEqual([denovo.metodo, denovo.rotulo], ["DELETE", "Desconsiderar de novo"]);
    assert.match(denovo.url, /onholds-contar\?mes=11&ano=2026&quinzena=1&transportadora=shopee_cfc/);
    assert.match(denovo.pergunta, /já foi paga/);
    assert.doesNotMatch(contar.pergunta, /paga/);

    const pedido = _pdgAcao(LINHAS[3], api);
    assert.match(pedido.url, /\/pacotes-ignorar\?mes=12&ano=2026&quinzena=1&transportadora=imile&codigo=IM0001$/);
    assert.match(pedido.pergunta, /O pedido volta a contar/);

    assert.strictEqual(_pdgAcao(LINHAS[4], api), null, "prazo do entregador: só pra ver");
});

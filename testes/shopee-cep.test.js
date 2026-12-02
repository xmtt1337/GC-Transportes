// Testes da tela Shopee › CEP dos pedidos (js/shopee-cep.js): ler o Romaneio e o export de
// pedidos, achar o CEP de cada código e devolver o export com Zipcode Name / Postal Code.
// Desde 02/12/2026 o export do SPX vem sem essas colunas; o Fechamento depende delas.
//
// Script carregado sozinho num contexto isolado. Códigos, CEPs e nomes de TESTE (só os nomes
// de coluna imitam os arquivos reais da Shopee).

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "shopee-cep.js"), "utf8");

function carregar() {
  const ctx = vm.createContext({ console, TextDecoder });
  vm.runInContext(fonte + `;globalThis.__s = {
    cepUnico: _scepCepUnico, comTraco: _scepCepComTraco, lerCsv: _scepLerCsv, escreverCsv: _scepEscreverCsv,
    classificar: _scepClassificar, cepsDe: _scepCepsDe, codigosDaColuna: _scepCodigosDaColuna,
    codigosDoTexto: _scepCodigosDoTexto, cepsLocais: _scepCepsLocais, completar: _scepCompletarGrid,
    relatorio: _scepRelatorio, texto: _scepTexto,
  };`, ctx, { filename: "shopee-cep.js" });
  return ctx.__s;
}
const S = carregar();
const json = (v) => JSON.parse(JSON.stringify(v)); // tira o "realm" do vm pro deepStrictEqual

// Cabeçalhos como os arquivos de verdade; o conteúdo é inventado.
const ROMANEIO = "﻿ATs,ROTA,SEQ,PARADA,NÚMERO DO PEDIDO,ENDEREÇO COMPLETO,BAIRRO,CIDADE,CEP,TOTAL DE PEDIDOS\n"
  + "AT0000000001,,,,,,,,,2\n"
  + "AT0000000001,,1,1,BR0000000000001A,\"Rua Teste, 10\",Centro,Cidade Teste,89000-001,2\n"
  + "AT0000000001,,2,2,BR0000000000002,Rua Teste 20,Centro,Cidade Teste,89000-002,2\n";
const PEDIDOS = "﻿Order ID,SLS Tracking Number,Driver Name,Delivered Time,Status\n"
  + "BR0000000000001A,BR0000000000001A,Motorista Teste,01-12-2026 08:45,Delivered\n"
  + "BR0000000000002,BR0000000000002,\"Teste, Motorista\",01-12-2026 09:10,Delivered\n"
  + "BR0000000000003,BR0000000000003,Motorista Teste,01-12-2026 10:00,Delivered\n";

test("cepUnico: um CEP só; a lista de CEPs do Exportar AT não vale", () => {
  assert.strictEqual(S.cepUnico("89000-001"), "89000001");
  assert.strictEqual(S.cepUnico("1234567"), "01234567");
  assert.strictEqual(S.cepUnico("89000001, 89000002"), "");
  assert.strictEqual(S.cepUnico(""), "");
  assert.strictEqual(S.cepUnico("abc"), "");
  assert.strictEqual(S.comTraco("89000001"), "89000-001");
});

test("lerCsv: BOM, vírgula dentro de aspas, fim de linha; escreverCsv devolve igual", () => {
  const r = S.lerCsv(PEDIDOS);
  assert.strictEqual(r.sep, ",");
  assert.strictEqual(r.eol, "\n");
  assert.strictEqual(r.bom, true);
  assert.strictEqual(r.linhas.length, 4);
  assert.strictEqual(r.linhas[2][2], "Teste, Motorista");
  assert.strictEqual(S.escreverCsv(r.linhas, r.sep, r.eol, r.bom), PEDIDOS);

  const pv = S.lerCsv("a;b\r\n\"x\"\"y\";2\r\n");
  assert.strictEqual(pv.sep, ";");
  assert.strictEqual(pv.eol, "\r\n");
  assert.deepStrictEqual(json(pv.linhas), [["a", "b"], ['x"y', "2"]]);
});

test("texto: o BOM do arquivo fica (o export volta igual); Windows-1252 também lê", () => {
  const bytes = new Uint8Array(Buffer.from(PEDIDOS, "utf8"));
  const r = S.lerCsv(S.texto(bytes));
  assert.strictEqual(r.bom, true);
  assert.strictEqual(S.escreverCsv(r.linhas, r.sep, r.eol, r.bom), PEDIDOS);
  assert.strictEqual(S.texto(new Uint8Array([0x4e, 0xda, 0x4d])), "NÚM"); // latin-1, não é UTF-8
});

test("classificar: Romaneio, Exportar AT, export de pedidos e lista de códigos", () => {
  const rom = S.classificar(S.lerCsv(ROMANEIO).linhas);
  assert.deepStrictEqual(json(rom), { tipo: "romaneio", cab: 0, col: 4, colCep: 8 });

  const at = S.classificar([["Task ID", "Station name", "SPX tracking num", "Zipcode"], ["AT1", "XPT_TESTE", "BR0000000000001", "89000001"]]);
  assert.strictEqual(at.tipo, "at");

  const ped = S.classificar(S.lerCsv(PEDIDOS).linhas);
  assert.deepStrictEqual(json(ped), { tipo: "pedidos", cab: 0, col: 0 });

  assert.strictEqual(S.classificar([["qualquer"], ["BR0000000000009"]]).tipo, "codigos");
  assert.strictEqual(S.classificar([["a", "b"], ["1", "2"]]), null);
});

test("cepsDe: Romaneio vira código → CEP; linha da AT sem pedido fica de fora", () => {
  const g = S.lerCsv(ROMANEIO).linhas;
  const m = S.cepsDe(g, S.classificar(g));
  assert.deepStrictEqual(Object.fromEntries(m), { BR0000000000001A: "89000001", BR0000000000002: "89000002" });

  const at = [["SPX tracking num", "Zipcode"], ["BR0000000000005", "89000005"], ["BR0000000000006", "89000006, 89000007"]];
  assert.deepStrictEqual(Object.fromEntries(S.cepsDe(at, { cab: 0, col: 0, colCep: 1 })), { BR0000000000005: "89000005" });
});

test("códigos: da coluna do export, do texto colado (sem repetir)", () => {
  const g = S.lerCsv(PEDIDOS).linhas;
  assert.deepStrictEqual(json(S.codigosDaColuna(g, { cab: 0, col: 0 })), ["BR0000000000001A", "BR0000000000002", "BR0000000000003"]);
  assert.deepStrictEqual(json(S.codigosDoTexto("br0000000000001a\nBR0000000000002, BR0000000000002 BRASIL")),
    ["BR0000000000001A", "BR0000000000002"]);
});

test("cepsLocais: o primeiro arquivo que tiver o código vence", () => {
  const fontes = [
    { ceps: new Map([["BR0000000000001", "89000001"]]) },
    { ceps: new Map([["BR0000000000001", "89999999"], ["BR0000000000002", "89000002"]]) },
  ];
  const m = S.cepsLocais(["BR0000000000001", "BR0000000000002", "BR0000000000003"], fontes);
  assert.deepStrictEqual(Object.fromEntries(m), { BR0000000000001: "89000001", BR0000000000002: "89000002" });
});

test("completar: export sem CEP ganha Zipcode Name e Postal Code no fim; o resto fica igual", () => {
  const r = S.lerCsv(PEDIDOS);
  const mapa = new Map([["BR0000000000001A", "89000001"], ["BR0000000000002", "89000002"]]);
  const c = S.completar(r.linhas, { cab: 0, col: 0 }, mapa);
  assert.strictEqual(c.preenchidos, 2);
  assert.strictEqual(S.escreverCsv(c.grid, r.sep, r.eol, r.bom),
    "﻿Order ID,SLS Tracking Number,Driver Name,Delivered Time,Status,Zipcode Name,Postal Code\n"
    + "BR0000000000001A,BR0000000000001A,Motorista Teste,01-12-2026 08:45,Delivered,89000001,89000-001\n"
    + "BR0000000000002,BR0000000000002,\"Teste, Motorista\",01-12-2026 09:10,Delivered,89000002,89000-002\n"
    + "BR0000000000003,BR0000000000003,Motorista Teste,01-12-2026 10:00,Delivered,,\n");
  // a grade original não muda (dá pra baixar de novo)
  assert.strictEqual(r.linhas[0].length, 5);
});

test("completar: export antigo que já tem as colunas só preenche o que está vazio", () => {
  const g = [["Order ID", "Zipcode Name", "Postal Code"], ["BR0000000000001", "", ""], ["BR0000000000002", "89000222", "89000-222"]];
  const c = S.completar(g, { cab: 0, col: 0 }, new Map([["BR0000000000001", "89000001"], ["BR0000000000002", "89000002"]]));
  assert.deepStrictEqual(json(c.grid), [["Order ID", "Zipcode Name", "Postal Code"], ["BR0000000000001", "89000001", "89000-001"], ["BR0000000000002", "89000222", "89000-222"]]);
  assert.strictEqual(c.preenchidos, 1);
  assert.strictEqual(c.iZip, 1);
  assert.strictEqual(c.iPostal, 2);
});

test("relatório: CODIGO;CEP com todos os códigos, sem CEP fica vazio", () => {
  assert.strictEqual(S.relatorio(["BR0000000000001", "BR0000000000002"], new Map([["BR0000000000001", "89000001"]])),
    "﻿CODIGO;CEP\r\nBR0000000000001;89000-001\r\nBR0000000000002;\r\n");
});

// Testes de js/cestas-regras.js — a parte da página de entregas de cestas que não depende de
// tela. O que se protege:
//   - planilha com título em cima ("Relação de cestas") acha a linha dos títulos certa;
//   - as colunas de costume caem no campo certo, e cada coluna serve um campo só;
//   - linha em branco ou de total não vira entrega;
//   - "mesmo endereço" junta a casa com cestas de duas pessoas, e não junta ruas diferentes;
//   - porcentagem com duas casas, que só dá 100,00% quando acabou mesmo;
//   - o relatório leva a linha inteira da planilha + a baixa, e marca a baixa sem localização;
//   - planilha com uma aba por cidade junta tudo, com o nome da aba numa coluna;
//   - CEP que o Excel guardou como número volta com o zero da frente.
//
// Script carregado sozinho num contexto isolado. Pessoas e endereços inventados (TESTE).

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "cestas-regras.js"), "utf8");

const ACESSOR = `
;globalThis.__c = {
  CAMPOS: CST_CAMPOS,
  acharCabecalho: cstAcharCabecalho,
  colunas: cstColunas,
  sugerir: cstSugerirMapeamento,
  montar: cstMontarLinhas,
  endereco: cstEndereco,
  chaveEndereco: cstChaveEndereco,
  porcentagem: cstPorcentagem,
  filtrar: cstFiltrar,
  grupos: cstGruposEndereco,
  valores: cstValores,
  relatorio: cstLinhasRelatorio,
  linkEndereco: cstLinkEndereco,
  guardarListaLocal: cstGuardarListaLocal,
  juntarAbas: cstJuntarAbas,
};`;

function carregar() {
  const ctx = vm.createContext({ console });
  vm.runInContext(fonte + ACESSOR, ctx);
  return ctx.__c;
}

// Objeto do vm tem outro protótipo: compara pelo JSON.
const igual = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));

const PLANILHA = [
  ["Relação de cestas TESTE", "", "", "", "", "", ""],
  ["", "", "", "", "", "", ""],
  ["Matrícula", "Nome do Colaborador", "CPF", "Endereço", "Nº", "Bairro", "Cidade", "Motorista"],
  ["001", "Fulano TESTE", "000.000.000-00", "Rua das Flores", "10", "Centro", "Caçador", "Motorista A"],
  ["002", "Ciclana TESTE", "000.000.000-01", "Rua das Flores", "10", "Centro", "Caçador", "Motorista A"],
  ["", "", "", "", "", "", "", ""],
  ["003", "Beltrano TESTE", "000.000.000-02", "Av. Brasil", "200", "Bom Jesus", "Videira", "Motorista B"],
  ["", "TOTAL", "", "", "", "", "", ""],
];

test("acha a linha dos títulos mesmo com título e linha vazia em cima", () => {
  const c = carregar();
  assert.strictEqual(c.acharCabecalho(PLANILHA), 2);
});

test("colunas de costume caem no campo certo", () => {
  const c = carregar();
  const mapa = c.sugerir(c.colunas(PLANILHA[2]));
  assert.deepStrictEqual({ ...mapa }, { nome: 1, endereco: 3, numero: 4, bairro: 5, cidade: 6, documento: 2, motorista: 7, codigo: 0 });
});

test("cada coluna serve um campo só", () => {
  const c = carregar();
  // "Endereço Completo" casa com endereço; "Nome" não pode virar também o código.
  const mapa = c.sugerir(c.colunas(["Nome", "Endereço Completo", "Cidade"]));
  const usados = Object.values(mapa);
  assert.strictEqual(new Set(usados).size, usados.length);
  assert.strictEqual(mapa.nome, 0);
  assert.strictEqual(mapa.endereco, 1);
});

test("coluna sem título vira 'Coluna N' e repetida ganha número", () => {
  const c = carregar();
  igual(c.colunas(["Nome", "", "Nome"]), ["Nome", "Coluna 2", "Nome (2)"]);
});

test("monta as linhas: linha vazia e a de TOTAL no pé saem; a linha inteira vai junto em dados", () => {
  const c = carregar();
  const mapa = c.sugerir(c.colunas(PLANILHA[2]));
  const r = c.montar(PLANILHA, 2, mapa);
  assert.strictEqual(r.linhas.length, 3);
  igual(r.linhas[0].campos, { nome: "Fulano TESTE", endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Caçador", documento: "000.000.000-00", motorista: "Motorista A", codigo: "001" });
  assert.strictEqual(r.linhas[0].dados["Nome do Colaborador"], "Fulano TESTE");
});

test("endereço não repete o número que já está na rua", () => {
  const c = carregar();
  assert.strictEqual(c.endereco({ endereco: "Rua A", numero: "10", complemento: "Apto 2" }), "Rua A, 10 - Apto 2");
  assert.strictEqual(c.endereco({ endereco: "Rua A, 10", numero: "10" }), "Rua A, 10");
  assert.strictEqual(c.endereco({ endereco: "Rua A, 100", numero: "10" }), "Rua A, 100, 10");
});

test("mesmo endereço junta a casa, ignora acento e caixa, e não junta rua diferente", () => {
  const c = carregar();
  const entregas = [
    { id: 1, campos: { endereco: "Rua das Flores", numero: "10", cidade: "Caçador" } },
    { id: 2, campos: { endereco: "RUA DAS FLORES", numero: "10", cidade: "Cacador" } },
    { id: 3, campos: { endereco: "Rua das Flores", numero: "12", cidade: "Caçador" } },
    { id: 4, campos: { nome: "Sem endereço TESTE" } },
  ];
  const g = c.grupos(entregas);
  igual(Object.values(g), [[1, 2]]);
  assert.strictEqual(c.chaveEndereco({ nome: "x" }), null);
});

test("porcentagem com duas casas e 100,00% só quando acabou", () => {
  const c = carregar();
  assert.strictEqual(c.porcentagem(0, 0), "0,00%");
  assert.strictEqual(c.porcentagem(1, 3), "33,33%");
  assert.strictEqual(c.porcentagem(9999, 10000), "99,99%");
  assert.strictEqual(c.porcentagem(4, 4), "100,00%");
});

test("filtro: situação, motorista, cidade e busca (inclusive pelo recebedor)", () => {
  const c = carregar();
  const entregas = [
    { id: 1, campos: { nome: "Fulano TESTE", cidade: "Caçador", motorista: "A" }, baixa_id: 7 },
    { id: 2, campos: { nome: "Ciclana TESTE", cidade: "Caçador", motorista: "A" }, baixa_id: null },
    { id: 3, campos: { nome: "Beltrano TESTE", cidade: "Videira", motorista: "B" }, baixa_id: null },
  ];
  const baixas = { 7: { recebedor_nome: "Maria Recebedora TESTE" } };
  const ids = (f) => c.filtrar(entregas, baixas, f).map((e) => e.id).join(",");
  assert.strictEqual(ids({ situacao: "pendentes" }), "2,3");
  assert.strictEqual(ids({ situacao: "entregues" }), "1");
  assert.strictEqual(ids({ situacao: "todas", motorista: "A" }), "1,2");
  assert.strictEqual(ids({ situacao: "todas", cidade: "Videira" }), "3");
  assert.strictEqual(ids({ situacao: "todas", busca: "recebedora" }), "1");
  assert.strictEqual(ids({ situacao: "todas", busca: "cacador" }), "1,2");
});

test("relatório: colunas da planilha + baixa; sem GPS sai 'Sem localização'; pendente sai em branco", () => {
  const c = carregar();
  const estado = {
    colunas: ["Nome do Colaborador", "Endereço"],
    entregas: [
      { id: 1, campos: { nome: "Fulano TESTE" }, dados: { "Nome do Colaborador": "Fulano TESTE", "Endereço": "Rua A" }, baixa_id: 5 },
      { id: 2, campos: { nome: "Ciclana TESTE" }, dados: { "Nome do Colaborador": "Ciclana TESTE", "Endereço": "Rua B" }, baixa_id: 6 },
      { id: 3, campos: { nome: "Beltrano TESTE" }, dados: { "Nome do Colaborador": "Beltrano TESTE" }, baixa_id: null },
    ],
    baixas: [
      { id: 5, recebedor_nome: "Maria TESTE", recebedor_documento: "000", parentesco: "Cônjuge", motorista: "Motorista TESTE", lat: -26.7, lng: -51.0, precisao_m: 12, baixada_em: "2026-12-14T17:30:00Z" },
      { id: 6, recebedor_nome: "João TESTE", recebedor_documento: "111", parentesco: "Própria pessoa", motorista: "Motorista TESTE", lat: null, lng: null, precisao_m: null, baixada_em: "2026-12-14T18:00:00Z" },
    ],
  };
  const r = c.relatorio(estado);
  assert.strictEqual(r[0][0], "Nº");
  assert.strictEqual(r[0][1], "Nome do Colaborador");
  assert.strictEqual(r[0][r[0].length - 1], "Localização");
  const ult = r[0].length - 1;
  assert.strictEqual(r[1][3], "Entregue");
  assert.strictEqual(r[1][4], "14/12/2026");
  assert.strictEqual(r[1][5], "14:30"); // horário de Brasília
  assert.strictEqual(r[1][ult], "https://www.google.com/maps?q=-26.7,-51");
  assert.strictEqual(r[2][ult], "Sem localização");
  assert.strictEqual(r[3][3], "Pendente");
  assert.strictEqual(r[3][ult], "");
  assert.strictEqual(r[3][2], "");
});

test("relatório de lista sem colunas guardadas usa os campos reconhecidos", () => {
  const c = carregar();
  const r = c.relatorio({ colunas: [], entregas: [{ id: 1, campos: { nome: "Fulano TESTE", cidade: "Caçador" }, baixa_id: null }], baixas: [] });
  assert.strictEqual(r[0][1], "Destinatário");
  assert.strictEqual(r[0][2], "Cidade");
  assert.strictEqual(r[1][2], "Caçador");
});

test("página: título com GC Transportes, assinatura XMTT Systems e fora dos buscadores", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "cestas.html"), "utf8");
  assert.match(html, /<title>GC Transportes[^<]*<\/title>/);
  assert.match(html, /class="cst-rodape"[\s\S]*XMTT Systems/);
  assert.match(html, /noindex/);
});

test("css: nada de canto arredondado (o do Leaflet é zerado)", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "cestas.css"), "utf8");
  const raios = css.match(/border-radius:\s*[^;]+/g) || [];
  for (const r of raios) assert.match(r, /border-radius:\s*0/);
});

test("listas deste aparelho: a aberta vai pro topo, sem repetir, e guarda a data da 1ª vez", () => {
  const c = carregar();
  let l = c.guardarListaLocal([], { nome: "Lista A TESTE", codigo_gestao: "gA", codigo_motorista: "mA", criada_em: "2026-12-10T12:00:00Z" });
  l = c.guardarListaLocal(l, { nome: "Lista B TESTE", codigo_gestao: "gB", codigo_motorista: "mB" });
  l = c.guardarListaLocal(l, { nome: "Lista A renomeada TESTE", codigo_gestao: "gA", codigo_motorista: "mA" });
  assert.strictEqual(l.length, 2);
  assert.strictEqual(l[0].codigo_gestao, "gA");
  assert.strictEqual(l[0].nome, "Lista A renomeada TESTE");
  assert.strictEqual(l[0].em, "2026-12-10T12:00:00Z");
  // Sem código da gestão não entra.
  assert.strictEqual(c.guardarListaLocal(l, { nome: "x" }).length, 2);
});

test("página: criar lista não pede login do sistema", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "cestas.html"), "utf8");
  const js = fs.readFileSync(path.join(__dirname, "..", "js", "cestas.js"), "utf8");
  assert.doesNotMatch(html, /entre no sistema/i);
  assert.match(js, /"\/cestas\/nova"/);
});

test("juntar abas: uma aba por cidade vira uma tabela só, com a coluna Aba no fim", () => {
  const c = carregar();
  const aoa = c.juntarAbas([
    { nome: "CIDADE A", aoa: [
      ["Relação TESTE"], [],
      ["Nome", "Endereço", "Número", "Ponto Referência"],
      ["Fulano TESTE", "Rua A TESTE", "10", "Perto da praça"],
      ["", "", "", ""],
      ["Beltrano TESTE", "Rua B TESTE", "20", ""],
    ] },
    { nome: "VAZIA", aoa: [["", ""], []] },
    // Colunas em outra ordem e uma a mais: casa pelo nome e a nova vai pro fim.
    { nome: "CIDADE B", aoa: [
      ["Endereço", "Nome", "Número", "CEP"],
      ["Rua C TESTE", "Ciclano TESTE", "30", "1403010"],
    ] },
  ]);
  assert.deepStrictEqual([...aoa[0]], ["Nome", "Endereço", "Número", "Ponto Referência", "CEP", "Aba"]);
  assert.strictEqual(aoa.length, 4);
  assert.deepStrictEqual([...aoa[1]], ["Fulano TESTE", "Rua A TESTE", "10", "Perto da praça", "", "CIDADE A"]);
  assert.deepStrictEqual([...aoa[3]], ["Ciclano TESTE", "Rua C TESTE", "30", "", "1403010", "CIDADE B"]);

  const mapa = { ...c.sugerir(c.colunas(aoa[0])), cidade: 5 };
  assert.strictEqual(mapa.complemento, 3, "Ponto Referência vai pro complemento");
  const { linhas } = c.montar(aoa, 0, mapa);
  assert.strictEqual(linhas.length, 3);
  assert.strictEqual(linhas[0].campos.cidade, "CIDADE A");
  assert.strictEqual(linhas[0].campos.complemento, "Perto da praça");
  assert.strictEqual(linhas[2].campos.cidade, "CIDADE B");
  assert.strictEqual(linhas[2].campos.cep, "01403010", "CEP de 7 dígitos ganha o zero da frente");
});

test("página: motorista da lista (nome e foto) no topo, editável só pela gestão", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "cestas.html"), "utf8");
  const js = fs.readFileSync(path.join(__dirname, "..", "js", "cestas.js"), "utf8");
  assert.match(html, /id="cst-motorista-foto"/);
  assert.match(html, /id="cst-motorista-editar"/);
  assert.match(js, /_cstEl\("cst-motorista-editar"\)\.hidden = !gestao/);
  // A foto mora no servidor, nunca no repositório público.
  assert.match(js, /_cstLinkLista\("\/foto"\)/);
});

test("mesmo endereço: sem rua, entrega na portaria junta pelo ponto de referência e pela cidade", () => {
  const c = carregar();
  const e = (id, campos) => ({ id, campos });
  const grupos = c.grupos([
    e(1, { nome: "A TESTE", complemento: "PORTARIA 02 - TESTE", cidade: "CIDADE A" }),
    e(2, { nome: "B TESTE", complemento: "Portaria 02 - teste", cidade: "CIDADE A" }),
    e(3, { nome: "C TESTE", complemento: "PORTARIA 02 - TESTE", cidade: "CIDADE B" }),
    e(4, { nome: "D TESTE", cidade: "CIDADE A" }),
    e(5, { nome: "E TESTE", cidade: "CIDADE A" }),
  ]);
  const juntos = Object.values(grupos).map((g) => [...g]);
  assert.deepStrictEqual(juntos, [[1, 2]]);
  assert.strictEqual(c.chaveEndereco({ nome: "sem nada" }), null);
  // Rua tem preferência: o complemento não separa a mesma casa.
  assert.strictEqual(c.chaveEndereco({ endereco: "Rua A", numero: "1", complemento: "fundos" }), c.chaveEndereco({ endereco: "Rua A", numero: "1" }));
});

test("mapa: quadrinhos do OpenStreetMap vão com a origem como Referer (sem isso: Access blocked)", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "cestas.html"), "utf8");
  const js = fs.readFileSync(path.join(__dirname, "..", "js", "cestas.js"), "utf8");
  // A página continua sem Referer (o código do link não sai); só o mapa manda a origem.
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(js, /tile\.openstreetmap\.org[\s\S]{0,200}referrerPolicy: "strict-origin"/);
});

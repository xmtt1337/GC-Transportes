// Viagens dos entregadores (Operação › Viagens e Fechamento › Viagens) e o cargo "fechamento".
//
// O que se protege:
//   - um lançamento por vez (um entregador, um dia): o dia cai na quinzena certa; dia no futuro
//     e dia de quinzena paga não entram; entregador só da lista (com a grafia dela) — antes os
//     dias escolhidos iam todos pro último entregador digitado;
//   - filtro por situação, quinzena e busca sem acento; as contas do topo;
//   - a tela tem as duas entradas no menu (Operação pra lançar, Fechamento pra aprovar), a
//     rota de cada uma, a tela e o script; o js/viagens.js de devoluções continua no lugar;
//   - "Viagem" é coluna própria no Resumo e card no fechamento do entregador;
//   - o cargo "fechamento" aparece no seletor de Usuários (só o topo dá) e vê Fechamento,
//     Financeiro e as partes topo do fechamento, sem Sistema e Macros.
//
// Dados de TESTE, inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");
const fonte = ler("js", "fechamento-viagens.js")
    + "\n;globalThis.__vg = { _vgQuinzenaDoDia, _vgRotuloQz, _vgPaga, _vgChecarDia, _vgEntregadorDaLista, _vgFiltrar, _vgResumo, _vgQuinzenas, _vgNumero, _vgHojeIso, _vgDiasDoCalendario };";
const contexto = vm.createContext({ API: "https://api.teste" });
contexto.globalThis = contexto;
vm.runInContext(fonte, contexto, { filename: "fechamento-viagens.js" });
const vg = contexto.__vg;
const HOJE = new Date(2026, 11, 22); // 22/12/2026: Q2 Out paga (15/12); Q1 Nov ainda não (30/12)

test("dia → quinzena, rótulo e quinzena paga (45 dias depois do fim)", () => {
    assert.deepStrictEqual({ ...vg._vgQuinzenaDoDia("2026-12-15") }, { mes: 12, ano: 2026, quinzena: 1 });
    assert.deepStrictEqual({ ...vg._vgQuinzenaDoDia("2026-12-16") }, { mes: 12, ano: 2026, quinzena: 2 });
    assert.strictEqual(vg._vgQuinzenaDoDia(""), null);
    assert.strictEqual(vg._vgRotuloQz({ mes: 11, ano: 2026, quinzena: 2 }), "Q2 Nov/2026");
    assert.strictEqual(vg._vgPaga({ mes: 10, ano: 2026, quinzena: 2 }, HOJE), true);
    assert.strictEqual(vg._vgPaga({ mes: 11, ano: 2026, quinzena: 1 }, HOJE), false);
    assert.strictEqual(vg._vgPaga({ mes: 11, ano: 2026, quinzena: 1 }, new Date(2026, 11, 30)), true, "no dia do pagamento já é paga");
    assert.strictEqual(vg._vgHojeIso(HOJE), "2026-12-22");
});

test("dia da viagem: vale até hoje e fora de quinzena paga; volta a quinzena do dia", () => {
    const ok = vg._vgChecarDia("2026-12-16", HOJE);
    assert.strictEqual(ok.erro, null);
    assert.strictEqual(vg._vgRotuloQz(ok.qz), "Q2 Dez/2026");
    assert.strictEqual(vg._vgChecarDia("2026-12-22", HOJE).erro, null, "hoje vale");
    assert.match(vg._vgChecarDia("2026-12-23", HOJE).erro, /futuro/);
    assert.match(vg._vgChecarDia("2026-10-20", HOJE).erro, /Q2 Out\/2026 já foi paga/);
    assert.strictEqual(vg._vgChecarDia("2026-11-10", HOJE).erro, null, "Q1 Nov ainda não foi paga em 22/12");
    assert.match(vg._vgChecarDia("", HOJE).erro, /Escolha o dia/);
});

test("dia da viagem no calendário compartilhado: só dias que recebem viagem clicam", () => {
    const dias = vg._vgDiasDoCalendario(HOJE);
    const so = dias.map(d => d.dia);
    assert.strictEqual(so[0], "2026-12-22", "começa em hoje");
    assert.ok(!so.some(d => d > "2026-12-22"), "nada no futuro");
    assert.ok(so.includes("2026-11-01"), "Q1 Nov ainda aberta em 22/12");
    assert.ok(!so.some(d => d <= "2026-10-31"), "Q2 Out já paga não entra");
    assert.strictEqual(dias.find(d => d.dia === "2026-12-18").resumo, "Q2 Dez/2026", "a quinzena vai no botão");
    const js = ler("js", "fechamento-viagens.js");
    assert.ok(!/type="date"/.test(js), "voltou o campo de data do navegador");
    assert.match(js, /gcCalMontar\(\{\s*alvo: "vg-dia-cal"/);
    assert.match(ler("index.html"), /<script src="js\/calendario-dias\.js\?v=\d{8}[a-z]"><\/script>/);
});

test("entregador: só da lista, com a grafia dela (sem acento, caixa ou espaço sobrando)", () => {
    const lista = ["Fulano Teste - São João", "Beltrano Teste - Morro"];
    assert.strictEqual(vg._vgEntregadorDaLista("  fulano   teste - sao joao ", lista), "Fulano Teste - São João");
    assert.strictEqual(vg._vgEntregadorDaLista("Fulano", lista), null, "meio nome não vale");
    assert.strictEqual(vg._vgEntregadorDaLista("", lista), null);
    assert.strictEqual(vg._vgEntregadorDaLista("Nome Qualquer", []), "Nome Qualquer", "sem lista carregada, o servidor confere");
});

test("formulário: um lançamento por vez (um entregador, um dia), cada campo com o nome em cima", () => {
    const js = ler("js", "fechamento-viagens.js");
    assert.ok(!/Adicionar dia/.test(js), "não junta vários dias num lançamento");
    assert.match(js, /datas: \[dia\]/);
    for (const rot of ["Entregador", "Dia da viagem", "Valor \\(R\\$\\)", "Descrição \\(opcional\\)"]) {
        assert.match(js, new RegExp(`<span class="cft-rotulo">${rot}</span>`), rot);
    }
    assert.match(js, /Fechamento › Viagens/, "diz pro admin onde aprova");
    // Sem cor de enfeite (pedido de 22/12): contagem, situação e "lançada" em texto normal;
    // vermelho só no erro e no Apagar.
    assert.ok(!/#4ade80|#fbbf24|#34d399/.test(js), "voltou cor de enfeite na tela de Viagens");
    assert.match(ler("style.css"), /\.vg-form \{ display: grid;/);
});

test("valor digitado: vírgula, milhar e R$", () => {
    assert.strictEqual(vg._vgNumero("1.200,50"), 1200.5);
    assert.strictEqual(vg._vgNumero("R$ 80"), 80);
    assert.strictEqual(vg._vgNumero("80,5"), 80.5);
    assert.strictEqual(vg._vgNumero(""), null);
    assert.strictEqual(vg._vgNumero("abc"), null);
});

const LINHAS = [
    { id: 1, driver: "Fulano Teste - Vila", data: "2026-12-02", mes: 12, ano: 2026, quinzena: 1, quinzena_label: "Q1 Dez/2026", valor: 100, status: "pendente", descricao: "ida a Cidade A" },
    { id: 2, driver: "Beltrano Teste - Morro", data: "2026-12-17", mes: 12, ano: 2026, quinzena: 2, quinzena_label: "Q2 Dez/2026", valor: 80.25, status: "aprovada" },
    { id: 3, driver: "Fulano Teste - Vila", data: "2026-11-20", mes: 11, ano: 2026, quinzena: 2, quinzena_label: "Q2 Nov/2026", valor: 50, status: "recusada" },
    { id: 4, driver: "Ciclano Teste - São João", data: "2026-12-03", mes: 12, ano: 2026, quinzena: 1, quinzena_label: "Q1 Dez/2026", valor: 20, status: "pendente" },
];

test("filtro: situação, quinzena e busca (entregador ou descrição, sem acento)", () => {
    const ids = (f) => vg._vgFiltrar(LINHAS, f).map(l => l.id);
    assert.deepStrictEqual(ids({ status: "", qz: "", busca: "" }), [1, 2, 3, 4]);
    assert.deepStrictEqual(ids({ status: "pendente", qz: "", busca: "" }), [1, 4]);
    assert.deepStrictEqual(ids({ status: "", qz: "2026-12-1", busca: "" }), [1, 4]);
    assert.deepStrictEqual(ids({ status: "", qz: "", busca: "sao joao" }), [4]);
    assert.deepStrictEqual(ids({ status: "", qz: "", busca: "cidade a" }), [1]);
});

test("contas do topo e quinzenas da mais nova pra mais velha", () => {
    const r = vg._vgResumo(LINHAS);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { pendente: { n: 2, valor: 120 }, aprovada: { n: 1, valor: 80.25 }, recusada: { n: 1, valor: 50 } });
    assert.deepStrictEqual([...vg._vgQuinzenas(LINHAS).map(q => q.label)], ["Q2 Dez/2026", "Q1 Dez/2026", "Q2 Nov/2026"]);
});

test("menu, rotas, tela e script: Operação lança, Fechamento aprova; js/viagens.js de devoluções continua", () => {
    const html = ler("index.html");
    assert.match(html, /<li data-roles="admin finance fechamento dev diretor"><a href="#" data-rota="Operacao\/Viagens" onclick="abrirViagens\(event\)">Viagens<\/a><\/li>/);
    const fech = html.slice(html.indexOf('id="submenu-fechamento"'), html.indexOf("</ul>", html.indexOf('data-rota="Fechamento/Viagens"')));
    assert.match(fech, /data-rota="Fechamento\/Viagens" onclick="abrirViagensFechamento\(event\)"/);
    assert.match(html, /<div id="tela-viagens" class="view tela-full">\s*<div class="fech-body">\s*<div id="vg-conteudo"><\/div>/);
    assert.match(html, /<script src="js\/fechamento-viagens\.js\?v=\d{8}[a-z]"><\/script>/);
    assert.match(html, /<script src="js\/viagens\.js\?v=\d{8}[a-z]"><\/script>/, "o das viagens de devolução continua carregando");
    assert.match(ler("js", "viagens.js"), /FECHAR VIAGEM \(ENTREGADOR\)/);
    const router = ler("js", "router.js");
    assert.match(router, /"Operacao\/Viagens":\s*\(\) => abrirViagens\(\)/);
    assert.match(router, /"Fechamento\/Viagens":\s*\(\) => abrirViagensFechamento\(\)/);
    assert.match(router, /"tela-viagens":\s*"Operacao\/Viagens"/);
    assert.match(ler("js", "modulos.js"), /viagens:\s*\{ rotas: \["Operacao\/Viagens", "Fechamento\/Viagens"\] \}/);
});

test("Viagem: coluna própria no Resumo (soma no líquido do relatório) e card no fechamento do entregador", () => {
    const resumo = ler("js", "fechamento-resumo.js");
    assert.match(resumo, /th\("viagem", "Viagem", true\)/);
    assert.match(resumo, /r2\(r\.bruto \+ ac \+ ds \+ vg - tlv - ex - de\)/);
    const ent = ler("js", "fechamento-entregador.js");
    assert.match(ent, /c\.viagem \? card\("Viagem", _fsViagemLinhas\(c\.viagem, d\.viagens\)\)/);
    const ctx = vm.createContext({});
    vm.runInContext(ent.slice(ent.indexOf("function _fsViagemLinhas"), ent.indexOf("/** Km por dia do deslocamento"))
        + "\nfunction _fsR(n){return 'R$ '+Number(n).toFixed(2);}\nglobalThis.__f=_fsViagemLinhas;", ctx);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.__f(180, [{ data: "2026-12-02", valor: 100 }, { data: "2026-12-04", valor: 80 }]))),
        [["Valor", "R$ 180.00"], ["Viagem 02/12", "R$ 100.00"], ["Viagem 04/12", "R$ 80.00"]]);
    const cheio = ler("js", "fechamento-cheio.js");
    assert.match(cheio, /\["viagens", "Deslocamento", "\+"\], \["viagem", "Viagem", "\+"\]/);
    assert.match(cheio, /l\.viagens \+ l\.viagem - l\.ticketlog/);
});

test("cargo fechamento: só o topo dá; vê Fechamento, Financeiro e as partes topo do fechamento, sem Sistema", () => {
    const html = ler("index.html");
    for (const id of ["ngc-role", "erg-role"]) {
        const sel = html.slice(html.indexOf(`id="${id}"`), html.indexOf("</select>", html.indexOf(`id="${id}"`)));
        assert.match(sel, /<option value="fechamento">Fechamento<\/option>/, id);
    }
    const usr = ler("js", "usuarios-gc.js");
    assert.match(usr, /dev:\s*\["user", "admin", "fechamento", "diretor", "dev"\]/);
    assert.match(usr, /diretor: \["user", "admin", "fechamento", "diretor"\]/);
    assert.match(usr, /finance: \["user", "admin"\]/);
    assert.match(usr, /admin:\s*\["user", "admin"\]/);
    const core = ler("js", "core.js");
    const bloco = core.slice(core.indexOf('if (role === "fechamento") {'), core.indexOf('if (role === "sac") {'));
    for (const f of ["_showFechamentosAdmin()", "_showFinanceiroFiscal()", 'show("menu-item-ticketlog")', 'show("menu-item-log-valores")']) {
        assert.ok(bloco.includes(f), f);
    }
    assert.ok(!bloco.includes("_showSistema") && !bloco.includes("menu-macros"), "sem Sistema e Macros");
    // Cadastros: o que é de pagamento e Entregadores (29/12/2026) ficam; Motoristas e Usuários
    // somem pro cargo.
    for (const rota of ["Cadastros/Motoristas", "Cadastros/Usuarios"]) {
        const li = html.match(new RegExp(`<li([^>]*)><a href="#" data-rota="${rota}"`));
        assert.ok(li && /data-roles="[^"]*"/.test(li[1]) && !/fechamento/.test(li[1]), rota);
    }
    const ent = html.match(/<li([^>]*)><a href="#" data-rota="Cadastros\/Entregadores"/);
    assert.ok(ent && /data-roles="[^"]*\bfechamento\b[^"]*"/.test(ent[1]), "Cadastros/Entregadores");

    for (const [arq, re] of [["fechamento-criar.js", /\["dev", "diretor", "fechamento"\]/], ["fechamento-regras.js", /\["dev", "diretor", "fechamento"\]/],
        ["precificacao.js", /\["dev", "diretor", "fechamento"\]/], ["conversoes.js", /\["dev", "diretor", "fechamento"\]/]]) {
        assert.match(ler("js", arq), re, arq);
    }
    assert.ok(!ler("js", "fechamento-regras.js").includes("Só quem é dev muda"));
});

// Criar Fechamento: o que a tela manda pro backend no upload.
//
// O relatório da Shopee tem dezenas de colunas e dezenas de milhares de linhas; a tela
// manda só as colunas que o backend sabe ler (lista vinda de GET /config). Se o filtro
// comparar nome de coluna diferente do backend (acento, caixa), a coluna some no caminho
// e o upload falha com "coluna não encontrada" mesmo o arquivo tendo ela.
// Dados de teste inventados.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function carregar() {
    const ctx = { console, API: "https://api.teste", token: "tok" };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "fechamento-criar.js"), "utf8"), ctx);
    return ctx;
}

test("filtro de colunas ignora acento e caixa, como o backend", () => {
    const ctx = carregar();
    const grid = [
        ["Código", "Lixo", "USUÁRIO", "Data Atribuição"],
        ["P1", "x", "fulano", "2026-10-01"],
    ];
    const r = ctx._cfSoColunasUteis(grid, ["Codigo", "Usuario", "Data atribuicao"]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r.posicoes)), [0, 2, 3]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r.grid)), [
        ["Código", "USUÁRIO", "Data Atribuição"],
        ["P1", "fulano", "2026-10-01"],
    ]);
});

test("linha mais curta que o cabeçalho não vira undefined", () => {
    const ctx = carregar();
    const r = ctx._cfSoColunasUteis([["Codigo", "Usuario"], ["P1"]], ["Codigo", "Usuario"]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r.grid[1])), ["P1", ""]);
});

test("transportadoras com card (Shopee por XPT)", () => {
    const ctx = carregar();
    assert.deepStrictEqual(
        JSON.parse(vm.runInContext("JSON.stringify(_CF_TRANSPORTADORAS.map(t => t.label))", ctx)),
        ["Shopee Caçador", "Shopee Videira", "Loggi", "Anjun", "Imile", "Total Express", "Jadlog"]);
});

test("coluna pela letra (#S, #AG) entra mesmo sem nome reconhecido", () => {
    const ctx = carregar();
    const cab = Array.from({ length: 34 }, (_, i) => "X" + i);
    cab[0] = "Waybill No";
    const r = ctx._cfSoColunasUteis([cab], ["Waybill No", "#S", "#AG"]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r.posicoes)), [0, 18, 32]);
});

// ── Card de conversão de nome (clique no nome em "Usuário sem conversão de nome") ──
function carregarComDom(respostaFetch) {
    const els = new Map();
    const el = (id) => {
        if (!els.has(id)) els.set(id, { id, value: "", innerText: "", innerHTML: "", disabled: false, remove() { els.delete(id); } });
        return els.get(id);
    };
    const chamadas = [];
    const ctx = {
        console, API: "https://api.teste", token: "tok", setTimeout, clearTimeout,
        document: { getElementById: (id) => (els.has(id) ? els.get(id) : null) },
        fetch: async (url, opts) => { chamadas.push({ url, opts }); return respostaFetch(url); },
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "fechamento-criar.js"), "utf8"), ctx);
    return { ctx, el, chamadas };
}

async function salvarCom(status, corpo) {
    const t = carregarComDom(async () => ({ ok: status === 200, status, json: async () => (corpo || { error: "x" }) }));
    vm.runInContext(`_cfNomesPend = [{ nome: "fulano.teste", qtd: 3, feito: null }]`, t.ctx);
    t.el("cf-conv").value = "";
    t.el("cf-conv-input").value = "  Fulano de Teste - Vila Teste ";
    t.el("cf-conv-status"); t.el("cf-conv-salvar"); t.el("cf-nomes-pend"); t.el("cf-acao-status");
    t.ctx._cfSalvarConversao(0);
    await new Promise((r) => setTimeout(r, 10));
    return t;
}

test("salvar conversão manda o par pro endpoint da Conversão de nomes e marca o nome como feito", async () => {
    const t = await salvarCom(200);
    assert.strictEqual(t.chamadas.length, 1);
    assert.strictEqual(t.chamadas[0].url, "https://api.teste/admin/nomes-padrao");
    assert.strictEqual(t.chamadas[0].opts.method, "POST");
    assert.deepStrictEqual(JSON.parse(t.chamadas[0].opts.body), { nome_origem: "fulano.teste", nome_sistema: "Fulano de Teste - Vila Teste", substituir: false });
    assert.strictEqual(vm.runInContext("_cfNomesPend[0].feito", t.ctx), "Fulano de Teste - Vila Teste");
    assert.match(t.el("cf-nomes-pend").innerHTML, /cft-tag-ok/);
});

test("login ligado a outro entregador também: avisa quem é, não marca como feito e 'Deixar só com este' manda substituir", async () => {
    for (const status of [200, 409]) {
        const t = await salvarCom(status, { ok: true, outros_destinos: ["Fulano <b>Outro</b> - Vila"], removidos: [] });
        assert.strictEqual(vm.runInContext("_cfNomesPend[0].feito", t.ctx), null, `status ${status}`);
        const aviso = t.el("cf-conv-status").innerHTML;
        assert.match(aviso, /também está ligado a/);
        assert.match(aviso, /Fulano &lt;b&gt;Outro&lt;\/b&gt; - Vila/, "nome escapado");
        const btn = t.el("cf-conv-salvar");
        assert.strictEqual(btn.innerText, "Deixar só com este");
        assert.strictEqual(btn.disabled, false);
        btn.onclick();
        await new Promise((r) => setTimeout(r, 10));
        assert.strictEqual(JSON.parse(t.chamadas[1].opts.body).substituir, true);
    }
});

test("par que já existia (409) conta como salvo; sem permissão (403) explica e não marca", async () => {
    const a = await salvarCom(409);
    assert.ok(vm.runInContext("_cfNomesPend[0].feito", a.ctx));
    const b = await salvarCom(403);
    assert.strictEqual(vm.runInContext("_cfNomesPend[0].feito", b.ctx), null);
    assert.match(b.el("cf-conv-status").innerText, /dev/);
});

test("nome vindo do relatório não vira HTML na tag clicável", () => {
    const ctx = carregar();
    vm.runInContext(`_cfNomesPend = [{ nome: "<img src=x onerror=alert(1)>", qtd: 1, feito: null }]`, ctx);
    const html = vm.runInContext("_cfHtmlNomesPend()", ctx);
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /onclick="_cfAbrirConversao\(0\)"/);
});

test("cadastrar novo entregador: manda o nome, entra na lista e já fica escolhido", async () => {
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true, nome: "Pessoa Nova - Vila Teste" }) }));
    vm.runInContext(`_cfEntregadores = { nomes: ["Fulano de Teste - Vila Teste"], aviso: null }`, t.ctx);
    t.el("cf-novo-nome").value = " pessoa nova - vila teste ";
    t.el("cf-novo-btn"); t.el("cf-novo-status"); t.el("cf-conv-novo"); t.el("cf-conv-input"); t.el("cf-conv-sugestoes");
    t.el("cf-conv-input").focus = () => {};
    t.ctx._cfCadastrarEntregador();
    await new Promise((r) => setTimeout(r, 10));
    assert.strictEqual(t.chamadas[0].url, "https://api.teste/admin/fechamento-transportadoras/entregadores");
    assert.deepStrictEqual(JSON.parse(t.chamadas[0].opts.body), { nome: "pessoa nova - vila teste" });
    assert.deepStrictEqual(JSON.parse(vm.runInContext("JSON.stringify(_cfEntregadores.nomes)", t.ctx)),
        ["Fulano de Teste - Vila Teste", "Pessoa Nova - Vila Teste"]);
    assert.strictEqual(t.el("cf-conv-input").value, "Pessoa Nova - Vila Teste");
});

test("busca do entregador: usuário principal aparece com o entregador fosco e escolher atribui ao entregador", () => {
    const t = carregarComDom(async () => ({ ok: true, json: async () => ({}) }));
    vm.runInContext(`_cfEntregadores = { nomes: ["Ciclano Teste - Vila", "Fulano de Teste - Vila Teste"], aviso: null,
        principais: [{ principal: "Fulaninho <b>Apelido</b>", entregador: "Fulano de Teste - Vila Teste" }] }`, t.ctx);
    const s = JSON.parse(vm.runInContext("JSON.stringify(_cfSugestoes(_cfEntregadores, 'fula'))", t.ctx));
    assert.deepStrictEqual(s.map(x => [x.rotulo, x.nome, x.principal]),
        [["Fulaninho <b>Apelido</b>", "Fulano de Teste - Vila Teste", true], ["Fulano de Teste - Vila Teste", "Fulano de Teste - Vila Teste", false]]);
    assert.deepStrictEqual(JSON.parse(vm.runInContext("JSON.stringify(_cfSugestoes(_cfEntregadores, 'apelido').map(x => x.nome))", t.ctx)), ["Fulano de Teste - Vila Teste"]);
    t.el("cf-conv-sugestoes"); t.el("cf-conv-total"); t.el("cf-conv-cidades-ent").dataset = {};
    t.ctx._cfBuscarEntregador("fula");
    const h = t.el("cf-conv-sugestoes").innerHTML;
    assert.doesNotMatch(h, /<b>Apelido/);
    assert.ok(h.includes('>Fulaninho &lt;b&gt;Apelido&lt;/b&gt; <span style="color:#64748b">→ Fulano de Teste - Vila Teste</span>'), h);
    assert.match(h, /data-nome="Fulano de Teste - Vila Teste"[^>]*>Fulaninho/);
    assert.strictEqual(t.el("cf-conv-total").innerText, "1 de 2 entregadores", "principal não conta como entregador");
});

test("filtro de coluna: vai junto na busca de pacotes e marca o funil da coluna filtrada", () => {
    const ctx = carregar();
    vm.runInContext(`_cfTranspAtual = "anjun"; _cfColFiltros = { cidade: ["Vila Teste"] }; _cfOrdem = { coluna: "data_entrega", dir: "desc" };`, ctx);
    const p = JSON.parse(vm.runInContext("JSON.stringify(_cfParamsFiltro())", ctx));
    assert.deepStrictEqual(JSON.parse(p.filtros), { cidade: ["Vila Teste"] });
    assert.match(vm.runInContext(`_cfTh("Cidade", "cidade")`, ctx), /colf-btn ativo/);
    assert.match(vm.runInContext(`_cfTh("Entrega", "data_entrega")`, ctx), /colf-btn ativo/, "ordenada também conta como ativa");
    assert.doesNotMatch(vm.runInContext(`_cfTh("Polo", "polo")`, ctx), /ativo/);
    vm.runInContext(`_cfColFiltros = {}`, ctx);
    assert.strictEqual(JSON.parse(vm.runInContext("JSON.stringify(_cfParamsFiltro())", ctx)).filtros, undefined);
});

test("toda coluna da tabela tem funil", () => {
    const ctx = carregar();
    const fonte = fs.readFileSync(path.join(__dirname, "..", "js", "fechamento-criar.js"), "utf8");
    for (const c of ["driver", "usuario", "codigo", "tipo_produto", "cidade", "polo", "data_atribuicao", "data_entrega",
        "deve_ser_entregue", "dentro_prazo", "peso_kg", "valor_entrega", "incentivo", "desconto", "adicional_peso", "valor_motorista"]) {
        assert.match(fonte, new RegExp(`_cfTh\\((?:"[^"]+"|sp \\? "[^"]+" : "[^"]+"), "${c}"\\)`), c);
    }
    assert.doesNotMatch(fonte, /<th>(Código|Peso|Valor|Incentivo|Desconto|Adic|Motorista)/, "nenhum <th> sem funil");
    assert.ok(ctx);
});

test("regras de prazo: salvar manda o tipo (polo/cidade) de cada linha", async () => {
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }));
    vm.runInContext(`_cfQuinzena = null; _cfRegras = [
        { tipo: "geral", escopo: "geral", t: { loggi: { sab: true, dom: true } } },
        { tipo: "polo", escopo: "Polo B", t: { anjun: { sab: false, dom: true } } },
        { tipo: "cidade", escopo: "Vila Teste", t: { anjun: { sab: true, dom: false }, imile: { sab: false, dom: false } } },
    ];`, t.ctx);
    t.el("cf-regras-salvar"); t.el("cf-regras-status");
    await t.ctx._cfSalvarRegras();
    assert.strictEqual(t.chamadas[0].opts.method, "PUT");
    assert.deepStrictEqual(JSON.parse(t.chamadas[0].opts.body).regras, [
        { tipo: "geral", escopo: "geral", transportadora: "loggi", ignorar_sabado: true, ignorar_domingo: true },
        { tipo: "polo", escopo: "Polo B", transportadora: "anjun", ignorar_sabado: false, ignorar_domingo: true },
        { tipo: "cidade", escopo: "Vila Teste", transportadora: "anjun", ignorar_sabado: true, ignorar_domingo: false },
    ]);
});

test("colunas dos relatórios: salvar manda a lista de cada campo, na ordem", async () => {
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }));
    vm.runInContext(`_cfColCfg = { transp: "imile", campos: [
        { campo: "usuario", rotulo: "Usuario", obrigatorio: "sim", nomes: ["Delivery Associate"], padrao: true },
        { campo: "data_atribuicao", rotulo: "Data", obrigatorio: "sim", nomes: ["Arrival Time", "Delivery Time"], padrao: false },
    ] }; _cfColunas = { imile: [] };`, t.ctx);
    t.el("cf-col-salvar"); t.el("cf-col-status"); t.el("cf-colunas").style = {};
    vm.runInContext("_cfColMover(1, 1)", Object.assign(t.ctx, { _cfRenderColunas() {} }));
    t.ctx._cfColSalvar();
    await new Promise((r) => setTimeout(r, 10));
    const put = t.chamadas.find((c) => c.opts && c.opts.method === "PUT");
    assert.ok(put.url.endsWith("/admin/fechamento-transportadoras/colunas"));
    assert.deepStrictEqual(JSON.parse(put.opts.body), { transportadora: "imile",
        campos: { usuario: ["Delivery Associate"], data_atribuicao: ["Delivery Time", "Arrival Time"] } });
    assert.strictEqual(vm.runInContext("_cfColunas", t.ctx), null, "upload relê a lista de colunas");
});

test("acento quebrado do relatório (CÃ³digo) volta a ser Código; texto certo não muda", () => {
    const ctx = carregar();
    ctx.TextDecoder = TextDecoder;
    assert.strictEqual(ctx._cfConsertarAcento("CÃ³digo de Barras"), "Código de Barras");
    assert.strictEqual(ctx._cfConsertarAcento("Nome do DestinatÃ¡rio"), "Nome do Destinatário");
    assert.strictEqual(ctx._cfConsertarAcento("Código de Barras"), "Código de Barras");
    assert.strictEqual(ctx._cfConsertarAcento("São José"), "São José");
});

test("ligar colunas: escolhida vai pra frente da lista; 'não tem' tira as desse arquivo", () => {
    const ctx = carregar();
    const m = {
        cabecalho: ["Código de Barras", "Pessoas", "Entregador correto", "Cidade"],
        campos: [
            { campo: "usuario", nomes: ["Entregador correto", "Usuario", "Driver"] },
            { campo: "codigo", nomes: ["Código de Barras", "Codigo"] },
            { campo: "peso_kg", nomes: ["Peso Cubado", "Peso"] },
            { campo: "cidade", nomes: ["Cidade"] },
        ],
        escolha: { usuario: "Pessoas", codigo: "Código de Barras", peso_kg: "", cidade: "" },
    };
    const r = JSON.parse(JSON.stringify(ctx._cfMapaListas(m)));
    assert.deepStrictEqual(r.usuario, ["Pessoas", "Entregador correto", "Usuario", "Driver"]);
    assert.deepStrictEqual(r.codigo, ["Código de Barras", "Codigo"], "não duplica");
    assert.deepStrictEqual(r.peso_kg, ["Peso Cubado", "Peso"], "nada desse arquivo: lista fica igual");
    assert.deepStrictEqual(r.cidade, [], "'não tem' tira a coluna que existe no arquivo");
});

test("cidade certa: só aceita cidade da planilha e grava errada → correta da Loggi", async () => {
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }));
    vm.runInContext(`_cfTranspAtual = "loggi"; _cfCidadesPend = [{ nome: "VL TESTE", qtd: 3, feito: null, tipo: "preco" }];
        _cfCidadesPlan = ["Morro Falso", "Vila Teste"]; _cfFecharConversao = () => {};`, t.ctx);
    t.el("cf-conv-status"); t.el("cf-conv-salvar"); t.el("cf-cidades-pend"); t.el("cf-acao-status");
    t.el("cf-conv-input").value = "Cidade Inventada";
    t.ctx._cfSalvarCidadeCerta(0);
    assert.strictEqual(t.chamadas.length, 0, "cidade fora da planilha não grava");
    assert.match(t.el("cf-conv-status").innerText, /planilha/);

    t.el("cf-conv-input").value = "vila teste";
    t.ctx._cfSalvarCidadeCerta(0);
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(t.chamadas[0].url.endsWith("/admin/fechamento-transportadoras/cidades-conversao"));
    assert.deepStrictEqual(JSON.parse(t.chamadas[0].opts.body), { transportadora: "loggi", cidade_errada: "VL TESTE", cidade_correta: "Vila Teste" });
    assert.strictEqual(vm.runInContext("_cfCidadesPend[0].feito", t.ctx), "Vila Teste");
    assert.match(t.el("cf-cidades-pend").innerHTML, /cft-tag-ok/);
});

test("cidade sem preço só é clicável na Loggi", () => {
    const ctx = carregar();
    const resumo = { total: 1, dentro_prazo: 0, fora_prazo: 0, valor_motorista: 0, sem_data_entrega: 0, sem_data_atribuicao: 0,
        cidades_sem_preco: [{ nome: "VL TESTE", qtd: 1 }], tipos_sem_preco: [], nomes_sem_conversao: [] };
    ctx.moedaJS = (n) => "R$ " + n;
    vm.runInContext(`_cfTranspAtual = "loggi"`, ctx);
    assert.match(ctx._cfHtmlResumo(resumo), /_cfAbrirCidadeCerta\(0\)/);
    vm.runInContext(`_cfTranspAtual = "anjun"`, ctx);
    assert.doesNotMatch(ctx._cfHtmlResumo(resumo), /_cfAbrirCidadeCerta/);
});

test("Loggi: cidade sem conversão aparece em grupo próprio, clicável", () => {
    const ctx = carregar();
    ctx.moedaJS = (n) => "R$ " + n;
    const resumo = { total: 2, dentro_prazo: 0, fora_prazo: 0, valor_motorista: 0, sem_data_entrega: 0, sem_data_atribuicao: 0,
        cidades_sem_preco: [{ nome: "VL TESTE", qtd: 1 }], cidades_sem_conversao: [{ nome: "Morro Falso", qtd: 4 }],
        tipos_sem_preco: [], nomes_sem_conversao: [] };
    vm.runInContext(`_cfTranspAtual = "loggi"`, ctx);
    const html = ctx._cfHtmlResumo(resumo);
    assert.match(html, /Cidade sem conversão/);
    assert.match(html, /_cfAbrirCidadeCerta\(0\)">VL TESTE/);
    assert.match(html, /_cfAbrirCidadeCerta\(1\)">Morro Falso/);
    vm.runInContext(`_cfTranspAtual = "anjun"`, ctx);
    assert.doesNotMatch(ctx._cfHtmlResumo(resumo), /Cidade sem conversão/);
});

test("importar cidades: mensagem explica linhas juntadas e mostra conflito (escapado)", () => {
    const ctx = carregar();
    const html = ctx._cfMsgImportCidades(8, { gravados: 4, ignorados: 1, juntadas: 3,
        conflitos: [{ erradas: ["Caçador - Centro", "<b>x</b>"], corretas: ["Caçador", "Rio das Antas"], ficou: "Rio das Antas" }] });
    assert.match(html, /8 linhas no arquivo → 4 conversões gravadas/);
    assert.match(html, /3 linhas eram a mesma cidade/);
    assert.match(html, /1 linha sem Cidade Errada/);
    assert.match(html, /ficou <b>Rio das Antas<\/b>/);
    assert.doesNotMatch(html, /<b>x<\/b>/);
});

test("conversão de cidades: lista mostra todas as grafias e a busca acha por qualquer uma", () => {
    const ctx = carregar();
    const l = { id: 1, cidade_errada: "Caçador", cidade_correta: "Caçador", variantes: ["CACADOR - SC", "Caçador"] };
    assert.match(ctx._cfLinhasConvCidades([l]), /Caçador · CACADOR - SC/);
    assert.strictEqual(ctx._cfBateConvCidade(l, "cacador - sc"), true);
    assert.strictEqual(ctx._cfBateConvCidade(l, "videira"), false);
});

test("cidade com várias grafias: tag única mostra quantas grafias e lista no title", () => {
    const ctx = carregar();
    vm.runInContext(`_cfCidadesPend = [{ nome: "Caçador", qtd: 431, variantes: ["Caçador", "Cacador", "CACADOR"], feito: null, tipo: "conv" }]`, ctx);
    const html = ctx._cfHtmlCidadesPend("conv");
    assert.match(html, /\+2 grafias/);
    assert.match(html, /title="Grafias no relatório: Caçador · Cacador · CACADOR"/);
    assert.match(html, /<b>431<\/b>/);
});

test("Shopee: KPIs de performance no lugar do prazo", () => {
    const ctx = carregar();
    ctx.moedaJS = (n) => "R$ " + n;
    const resumo = { total: 10, dentro_prazo: 0, fora_prazo: 0, valor_motorista: 20, sem_data_entrega: 0, sem_data_atribuicao: 0,
        cidades_sem_preco: [], tipos_sem_preco: [], nomes_sem_conversao: [], ceps_sem_cidade: [{ nome: "11111111", qtd: 2 }],
        performance: { entregues: 10, onholds: 1, pct: 90.91, onholds_total: 2, onholds_sem_entregador: 1 } };
    vm.runInContext(`_cfTranspAtual = "shopee_via"`, ctx);
    const html = ctx._cfHtmlResumo(resumo);
    assert.match(html, /Performance geral/);
    assert.match(html, /90,91%/);
    assert.match(html, /1 sem entregador/);
    assert.match(html, /CEP sem cidade/);
    assert.doesNotMatch(html, /Fora do prazo/);
    vm.runInContext(`_cfTranspAtual = "anjun"`, ctx);
    assert.match(ctx._cfHtmlResumo(resumo), /Fora do prazo/);
});

test("valores fixos: salvar manda entregador e valor e refaz só a performance da quinzena (uma chamada)", async () => {
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true, linhas: [] }) }));
    vm.runInContext(`_cfQuinzena = 2; _cfMes = 9; _cfAno = 2026; _cfTranspAtual = "anjun";
        _cfResumo = [{ chave: "shopee_cfc" }, { chave: "anjun" }, { chave: "shopee_via" }];
        _cfAtualizarCards = () => {}; _cfCarregarFixos = () => {};`, t.ctx);
    t.el("cf-fixo-nome").value = "Lisete Granemann - Caçador";
    t.el("cf-fixo-valor").value = "2,7";
    t.el("cf-fixo-status"); t.el("cf-fixo-salvar");
    await t.ctx._cfSalvarFixo();
    assert.deepStrictEqual(JSON.parse(t.chamadas[0].opts.body), { entregador: "Lisete Granemann - Caçador", valor: "2,7" });
    assert.strictEqual(t.chamadas.filter((c) => c.url.endsWith("/recalcular")).length, 0, "não trata os relatórios de novo");
    const recon = t.chamadas.filter((c) => c.url.endsWith("/reconsolidar")).map((c) => JSON.parse(c.opts.body));
    assert.deepStrictEqual(recon, [{ mes: 9, ano: 2026, quinzena: 2 }]);
});

test("CSV com linha inteira entre aspas: a linha é lida de novo e as colunas voltam pro lugar", () => {
    const ctx = carregar();
    // leitor de linha de mentira: separa por vírgula respeitando aspas
    const lerLinha = (s) => {
        const out = []; let cur = "", q = false;
        for (let i = 0; i < s.length; i++) {
            const ch = s[i];
            if (ch === '"') { if (q && s[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
            else if (ch === "," && !q) { out.push(cur); cur = ""; }
            else cur += ch;
        }
        out.push(cur);
        return out;
    };
    const grid = [
        ["Order ID", "Driver Name", "Zipcode Name", "Delivered Time"],
        ['BR1,fulano,89500-000,"Rua X, 10",21/09/2026 10:00:00', "", "", ""],
        ["BR2", "beltrano", "89500-001", "21/09/2026 11:00:00"],
        ["só um campo sem separador", "", "", ""],
    ];
    const r = JSON.parse(JSON.stringify(ctx._cfDesembrulharLinhas(grid, lerLinha)));
    assert.deepStrictEqual(r[1], ["BR1", "fulano", "89500-000", "Rua X, 10", "21/09/2026 10:00:00"]);
    assert.deepStrictEqual(r[2], ["BR2", "beltrano", "89500-001", "21/09/2026 11:00:00"]);
    assert.deepStrictEqual(r[3], ["só um campo sem separador", "", "", ""]);
});

test("onholds: vários arquivos selecionados vão um por um", async () => {
    let n = 0;
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true, gravados: 2, recalculado: false, arquivos: [] }) }));
    vm.runInContext(`_cfTranspAtual = "shopee_cfc"; _cfQuinzena = 2; _cfMes = 9; _cfAno = 2026;
        _cfLerGrid = async (f) => [["Order ID", "OnHold Time"], [f.name, "21-09-2026 10:00"]];`, t.ctx);
    t.el("cf-onholds-status");
    await t.ctx._cfOnholdsSelecionado({ files: [{ name: "a.xlsx" }, { name: "b.xlsx" }], value: "x" });
    const posts = t.chamadas.filter((c) => c.opts && c.opts.method === "POST").map((c) => JSON.parse(c.opts.body).arquivo);
    assert.deepStrictEqual(posts, ["a.xlsx", "b.xlsx"]);
    assert.ok(n === 0);
});

test("CEP sem cidade: atalho sincroniza os CEPs e depois recalcula", async () => {
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }));
    let recalculou = false;
    t.ctx._cfRecalcular = () => { recalculou = true; };
    t.el("cf-sinc-ceps"); t.el("cf-sinc-ceps-status");
    await t.ctx._cfSincronizarCeps();
    assert.strictEqual(t.chamadas[0].url, "https://api.teste/admin/sincronizar-ceps");
    assert.strictEqual(t.chamadas[0].opts.method, "POST");
    assert.strictEqual(recalculou, true);
});

test("desconsiderar onholds: pega os códigos BR de qualquer jeito que vierem", () => {
    const ctx = carregar();
    const r = JSON.parse(JSON.stringify(ctx._cfExtrairCodigosBR(
        "br2612345678901\nBR2612345678901, BR2698765432109;texto BR12 x\tBR26AAAA1111BBB")));
    assert.deepStrictEqual(r, ["BR2612345678901", "BR2698765432109", "BR26AAAA1111BBB"]);
});

test("desconsiderar onholds: colar e enviar manda os códigos do fechamento aberto", async () => {
    const t = carregarComDom(async () => ({ ok: true, status: 200, json: async () => ({ success: true, adicionados: 2, ja_estavam: 0, recalculado: false, codigos: [] }) }));
    vm.runInContext(`_cfTranspAtual = "shopee_via"; _cfQuinzena = 2; _cfMes = 9; _cfAno = 2026;
        _cfCarregarIgnorar = () => {}; _cfCarregarOnholdsInfo = () => {};`, t.ctx);
    t.el("cf-ignorar-texto").value = "BR2612345678901 BR2698765432109";
    t.el("cf-ignorar-status");
    await t.ctx._cfAdicionarIgnorar();
    assert.deepStrictEqual(JSON.parse(t.chamadas[0].opts.body),
        { mes: 9, ano: 2026, quinzena: 2, transportadora: "shopee_via", codigos: ["BR2612345678901", "BR2698765432109"] });
});

test("desconsiderar onholds: lista em linhas, fechada por padrão, com busca", () => {
    const ctx = carregar();
    const els = {};
    ctx.document = { getElementById: (id) => (els[id] = els[id] || { id, value: "", innerHTML: "", innerText: "", style: {} }) };
    vm.runInContext(`_cfIgnorar = [{ codigo: "BR2600000001A", criado_em: null }, { codigo: "BR2600000002B", criado_em: null }]`, ctx);
    assert.strictEqual(vm.runInContext("_cfIgnorarAberta", ctx), false);
    ctx._cfAlternarListaIgnorar();
    assert.strictEqual(els["cf-ignorar-lista"].style.display, "");
    assert.strictEqual((els["cf-ignorar-tbody"].innerHTML.match(/<tr>/g) || []).length, 2);
    els["cf-ignorar-busca"].value = "002b";
    ctx._cfRenderListaIgnorar();
    assert.match(els["cf-ignorar-tbody"].innerHTML, /BR2600000002B/);
    assert.doesNotMatch(els["cf-ignorar-tbody"].innerHTML, /BR2600000001A/);
    ctx._cfAlternarListaIgnorar();
    assert.strictEqual(els["cf-ignorar-lista"].style.display, "none");
});

test("texto da tabela de performance sai da tabela da XPT (Infinity vira null no JSON)", () => {
    const ctx = carregar();
    ctx.moedaJS = (n) => "R$ " + String(n).replace(".", ",");
    const via = { semana: [{ ate: 95, inclusivo: true, valor: 1.8 }, { ate: 98, valor: 2 }, { ate: 100, valor: 2.2 }, { ate: null, valor: 2.6 }],
        domingo: [{ ate: 90, inclusivo: true, valor: 2.4 }, { ate: 98, valor: 2.5 }, { ate: null, valor: 2.6 }] };
    const txt = ctx._cfTextoFaixas(via);
    assert.match(txt, /&lt; 100% R\$ 2,2 · = 100% R\$ 2,6/);
    assert.match(txt, /Domingo: ≤ 90% R\$ 2,4 · &lt; 98% R\$ 2,5 · ≥ 98% R\$ 2,6/);
    const cfc = { semana: [{ ate: 95, inclusivo: true, valor: 1.8 }, { ate: 98, valor: 2 }, { ate: 99.5, valor: 2.5 }, { ate: null, valor: 2.6 }], domingo: [] };
    assert.match(ctx._cfTextoFaixas(cfc), /&lt; 99,5% R\$ 2,5 · ≥ 99,5% R\$ 2,6/);
});


test("performance consolidada: uma linha por entregador e dia, com as outras transportadoras", () => {
    const ctx = carregar();
    ctx.moedaJS = (n) => "R$ " + String(n).replace(".", ",");
    const tbody = { innerHTML: "" }, total = { innerText: "" };
    ctx.document = { getElementById: (id) => (id === "cf-perf-tbody" ? tbody : id === "cf-perf-total" ? total : { value: "" }) };
    vm.runInContext(`_cfPerfLinhas = [{ driver: "Fulano de Teste - Vila Teste", dia: "2026-02-17", shopee: 100, onholds: 0,
        outras_prazo: 48, outras_atraso: 2, pct: 98.67, valor: 2.5, fixo: false, pacotes_pagos: 150, total: 375 }]`, ctx);
    ctx._cfRenderPerformance();
    assert.match(tbody.innerHTML, /Fulano de Teste - Vila Teste/);
    assert.match(tbody.innerHTML, /98,67%/);
    assert.match(tbody.innerHTML, /cft-neg">2</);
    assert.match(total.innerText, /1 linha \(entregador × dia\)/);
});

test("tabela nova de performance aparece certa (28/10/2026)", () => {
    const ctx = carregar();
    ctx.moedaJS = (n) => "R$ " + String(n).replace(".", ",");
    const f = { semana: [{ ate: 95, valor: 1.5 }, { ate: 98, valor: 2 }, { ate: null, valor: 2.5 }],
        domingo: [{ ate: 90, valor: 1.8 }, { ate: 98, valor: 2.2 }, { ate: null, valor: 2.6 }] };
    assert.strictEqual(ctx._cfTextoFaixas(f),
        "Seg a sáb: &lt; 95% R$ 1,5 · &lt; 98% R$ 2 · ≥ 98% R$ 2,5. Domingo: &lt; 90% R$ 1,8 · &lt; 98% R$ 2,2 · ≥ 98% R$ 2,6.");
});

test("Ticketlog: lista Não descontar mostra quem está e quanto saiu", () => {
    const ctx = carregar();
    ctx.moedaJS = (n) => "R$ " + n;
    const html = ctx._cfHtmlNaoDescontar({ nao_descontar: [{ id: 3, nome: "Fulano de Teste" }], ignorados: { abastecimentos: 2, total: 150 }, nomes: ["Beltrano"] });
    assert.match(html, /Fulano de Teste/);
    assert.match(html, /_cfTlVoltarDescontar\(3\)/);
    assert.match(html, /2 abastecimento\(s\), R\$ 150 fora/);
    assert.match(html, /<option value="Beltrano">/);
    assert.match(ctx._cfHtmlNaoDescontar({}), /Ninguém na lista/);
});

test("Ticketlog: nome sem conversão vira pendência e salvar grava na Conversão de nomes", async () => {
    const ctx = carregar();
    const html = ctx._cfHtmlTlSemConversao({ sem_conversao: [{ nome: "FULANO SEM CONV", abastecimentos: 2, total: 150 }] });
    assert.match(html, /Nomes sem conversão \(1\)/);
    assert.match(html, /FULANO SEM CONV/);
    assert.strictEqual(ctx._cfHtmlTlSemConversao({ sem_conversao: [] }), "");
    ctx._cfHtmlTlSemConversao({ sem_conversao: [{ nome: "FULANO SEM CONV", abastecimentos: 2, total: 150 }] });
    let corpo = null;
    ctx.document = { getElementById: (id) => (id === "cf-tl-conv-0" ? { value: " Fulano Exemplo - Vila Teste " } : { style: {}, innerHTML: "" }) };
    ctx.fetch = async (u, o) => { if (o && o.method === "POST") corpo = [u, JSON.parse(o.body)]; return { ok: true, status: 200, json: async () => ({}) }; };
    ctx._cfCarregarTicketlog = () => {};
    await ctx._cfTlSalvarConversao(0);
    assert.deepStrictEqual(corpo, ["https://api.teste/admin/nomes-padrao", { nome_origem: "FULANO SEM CONV", nome_sistema: "Fulano Exemplo - Vila Teste" }]);
});

test("performance: salvar polos manda os marcados e o período", async () => {
    const ctx = carregar();
    const caixas = [{ value: "Caçador", checked: true }, { value: "Joaçaba", checked: false }, { value: "Videira", checked: true }];
    ctx.document = { querySelectorAll: () => caixas, getElementById: () => ({ style: {}, innerHTML: "" }) };
    let corpo = null;
    ctx.fetch = async (u, o) => { corpo = [u, o.method, JSON.parse(o.body)]; return { ok: true, json: async () => ({ success: true }) }; };
    ctx._cfCarregarDetalhe = () => {};
    vm.runInContext("_cfMes = 9; _cfAno = 2026; _cfQuinzena = 2;", ctx);
    await ctx._cfSalvarPolosPerf({ disabled: false });
    assert.deepStrictEqual(corpo, ["https://api.teste/admin/fechamento-transportadoras/performance-polos", "PUT",
        { mes: 9, ano: 2026, quinzena: 2, polos: ["Caçador", "Videira"] }]);
});

test("performance: insucessos do dia viram tabela (onhold com motivo, atrasado com as datas)", () => {
    const ctx = carregar();
    const html = ctx._cfHtmlInsucessos([
        { tipo: "Onhold", transportadora: "Shopee Caçador", codigo: "BRX", motivo: "Cliente ausente" },
        { tipo: "Não entregue", transportadora: "Imile", codigo: "I9", deveria: "2026-09-21", entregue: null, cidade: "Vila Teste" },
    ]);
    assert.match(html, /Cliente ausente/);
    assert.match(html, /21\/09\/26/);
    assert.match(html, /não entregue/);
    assert.match(ctx._cfHtmlInsucessos([]), /Nada encontrado/);
});

test("publicar: botão mostra o estado da quinzena e manda publicar/despublicar", async () => {
    const ctx = carregar();
    const els = { "cf-pub-btn": { style: {}, className: "", innerText: "" }, "cf-pub-status": { innerHTML: "" } };
    ctx.document = { getElementById: (id) => els[id] || { style: {}, innerHTML: "" } };
    let resposta = { publicado_em: null };
    const enviados = [];
    ctx.fetch = async (u, o) => { if (o && o.method === "PUT") enviados.push(JSON.parse(o.body)); return { ok: true, json: async () => (o && o.method === "PUT" ? { success: true } : resposta) }; };
    ctx.gcConfirm = (msg, ok) => ok();
    vm.runInContext("_cfMes = 10; _cfAno = 2026; _cfQuinzena = 1;", ctx);
    ctx._cfCarregarPublicacao();
    await new Promise(r => setTimeout(r, 0));
    assert.strictEqual(els["cf-pub-btn"].innerText, "Publicar para os entregadores");
    ctx._cfPublicar();
    await new Promise(r => setTimeout(r, 0));
    assert.deepStrictEqual(enviados[0], { mes: 10, ano: 2026, quinzena: 1, publicar: true });
    resposta = { publicado_em: "2026-10-27T12:00:00Z" };
    ctx._cfCarregarPublicacao();
    await new Promise(r => setTimeout(r, 0));
    assert.strictEqual(els["cf-pub-btn"].innerText, "Despublicar");
    assert.match(els["cf-pub-status"].innerHTML, /Publicado/);
});

test("publicar para alguns: manda só os marcados", async () => {
    const ctx = carregar();
    const caixas = [{ value: "Fulano de Teste - Vila Teste", checked: true }, { value: "Beltrano - Morro", checked: false }];
    ctx.document = { querySelectorAll: () => caixas, getElementById: () => ({ style: {}, innerText: "", innerHTML: "" }) };
    let corpo = null;
    ctx.fetch = async (u, o) => { if (o && o.method === "PUT") corpo = [u, JSON.parse(o.body)]; return { ok: true, json: async () => ({ success: true, selecionados: [], entregadores: [] }) }; };
    vm.runInContext("_cfMes = 10; _cfAno = 2026; _cfQuinzena = 1;", ctx);
    await ctx._cfSalvarPubAlguns({ disabled: false });
    assert.deepStrictEqual(corpo, ["https://api.teste/admin/fechamento-transportadoras/publicacao/entregadores",
        { mes: 10, ano: 2026, quinzena: 1, drivers: ["Fulano de Teste - Vila Teste"] }]);
});

test("registros do entregador: lista o que não conta e o botão certo pra cada um", () => {
    const ctx = carregar();
    const html = ctx._cfHtmlRegistros([
        { codigo: "BRT1", origem: "Pacote faltante", usuario_nome: "Fulano de Teste", onholds: 2, contando: false },
        { codigo: "BRT2", origem: "Devolução fora de rota", usuario_nome: "Fulano de Teste", onholds: 1, contando: true },
    ]);
    assert.match(html, /1 pedido desconsiderado/);
    assert.match(html, /\(2 onholds\)/);
    assert.match(html, /1 contando mesmo assim/);
    assert.match(html, /Contar mesmo assim/);
    assert.match(html, />Desconsiderar</);
    assert.match(ctx._cfHtmlRegistros([]), /nenhum nos onholds/);
});

test("Desconsiderar prazo: lista pra escolher (mais atrasos primeiro, sem os já marcados) e os marcados com Voltar a contar", () => {
    const ctx = carregar();
    const html = ctx._cfHtmlPrazo({
        isentos: [{ driver: "Beltrano Teste - Morro Falso", observacao: "Carro quebrado", criado_em: null }],
        entregadores: [{ driver: "Ciclano Teste - Vila", fora_prazo: 0 }, { driver: "Fulano de Teste - Vila Teste", fora_prazo: 7 },
            { driver: "Beltrano Teste - Morro Falso", fora_prazo: 3 }],
    });
    const opcoes = [...html.matchAll(/<option value="([^"]+)">/g)].map(m => m[1]);
    assert.deepStrictEqual(opcoes, ["Fulano de Teste - Vila Teste", "Ciclano Teste - Vila"]);
    assert.match(html, /Fulano de Teste - Vila Teste \(7 fora do prazo\)/);
    assert.match(html, /Carro quebrado/);
    assert.match(html, /Voltar a contar/);
    assert.match(ctx._cfHtmlPrazo({ isentos: [], entregadores: [] }), /Nenhum entregador com o prazo desconsiderado/);
});

test("Jadlog está na lista do Criar Fechamento como transportadora por anotação", () => {
    const ctx = carregar();
    const j = vm.runInContext("_CF_TRANSPORTADORAS.find(t => t.key === 'jadlog')", ctx);
    assert.ok(j && j.porAnotacao && j.label === "Jadlog");
});

test("onholds sem entregador: resumo por Driver Name e aviso quando a lista ainda não existe", () => {
    const ctx = carregar();
    assert.match(ctx._cfHtmlSemEntregador({ linhas: null }), /Recalcular/);
    const h = ctx._cfHtmlSemEntregador({ linhas: [
        { codigo: "BRTESTE1", dia: "2026-10-05", usuario: "login.teste", xpt: "Caçador", motivo: "Cliente ausente", motivo_sem: "Driver Name sem conversão de nome" },
        { codigo: "BRTESTE2", dia: "2026-10-06", usuario: "login.teste", motivo_sem: "Driver Name sem conversão de nome" },
        { codigo: "BRTESTE3", dia: "2026-10-06", usuario: null, motivo_sem: "Sem Driver Name no arquivo e pedido sem entrega na quinzena" },
    ] });
    assert.ok(h.includes("login.teste <b>2</b>"));
    assert.ok(h.includes("sem Driver Name <b>1</b>"));
    assert.ok(h.includes("BRTESTE3"));
});

test("Desconsiderar pedidos: pega os códigos do texto colado (com número), sem cabeçalho nem repetidos", () => {
    const ctx = carregar();
    const r = ctx._cfExtrairCodigosPedido("CODIGO\nab0001\nAB0001, TESTE-0002; x1 | outro texto");
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), ["AB0001", "TESTE-0002"]);
});

test("Desconsiderados: lista com motivo, filtro por motivo e busca", () => {
    const ctx = carregar();
    const els = { "cf-desc-motivo": { value: "" }, "cf-desc-busca": { value: "" }, "cf-desc-tbody": {}, "cf-desc-contagem": {} };
    ctx.document = { getElementById: (id) => els[id] };
    vm.runInContext(`_cfDesc = ${JSON.stringify({ linhas: [
        { tipo: "Onhold", transportadora: "Shopee Caçador", codigo: "BR0001", dia: "2026-02-17", entregador: "login.teste",
            motivo_chave: "faltante", motivo: "Entregador reportou que o pacote não foi com ele (pacote faltante)", detalhe: "Registrado por Fulano Teste" },
        { tipo: "Pedido", transportadora: "Imile", codigo: "IM0001", dia: "2026-02-18", entregador: "Ciclano Teste",
            motivo_chave: "pedido_manual", motivo: "Pedido colado em Desconsiderar pedidos", situacao: "Entregue atrasado" },
    ], resumo: [] })}`, ctx);
    ctx._cfRenderDesconsiderados();
    assert.match(els["cf-desc-tbody"].innerHTML, /não foi com ele/);
    assert.match(els["cf-desc-tbody"].innerHTML, /17\/02/);
    assert.match(els["cf-desc-tbody"].innerHTML, /Entregue atrasado/);
    els["cf-desc-motivo"].value = "pedido_manual";
    ctx._cfRenderDesconsiderados();
    assert.doesNotMatch(els["cf-desc-tbody"].innerHTML, /BR0001/);
    els["cf-desc-motivo"].value = ""; els["cf-desc-busca"].value = "fulano";
    ctx._cfRenderDesconsiderados();
    assert.match(els["cf-desc-tbody"].innerHTML, /Nada com esse filtro/);
    assert.strictEqual(els["cf-desc-contagem"].innerText, "0 linhas");
});

// Leitura do relatório: o SheetJS roda num Worker (relatório grande travava a página). Aqui,
// um SheetJS de mentira — o de verdade vem do CDN no navegador.
function xlsxFalso(crus, txt) {
    return {
        read: () => ({ SheetNames: ["s"], Sheets: { s: {} } }),
        utils: { sheet_to_json: (_ws, o) => (o.raw ? crus : txt) },
    };
}
const jsonDe = (x) => JSON.parse(JSON.stringify(x));

test("leitura: data vira texto no fuso local, inteiro grande fica inteiro, o resto como o Excel mostra", () => {
    const ctx = carregar();
    const quando = vm.runInContext("new Date(2026, 10, 5, 8, 30, 15, 400)", ctx);
    const grid = ctx._cfGridDeBytes(xlsxFalso(
        [["Codigo", "Quando", "Peso"], [6035740000000001, quando, 0.35]],
        [["Codigo", "Quando", "Peso"], ["6,03574E+15", "05/11/26", "0,35"]]), new Uint8Array(0), false);
    assert.deepStrictEqual(jsonDe(grid), [["Codigo", "Quando", "Peso"], ["6035740000000001", "2026-11-05 08:30:15", "0,35"]]);
});

test("Worker: a fonte roda sozinha (sem nada da página) e devolve o grid; sem biblioteca ou com arquivo ruim, avisa", () => {
    const ctx = carregar();
    const fonte = ctx._cfWorkerFonte();
    assert.match(fonte, /importScripts\("https:\/\/cdn\.jsdelivr\.net\/npm\/xlsx@0\.18\.5\/dist\/xlsx\.full\.min\.js"\)/);
    const rodar = (extra) => {
        const msgs = [];
        const w = { postMessage: (m) => msgs.push(m), TextDecoder, ...extra };
        w.self = w;
        vm.createContext(w);
        vm.runInContext(fonte, w);
        w.onmessage({ data: { buf: new ArrayBuffer(0), csv: false } });
        return jsonDe(msgs);
    };
    assert.deepStrictEqual(rodar({ XLSX: xlsxFalso([["A"], ["1"]], [["A"], ["1"]]) }), [{ grid: [["A"], ["1"]] }]);
    assert.deepStrictEqual(rodar({ importScripts: () => { throw new Error("sem rede"); } }), [{ semLib: true }]);
    assert.deepStrictEqual(rodar({ XLSX: { read: () => { throw new Error("arquivo corrompido"); } } }), [{ erro: "arquivo corrompido" }]);
});

test("_cfLerGrid: usa o Worker; arquivo ruim é erro (não relê na página); sem Worker lê na página; acento consertado", async () => {
    const arquivo = { name: "relatorio.xlsx", arrayBuffer: async () => new ArrayBuffer(0) };
    const comWorker = (resposta) => {
        const ctx = carregar();
        ctx.TextDecoder = TextDecoder;
        ctx.URL = { createObjectURL: () => "blob:teste", revokeObjectURL: () => {} };
        ctx.Blob = class { constructor(p) { this.p = p; } };
        ctx.Worker = class {
            postMessage() { Promise.resolve().then(() => this.onmessage({ data: resposta })); }
            terminate() {}
        };
        return ctx;
    };
    let ctx = comWorker({ grid: [["CÃ³digo"], ["P1"]] });
    assert.deepStrictEqual(jsonDe(await ctx._cfLerGrid(arquivo)), [["Código"], ["P1"]]);
    ctx = comWorker({ erro: "arquivo corrompido" });
    await assert.rejects(ctx._cfLerGrid(arquivo), /arquivo corrompido/);
    // Sem Worker (nem URL/Blob): lê com o XLSX da página.
    ctx = carregar();
    ctx.TextDecoder = TextDecoder;
    ctx.XLSX = xlsxFalso([["CÃ³digo"], ["P2"]], [["CÃ³digo"], ["P2"]]);
    assert.deepStrictEqual(jsonDe(await ctx._cfLerGrid(arquivo)), [["Código"], ["P2"]]);
    ctx = comWorker({ semLib: true });
    ctx.XLSX = xlsxFalso([["X"], ["P3"]], [["X"], ["P3"]]);
    assert.deepStrictEqual(jsonDe(await ctx._cfLerGrid(arquivo)), [["X"], ["P3"]], "biblioteca não carregou no Worker: lê na página");
});

test("aviso de onhold sem Driver Name: quantos pela AT do dia e quantos vão pra quem entregou", () => {
    const ctx = carregar();
    const n = (x) => String(x);
    assert.strictEqual(ctx._cfAvisoSemDriverName({ sem_driver_name: 0 }, n), "");
    assert.strictEqual(ctx._cfAvisoSemDriverName({}, n), "");
    const todos = ctx._cfAvisoSemDriverName({ sem_driver_name: 5, pela_at: 5 }, n);
    assert.match(todos, /5 sem Driver Name no arquivo: 5 pelo entregador da AT do dia/);
    assert.doesNotMatch(todos, /quem entregou/);
    assert.match(ctx._cfAvisoSemDriverName({ sem_driver_name: 5, pela_at: 3 }, n), /2 sem AT do dia, vão pra quem entregou o pedido/);
});

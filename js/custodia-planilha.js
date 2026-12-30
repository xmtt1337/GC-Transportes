// ───── CUSTÓDIA › CONFERÊNCIA POR PLANILHA ─────
// O outro jeito de conferir: em vez de bipar a prateleira, sobe-se uma planilha (os pedidos de
// um cliente, de uma transportadora...) e a tela diz quais daqueles códigos estão em custódia.
//
// A planilha é lida aqui no navegador. A coluna dos códigos é achada sozinha: é a que tem os
// códigos com o texto da regra da empresa no começo ou no fim (custodia.entrada_contem; na GC,
// "TX"). Se errar, a pessoa escolhe outra coluna na lista. Só os códigos vão pro servidor
// (POST /custodia/planilha), que devolve o que está guardado, o que já saiu (com o motivo da
// saída) e o que houve com os outros. O relatório baixado leva as linhas da planilha como
// vieram, mais as colunas da custódia, uma aba pra cada lista.

let _cupAbas = [];          // [{ nome, linhas: [[célula, ...], ...] }] da planilha subida
let _cupArquivoNome = "";
let _cupAba = 0;            // aba usada
let _cupColuna = -1;        // coluna dos códigos
let _cupCabecalho = true;   // a primeira linha é título
let _cupResultado = null;   // resposta do servidor
let _cupLista = "em_custodia";
let _cupBusca = "";
let _cupRegra = null;       // textos da regra da empresa (null = ainda não veio)
let _cupRegraPedido = null; // a promessa do pedido da regra (um só por visita)

// Uma lista pra cada situação, que somam a planilha inteira. "Fora" é o que nem está guardado
// nem saiu: nunca deu entrada, ou foi excluído (com o motivo da exclusão).
const _CUP_LISTAS = [
    { chave: "em_custodia", rotulo: "Em custódia" },
    { chave: "saiu",        rotulo: "Já saíram" },
    { chave: "fora",        rotulo: "Fora da custódia" },
];

// Cabeçalho e células de cada lista (a tela e o relatório usam as mesmas colunas).
const _CUP_COLUNAS = {
    em_custodia: [
        { rotulo: "Observação",   valor: l => l.observacao },
        { rotulo: "Guardado por", valor: l => l.guardado_por },
        { rotulo: "Entrou em",    valor: l => l.entrou_em, classe: "cus-quando" },
    ],
    saiu: [
        { rotulo: "Motivo da saída", valor: l => l.motivo },
        { rotulo: "Saiu por",        valor: l => l.saiu_por },
        { rotulo: "Saiu em",         valor: l => l.saiu_em, classe: "cus-quando" },
    ],
    fora: [
        { rotulo: "Situação", valor: l => _cucSituacao(l) },
        { rotulo: "Motivo",   valor: l => l.motivo },
    ],
};
const _CUP_VAZIO = {
    em_custodia: "Nenhum código da planilha está em custódia.",
    saiu: "Nenhum código da planilha saiu da custódia.",
    fora: "Todos os códigos da planilha estão ou já estiveram na custódia.",
};
// Nome da aba no relatório e o título das colunas da custódia lá dentro.
const _CUP_RELATORIO = {
    em_custodia: { aba: "Em custódia",      colunas: ["Observação da custódia", "Guardado por", "Entrou em"] },
    saiu:        { aba: "Já saíram",        colunas: ["Motivo da saída", "Saiu por", "Saiu em"] },
    fora:        { aba: "Fora da custódia", colunas: ["Situação na custódia", "Motivo"] },
};

function _cupArea() { return document.getElementById("cup-area"); }

function _cupAbrir() {
    _cupCarregarRegra();
    if (_cupResultado) _cupRenderResultado();
    else _cupRenderInicio();
}

// A coluna é achada pela regra da empresa: a leitura da planilha espera ela chegar.
function _cupCarregarRegra() {
    if (!_cupRegraPedido) {
        _cupRegraPedido = fetch(`${API}/custodia/regras`, { headers: { "Authorization": "Bearer " + token } })
            .then(r => r.json())
            .then(d => { _cupRegra = Array.isArray(d && d.entrada_contem) ? d.entrada_contem : []; })
            .catch(() => { _cupRegra = []; _cupRegraPedido = null; });
    }
    return _cupRegraPedido;
}

function _cupRenderInicio(erro) {
    _cupArea().innerHTML = `
        <div class="cuc-inicio">
            <div class="pv-titulo">Conferência por planilha</div>
            <p class="cuc-texto">Suba a planilha dos pedidos: a tela acha a coluna dos códigos e mostra quais estão em custódia.</p>
            <button type="button" class="pv-acao cuc-comecar" onclick="_cupEscolher()">Subir planilha</button>
            <input type="file" id="cup-arquivo" accept=".xlsx,.xls,.csv" style="display:none" onchange="_cupArquivo(this)">
            <div class="cus-msg${erro ? " erro" : ""}" id="cup-msg">${erro ? _cusEsc(erro) : ""}</div>
        </div>`;
}

function _cupEscolher() {
    const campo = document.getElementById("cup-arquivo");
    if (!campo) { _cupRenderInicio(); return _cupEscolher(); }
    campo.value = "";
    campo.click();
}

// ── Ler a planilha ──
function _cupArquivo(input) {
    const arq = input && input.files && input.files[0];
    if (!arq) return;
    _cupArea().innerHTML = `<div class="fechamento-empty">Lendo ${_cusEsc(arq.name)}...</div>`;
    _cupCarregarRegra().then(() => arq.arrayBuffer()).then(buf => {
        let livro;
        if (/\.csv$/i.test(arq.name)) {
            // CSV do Excel brasileiro costuma vir em Windows-1252, não UTF-8.
            let texto;
            try { texto = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
            catch (e) { texto = new TextDecoder("windows-1252").decode(buf); }
            livro = XLSX.read(texto, { type: "string", raw: true });
        } else {
            livro = XLSX.read(buf, { type: "array" });
        }
        const abas = livro.SheetNames.map(nome => ({
            nome,
            linhas: XLSX.utils.sheet_to_json(livro.Sheets[nome], { header: 1, defval: "", raw: false })
                .map(l => l.map(c => String(c == null ? "" : c))),
        }));
        _cupCarregarAbas(abas, arq.name);
    }).catch(() => _cupRenderInicio("Não deu pra ler esta planilha. Use .xlsx, .xls ou .csv."));
}

// Texto da célula como código: sem espaço e em maiúsculas.
function _cupCelula(v) {
    return String(v == null ? "" : v).replace(/\s+/g, "").toUpperCase();
}

// Parece código? Com regra: começa ou termina com um dos textos (o código da GC sempre tem
// "TX" numa das pontas). Sem regra (empresa que não configurou): letras e números juntos,
// comprido como código de rastreio.
function _cupPareceCodigo(v, trechos) {
    const t = _cupCelula(v);
    if (!t) return false;
    const lista = (trechos || []).map(_cupCelula).filter(Boolean);
    if (lista.length) return lista.some(x => t.startsWith(x) || t.endsWith(x));
    return /^[A-Z0-9-]{8,40}$/.test(t) && /\d/.test(t) && /[A-Z]/.test(t);
}

/**
 * A aba e a coluna com mais células que parecem código. A primeira linha é título quando a
 * célula dela nessa coluna não parece código.
 * @return {{aba: number, coluna: number, cabecalho: boolean, achados: number}}
 */
function _cupDetectar(abas, trechos) {
    let melhor = { aba: 0, coluna: -1, cabecalho: true, achados: 0 };
    abas.forEach((aba, ia) => {
        const conta = [];
        aba.linhas.forEach(l => l.forEach((c, ic) => {
            if (_cupPareceCodigo(c, trechos)) conta[ic] = (conta[ic] || 0) + 1;
        }));
        conta.forEach((n, ic) => {
            if (n > melhor.achados) melhor = { aba: ia, coluna: ic, cabecalho: true, achados: n };
        });
    });
    if (melhor.coluna >= 0) {
        const primeira = (abas[melhor.aba].linhas[0] || [])[melhor.coluna];
        melhor.cabecalho = !_cupPareceCodigo(primeira, trechos);
    }
    return melhor;
}

/**
 * As linhas de dados com o código de cada uma. Com regra, só as células que parecem código
 * (linha de total, em branco ou título no meio ficam de fora); se a coluna escolhida não tem
 * nenhuma, vale todo texto não vazio dela.
 * @return {{linha: string[], codigo: string}[]}
 */
function _cupLinhasComCodigo(linhas, coluna, cabecalho, trechos) {
    const dados = (cabecalho ? linhas.slice(1) : linhas)
        .map(l => ({ linha: l, codigo: _cupCelula(l[coluna]) }))
        .filter(x => x.codigo);
    const parecem = dados.filter(x => _cupPareceCodigo(x.codigo, trechos));
    return parecem.length ? parecem : dados;
}

function _cupLetra(i) {
    let s = "";
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
}

// Títulos das colunas da aba: o da planilha, ou "Coluna B" quando não tem.
function _cupTitulos(aba, cabecalho) {
    const largura = aba.linhas.reduce((m, l) => Math.max(m, l.length), 0);
    const primeira = aba.linhas[0] || [];
    return Array.from({ length: largura }, (_, i) =>
        (cabecalho && String(primeira[i] || "").trim()) || `Coluna ${_cupLetra(i)}`);
}

function _cupCarregarAbas(abas, nome) {
    _cupAbas = abas || [];
    _cupArquivoNome = nome || "";
    _cupResultado = null;
    _cupLista = "em_custodia";
    _cupBusca = "";
    if (!_cupAbas.some(a => a.linhas.length)) return _cupRenderInicio("A planilha está vazia.");
    const d = _cupDetectar(_cupAbas, _cupRegra || []);
    if (d.coluna < 0) {
        const regra = (_cupRegra || []).length ? ` com ${(_cupRegra || []).map(t => `"${t}"`).join(" ou ")} no começo ou no fim` : "";
        return _cupRenderInicio(`Não achei a coluna dos códigos${regra} nesta planilha.`);
    }
    _cupAba = d.aba;
    _cupColuna = d.coluna;
    _cupCabecalho = d.cabecalho;
    _cupConferir();
}

// A pessoa escolheu outra coluna na lista.
function _cupTrocarColuna(valor) {
    const i = parseInt(valor, 10);
    if (!Number.isFinite(i) || i === _cupColuna) return;
    _cupColuna = i;
    const primeira = (_cupAbas[_cupAba].linhas[0] || [])[i];
    _cupCabecalho = !_cupPareceCodigo(primeira, _cupRegra || []);
    _cupConferir();
}

function _cupConferir() {
    const aba = _cupAbas[_cupAba];
    const codigos = [...new Set(_cupLinhasComCodigo(aba.linhas, _cupColuna, _cupCabecalho, _cupRegra || []).map(x => x.codigo))];
    if (!codigos.length) return _cupRenderInicio("A coluna escolhida não tem nenhum código.");
    _cupArea().innerHTML = `<div class="fechamento-empty">Conferindo ${codigos.length} código${codigos.length === 1 ? "" : "s"}...</div>`;
    fetch(`${API}/custodia/planilha`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ codigos })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) { _cusPedirPoloSe(d); return _cupRenderInicio(d.error || "Não foi possível conferir."); }
        _cupResultado = d;
        _cupRenderResultado();
    })
    .catch(() => _cupRenderInicio("Erro ao conectar com o servidor."));
}

// ── Resultado ──
function _cupRenderResultado() {
    const r = _cupResultado;
    const t = r.totais || {};
    const aba = _cupAbas[_cupAba];
    const titulos = _cupTitulos(aba, _cupCabecalho);
    const opcoes = titulos.map((nome, i) =>
        `<option value="${i}"${i === _cupColuna ? " selected" : ""}>${_cusEsc(nome)} (coluna ${_cupLetra(i)})</option>`).join("");
    const kpi = (rotulo, valor) =>
        `<div class="pv-kpi"><span class="pv-kpi-rot">${rotulo}</span><span class="pv-kpi-val">${valor}</span></div>`;

    _cupArea().innerHTML = `
        <div class="cuc-cab">
            <div class="cuc-cab-txt">Planilha <b>${_cusEsc(_cupArquivoNome)}</b>${_cupAbas.length > 1 ? `, aba ${_cusEsc(aba.nome)}` : ""}</div>
            <div class="cuc-acoes">
                <button type="button" class="pv-acao" onclick="_cupEscolher()">Trocar planilha</button>
                <button type="button" class="pv-acao" onclick="_cupBaixar()">Baixar relatório</button>
            </div>
            <input type="file" id="cup-arquivo" accept=".xlsx,.xls,.csv" style="display:none" onchange="_cupArquivo(this)">
        </div>
        <label class="cup-coluna">
            <span class="cus-obs-rot">Coluna dos códigos</span>
            <select class="fech-select" id="cup-coluna" onchange="_cupTrocarColuna(this.value)">${opcoes}</select>
        </label>
        <div class="pv-kpis cus-kpis">
            ${kpi("Na planilha", t.planilha || 0)}
            ${kpi("Em custódia", t.em_custodia || 0)}
            ${kpi("Já saíram", t.saiu || 0)}
            ${kpi("Fora da custódia", t.fora || 0)}
        </div>
        <div class="cus-barra">
            <div class="filtro-tabs" id="cup-abas"></div>
            <div class="cus-barra-dir">
                <input type="text" id="cup-busca" class="cus-busca" placeholder="Buscar código"
                       oninput="_cupFiltrar(this.value)" autocomplete="off" spellcheck="false">
            </div>
        </div>
        <table class="ant-hist-table cus-tabela">
            <thead id="cup-thead"></thead>
            <tbody id="cup-tbody"></tbody>
        </table>`;
    document.getElementById("cup-busca").value = _cupBusca;
    _cupPintarLista();
}

function _cupTrocarLista(chave) {
    _cupLista = chave;
    _cupPintarLista();
}

function _cupFiltrar(v) {
    _cupBusca = String(v || "").trim().toUpperCase();
    _cupPintarLista();
}

function _cupPintarLista() {
    const r = _cupResultado || {};
    document.getElementById("cup-abas").innerHTML = _CUP_LISTAS.map(a =>
        `<button type="button" class="filtro-tab${_cupLista === a.chave ? " active" : ""}" onclick="_cupTrocarLista('${a.chave}')">${
            a.rotulo}<span class="cus-conta">${(r[a.chave] || []).length}</span></button>`).join("");

    const cols = _CUP_COLUNAS[_cupLista];
    document.getElementById("cup-thead").innerHTML =
        `<tr><th>Código</th>${cols.map(c => `<th>${c.rotulo}</th>`).join("")}</tr>`;

    const bruto = r[_cupLista] || [];
    const lista = _cupBusca ? bruto.filter(l => String(l.codigo || "").includes(_cupBusca)) : bruto;
    const colunas = cols.length + 1;
    if (!lista.length) {
        document.getElementById("cup-tbody").innerHTML = `<tr><td colspan="${colunas}" class="cus-vazio">${
            _cupBusca ? "Nenhum código com essa busca." : _CUP_VAZIO[_cupLista]}</td></tr>`;
        return;
    }
    const mostrar = lista.slice(0, 300);
    document.getElementById("cup-tbody").innerHTML = mostrar.map(l => `
        <tr>
            ${_cusTdCodigo(l.codigo)}
            ${cols.map(c => _cusTdTexto(c.rotulo, c.valor(l), c.classe)).join("")}
        </tr>`).join("") + (lista.length > mostrar.length
        ? `<tr><td colspan="${colunas}" class="cus-vazio">+ ${lista.length - mostrar.length} não mostrados — o relatório baixado tem todos</td></tr>`
        : "");
}

// ── Relatório ──
/**
 * As abas do relatório, uma por lista: as linhas da planilha como vieram (todas as colunas),
 * mais as colunas da custódia no fim. Linha repetida da planilha sai repetida.
 * @return {{em_custodia: Array[], saiu: Array[], fora: Array[]}} linhas pra aoa_to_sheet, título primeiro
 */
function _cupLinhasRelatorio() {
    const r = _cupResultado || {};
    const aba = _cupAbas[_cupAba];
    const titulos = _cupTitulos(aba, _cupCabecalho);
    const largura = titulos.length;
    const onde = new Map();   // código → [lista, linha do servidor]
    const saida = {};
    for (const { chave } of _CUP_LISTAS) {
        (r[chave] || []).forEach(l => onde.set(l.codigo, [chave, l]));
        saida[chave] = [[...titulos, ..._CUP_RELATORIO[chave].colunas]];
    }
    for (const { linha, codigo } of _cupLinhasComCodigo(aba.linhas, _cupColuna, _cupCabecalho, _cupRegra || [])) {
        const achado = onde.get(codigo);
        if (!achado) continue;
        const [chave, l] = achado;
        const base = Array.from({ length: largura }, (_, i) => linha[i] == null ? "" : linha[i]);
        saida[chave].push([...base, ..._CUP_COLUNAS[chave].map(c => c.valor(l) || "")]);
    }
    return saida;
}

function _cupBaixar() {
    if (!_cupResultado) return;
    const linhas = _cupLinhasRelatorio();
    const wb = XLSX.utils.book_new();
    for (const { chave } of _CUP_LISTAS) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas[chave]), _CUP_RELATORIO[chave].aba);
    }
    const base = String(_cupArquivoNome || "planilha").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "");
    XLSX.writeFile(wb, `Custodia_${base}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

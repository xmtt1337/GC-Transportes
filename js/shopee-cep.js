// ───── OPERAÇÃO › TRANSPORTADORAS › SHOPEE › CEP DOS PEDIDOS ─────
// Desde 02/12/2026 o export de pedidos do SPX (export_forward_order / export_return_order) não
// traz mais Zipcode Name, Postal Code, nome, endereço nem latitude/longitude: as colunas sumiram.
// O Fechamento tirava a cidade desse CEP e agora recusa o arquivo sem ele.
//
// O CEP de cada pedido continua no Romaneio da AT (Atribuição de Entrega › Horário de Criação =
// o intervalo › Select All in All Pages › Exportar Romaneio: "NÚMERO DO PEDIDO" + "CEP"). Aqui:
//   - solta o(s) Romaneio(s) e o export de pedidos (ou cola os códigos);
//   - o CEP sai primeiro dos arquivos soltos e, do que faltar, do histórico do sistema
//     (POST /shopee-cep/buscar: Romaneios que o macro já gravou — em 02/12 só Caçador);
//   - baixa CODIGO;CEP e o próprio export com Zipcode Name e Postal Code de volta.
// O "Exportar AT" (Br Assignment Task) também serve, mas o Zipcode dele é a LISTA de CEPs da AT
// inteira: só vale para AT de um CEP só. Dos arquivos, só os códigos sem CEP vão ao servidor.

const _SCEP_RE_COD = /^BR\d{8,}[A-Z]?$/i;
const _SCEP_COL_PEDIDO = ["order id", "sls tracking number", "spx tracking number", "spx tn"];
const _SCEP_PARTE = 5000; // códigos por chamada ao sistema

const _scep = {
    fontes: [],      // [{nome, tipo: "romaneio"|"at", ceps: Map(código → CEP 8 dígitos)}]
    pedidos: null,   // {nome, formato: "csv"|"xlsx", grid, sep, eol, bom, pos, wb, ws, codigos}
    resultado: null, // {codigos, mapa, origem: {arquivos, sistema}, avisoSistema}
    buscando: false,
};

// ── funções puras (testes em testes/shopee-cep.test.js) ─────────────────────

const _scepNorm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();

/** Um CEP só, 8 dígitos ("89000-001" → "89000001"); lista de CEPs ou lixo → "". */
function _scepCepUnico(v) {
    const partes = String(v ?? "").split(/[,;|]+/).map(p => p.replace(/\D/g, "")).filter(Boolean);
    if (partes.length !== 1) return "";
    const d = partes[0];
    if (d.length === 8) return d;
    if (d.length === 7) return "0" + d; // o Excel come o zero da frente
    return "";
}

const _scepCepComTraco = c => (c && c.length === 8 ? `${c.slice(0, 5)}-${c.slice(5)}` : c || "");

/** CSV → linhas (aspas, aspas dobradas e quebra de linha dentro de aspas). Separador pela 1ª linha. */
function _scepLerCsv(texto) {
    let t = String(texto ?? "");
    const bom = t.charCodeAt(0) === 0xFEFF;
    if (bom) t = t.slice(1);
    const fim = t.search(/\r?\n/);
    const primeira = fim < 0 ? t : t.slice(0, fim);
    const sep = (primeira.match(/;/g) || []).length > (primeira.match(/,/g) || []).length ? ";" : ",";
    const eol = /\r\n/.test(t.slice(0, (fim < 0 ? 0 : fim) + 2)) ? "\r\n" : "\n";
    const linhas = [];
    let linha = [], campo = "", aspas = false;
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (aspas) {
            if (c === '"') {
                if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
            } else campo += c;
        } else if (c === '"') aspas = true;
        else if (c === sep) { linha.push(campo); campo = ""; }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && t[i + 1] === "\n") i++;
            linha.push(campo); linhas.push(linha); linha = []; campo = "";
        } else campo += c;
    }
    if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
    return { linhas, sep, eol, bom };
}

/** Linhas → CSV, com aspas só onde precisa (o resto sai igual ao que entrou). */
function _scepEscreverCsv(linhas, sep = ",", eol = "\r\n", bom = true) {
    const q = v => {
        const s = String(v ?? "");
        return /["\r\n]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return (bom ? "﻿" : "") + linhas.map(l => l.map(q).join(sep)).join(eol) + eol;
}

/** O que é o arquivo, pelo cabeçalho (procura nas 10 primeiras linhas). */
function _scepClassificar(grid) {
    for (let i = 0; i < Math.min(grid.length, 10); i++) {
        const cab = (grid[i] || []).map(_scepNorm);
        const pedido = cab.indexOf("numero do pedido"), cep = cab.indexOf("cep");
        if (pedido >= 0 && cep >= 0) return { tipo: "romaneio", cab: i, col: pedido, colCep: cep };
        const spx = cab.indexOf("spx tracking num"), zip = cab.indexOf("zipcode");
        if (spx >= 0 && zip >= 0) return { tipo: "at", cab: i, col: spx, colCep: zip };
        for (const nome of _SCEP_COL_PEDIDO) {
            const col = cab.indexOf(nome);
            if (col < 0) continue;
            const temBR = grid.slice(i + 1, i + 60).some(l => _SCEP_RE_COD.test(String((l || [])[col] ?? "").trim()));
            if (temBR) return { tipo: "pedidos", cab: i, col };
        }
    }
    const algum = grid.some(l => (l || []).some(v => _SCEP_RE_COD.test(String(v ?? "").trim())));
    return algum ? { tipo: "codigos" } : null;
}

/** Romaneio / AT → Map(código → CEP). Linha sem código ou com lista de CEPs fica de fora. */
function _scepCepsDe(grid, pos) {
    const m = new Map();
    for (let i = pos.cab + 1; i < grid.length; i++) {
        const l = grid[i] || [];
        const cod = String(l[pos.col] ?? "").trim().toUpperCase();
        const cep = _scepCepUnico(l[pos.colCep]);
        if (cod && cep && !m.has(cod)) m.set(cod, cep);
    }
    return m;
}

/** Códigos de uma coluna, sem repetir, na ordem do arquivo. */
function _scepCodigosDaColuna(grid, pos) {
    const s = new Set();
    for (let i = pos.cab + 1; i < grid.length; i++) {
        const cod = String(((grid[i] || [])[pos.col]) ?? "").trim().toUpperCase();
        if (cod) s.add(cod);
    }
    return [...s];
}

/** Códigos BR soltos num texto colado (ou em qualquer célula). */
function _scepCodigosDoTexto(texto) {
    return [...new Set(String(texto ?? "").toUpperCase().match(/\bBR\d{8,}[A-Z]?\b/g) || [])];
}

/** CEP dos arquivos soltos: o primeiro arquivo que tiver o código vence. */
function _scepCepsLocais(codigos, fontes) {
    const mapa = new Map();
    for (const c of codigos) {
        for (const f of fontes) {
            const cep = f.ceps.get(c);
            if (cep) { mapa.set(c, cep); break; }
        }
    }
    return mapa;
}

/**
 * O export de pedidos com o CEP de volta: preenche (ou cria no fim) "Zipcode Name" (8 dígitos) e
 * "Postal Code" (00000-000), como o export trazia antes. Célula que já tinha CEP fica como está.
 */
function _scepCompletarGrid(grid, pos, mapa) {
    const out = grid.map(l => (l || []).slice());
    const cab = out[pos.cab];
    const nomes = cab.map(_scepNorm);
    let largura = 0;
    for (const l of out) largura = Math.max(largura, l.length);
    let iZip = nomes.indexOf("zipcode name");
    if (iZip < 0) { iZip = largura; largura++; }
    let iPostal = nomes.indexOf("postal code");
    if (iPostal < 0) { iPostal = largura; largura++; }
    for (const l of out) while (l.length < largura) l.push("");
    cab[iZip] = cab[iZip] || "Zipcode Name";
    cab[iPostal] = cab[iPostal] || "Postal Code";
    let preenchidos = 0;
    for (let i = pos.cab + 1; i < out.length; i++) {
        const l = out[i];
        const cep = mapa.get(String(l[pos.col] ?? "").trim().toUpperCase());
        if (!cep) continue;
        let mudou = false;
        if (!String(l[iZip]).trim()) { l[iZip] = cep; mudou = true; }
        if (!String(l[iPostal]).trim()) { l[iPostal] = _scepCepComTraco(cep); mudou = true; }
        if (mudou) preenchidos++;
    }
    return { grid: out, iZip, iPostal, preenchidos };
}

/** Relatório CODIGO;CEP (todos os códigos; sem CEP fica vazio). */
function _scepRelatorio(codigos, mapa) {
    const linhas = ["CODIGO;CEP", ...codigos.map(c => `${c};${_scepCepComTraco(mapa.get(c) || "")}`)];
    return "﻿" + linhas.join("\r\n") + "\r\n";
}

// ── tela ─────────────────────────────────────────────────────────────────────

function abrirShopeeCep(event) {
    if (event) event.preventDefault();
    mostrarTela("tela-shopee-cep");
    const area = document.getElementById("scep-upload-area");
    area.ondragover  = e => { e.preventDefault(); area.classList.add("drag-over"); };
    area.ondragleave = () => area.classList.remove("drag-over");
    area.ondrop      = e => {
        e.preventDefault();
        area.classList.remove("drag-over");
        _scepReceber([...e.dataTransfer.files]);
    };
    _scepRender();
}

const _scepEsc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const _scepN = n => Number(n || 0).toLocaleString("pt-BR");

function _scepStatus(msg, tipo) {
    const el = document.getElementById("scep-status");
    el.className = "scep-status" + (tipo ? ` scep-${tipo}` : "");
    el.innerHTML = msg || "";
}

function _scepArquivos(input) {
    _scepReceber([...input.files]);
    input.value = "";
}

// ignoreBOM: o BOM fica no texto, o _scepLerCsv anota e o export volta com ele (sem isso o
// arquivo devolvido sairia diferente do que a Shopee mandou).
function _scepTexto(bytes) {
    try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
    catch { return new TextDecoder("windows-1252").decode(bytes); }
}

async function _scepLer(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.(csv|txt)$/i.test(file.name)) {
        const r = _scepLerCsv(_scepTexto(bytes));
        return { formato: "csv", grid: r.linhas, sep: r.sep, eol: r.eol, bom: r.bom };
    }
    const wb = XLSX.read(bytes, { type: "array" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false, blankrows: true });
    return { formato: "xlsx", grid, wb, ws };
}

async function _scepReceber(arquivos) {
    if (!arquivos.length) return;
    const avisos = [];
    for (const file of arquivos) {
        _scepStatus(`Lendo ${_scepEsc(file.name)}...`);
        try {
            const arq = await _scepLer(file);
            const pos = _scepClassificar(arq.grid);
            if (!pos) { avisos.push(`${_scepEsc(file.name)}: não achei código de pedido (BR...).`); continue; }
            if (pos.tipo === "romaneio" || pos.tipo === "at") {
                const ceps = _scepCepsDe(arq.grid, pos);
                if (!ceps.size) {
                    avisos.push(pos.tipo === "at"
                        ? `${_scepEsc(file.name)}: é o "Exportar AT", que traz a lista de CEPs da AT inteira; nenhuma AT tinha um CEP só. Use o "Exportar Romaneio".`
                        : `${_scepEsc(file.name)}: o Romaneio veio sem CEP.`);
                    continue;
                }
                _scep.fontes = _scep.fontes.filter(f => f.nome !== file.name);
                _scep.fontes.push({ nome: file.name, tipo: pos.tipo, ceps });
            } else if (pos.tipo === "pedidos") {
                _scep.pedidos = { ...arq, nome: file.name, pos, codigos: _scepCodigosDaColuna(arq.grid, pos) };
            } else {
                // Arquivo qualquer com códigos BR: vão para a caixa de códigos colados.
                const campo = document.getElementById("scep-codigos");
                const codigos = _scepCodigosDoTexto(arq.grid.map(l => (l || []).join(" ")).join("\n"));
                campo.value = [...new Set([..._scepCodigosDoTexto(campo.value), ...codigos])].join("\n");
            }
        } catch (err) {
            avisos.push(`${_scepEsc(file.name)}: não foi possível ler (${_scepEsc(err.message)}).`);
        }
    }
    _scep.resultado = null;
    _scepRender();
    _scepStatus(avisos.join("<br>"), avisos.length ? "erro" : "");
}

function _scepTirarFonte(i) {
    _scep.fontes.splice(i, 1);
    _scep.resultado = null;
    _scepRender();
}

function _scepTirarPedidos() {
    _scep.pedidos = null;
    _scep.resultado = null;
    _scepRender();
}

function _scepMudouTexto() {
    if (!_scep.resultado) return;
    _scep.resultado = null;
    _scepRender();
}

/** Os códigos que vão no relatório: o export, senão os colados, senão os dos Romaneios. */
function _scepCodigosAlvo() {
    if (_scep.pedidos) return _scep.pedidos.codigos;
    const colados = _scepCodigosDoTexto(document.getElementById("scep-codigos").value);
    if (colados.length) return colados;
    const todos = new Set();
    for (const f of _scep.fontes) for (const c of f.ceps.keys()) todos.add(c);
    return [...todos];
}

async function _scepBuscar() {
    if (_scep.buscando) return;
    const codigos = _scepCodigosAlvo();
    if (!codigos.length) return _scepStatus("Solte o Romaneio e o export de pedidos, ou cole os códigos.", "erro");
    _scep.buscando = true;
    _scepRender();
    const mapa = _scepCepsLocais(codigos, _scep.fontes);
    const doArquivo = mapa.size;
    const faltam = codigos.filter(c => !mapa.has(c));
    let doSistema = 0, avisoSistema = "";
    try {
        for (let i = 0; i < faltam.length; i += _SCEP_PARTE) {
            _scepStatus(`Procurando no sistema o CEP de ${_scepN(faltam.length)} pedido(s)... ${_scepN(i)} de ${_scepN(faltam.length)}`);
            const r = await fetch(`${API}/shopee-cep/buscar`, {
                method: "POST",
                headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ codigos: faltam.slice(i, i + _SCEP_PARTE) }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
            for (const it of d.itens || []) {
                if (it.cep && !mapa.has(it.codigo)) { mapa.set(it.codigo, it.cep); doSistema++; }
            }
        }
    } catch (err) {
        avisoSistema = `O sistema não respondeu (${_scepEsc(err.message)}); ficou só o CEP dos arquivos.`;
    }
    _scep.buscando = false;
    _scep.resultado = { codigos, mapa, origem: { arquivos: doArquivo, sistema: doSistema }, avisoSistema };
    _scepStatus(avisoSistema, avisoSistema ? "erro" : "");
    _scepRender();
}

function _scepBaixarTexto(texto, nome) {
    const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function _scepHoje() {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
}

function _scepBaixarRelatorio() {
    const r = _scep.resultado;
    if (!r) return;
    _scepBaixarTexto(_scepRelatorio(r.codigos, r.mapa), `CEP_pedidos_Shopee_${_scepHoje()}.csv`);
}

function _scepBaixarPedidos() {
    const r = _scep.resultado, p = _scep.pedidos;
    if (!r || !p) return;
    const base = p.nome.replace(/\.[^.]+$/, "");
    const c = _scepCompletarGrid(p.grid, p.pos, r.mapa);
    if (p.formato === "csv") {
        _scepBaixarTexto(_scepEscreverCsv(c.grid, p.sep, p.eol, p.bom), `${base}_com_CEP.csv`);
        return;
    }
    // .xlsx: só as células das duas colunas de CEP mudam; o resto da planilha fica como veio.
    const ws = p.ws, faixa = XLSX.utils.decode_range(ws["!ref"]);
    for (let i = 0; i < c.grid.length; i++) {
        for (const col of [c.iZip, c.iPostal]) {
            const novo = c.grid[i][col];
            if (novo === "" || String(novo) === String(((p.grid[i] || [])[col]) ?? "")) continue;
            ws[XLSX.utils.encode_cell({ r: faixa.s.r + i, c: faixa.s.c + col })] = { t: "s", v: String(novo) };
        }
    }
    faixa.e.c = Math.max(faixa.e.c, faixa.s.c + c.iZip, faixa.s.c + c.iPostal);
    ws["!ref"] = XLSX.utils.encode_range(faixa);
    XLSX.writeFile(p.wb, `${base}_com_CEP.xlsx`);
}

function _scepRender() {
    const lista = document.getElementById("scep-arquivos");
    if (!lista) return;
    const linhas = _scep.fontes.map((f, i) => `
        <div class="scep-arq">
            <span class="scep-tipo">${f.tipo === "romaneio" ? "Romaneio" : "AT"}</span>
            <span class="scep-nome" title="${_scepEsc(f.nome)}">${_scepEsc(f.nome)}</span>
            <span class="scep-qtd">${_scepN(f.ceps.size)} pedidos com CEP</span>
            <button type="button" class="mac-link" onclick="_scepTirarFonte(${i})">Tirar</button>
        </div>`);
    if (_scep.pedidos) linhas.push(`
        <div class="scep-arq">
            <span class="scep-tipo">Pedidos</span>
            <span class="scep-nome" title="${_scepEsc(_scep.pedidos.nome)}">${_scepEsc(_scep.pedidos.nome)}</span>
            <span class="scep-qtd">${_scepN(_scep.pedidos.codigos.length)} pedidos</span>
            <button type="button" class="mac-link" onclick="_scepTirarPedidos()">Tirar</button>
        </div>`);
    lista.innerHTML = linhas.join("");
    lista.style.display = linhas.length ? "" : "none";
    document.getElementById("scep-colar").style.display = _scep.pedidos ? "none" : "";

    const btn = document.getElementById("scep-btn-buscar");
    btn.disabled = _scep.buscando;
    btn.textContent = _scep.buscando ? "Buscando..." : "Buscar CEP";

    const res = document.getElementById("scep-resultado");
    const r = _scep.resultado;
    if (!r) { res.style.display = "none"; res.innerHTML = ""; return; }
    const sem = r.codigos.filter(c => !r.mapa.has(c));
    const origem = [];
    if (r.origem.arquivos) origem.push(`dos arquivos: ${_scepN(r.origem.arquivos)}`);
    if (r.origem.sistema) origem.push(`do sistema: ${_scepN(r.origem.sistema)}`);
    const MOSTRAR = 300;
    res.innerHTML = `
        <div class="scep-resumo">
            <span><strong>${_scepN(r.codigos.length)}</strong> pedidos</span>
            <span class="scep-ok"><strong>${_scepN(r.mapa.size)}</strong> com CEP</span>
            ${sem.length ? `<span class="scep-pend"><strong>${_scepN(sem.length)}</strong> sem CEP</span>` : ""}
            ${origem.length ? `<span class="scep-origem">${origem.join(" · ")}</span>` : ""}
        </div>
        <div class="scep-acoes">
            <button type="button" class="mac-link" onclick="_scepBaixarRelatorio()">Baixar relatório (CODIGO;CEP)</button>
            ${_scep.pedidos ? `<button type="button" class="mac-link" onclick="_scepBaixarPedidos()">Baixar o export com CEP</button>` : ""}
        </div>
        ${sem.length ? `
        <div class="scep-sem">
            <div class="scep-sem-titulo">Sem CEP (${_scepN(sem.length)})</div>
            <div class="scep-sem-ajuda">Não estão nos arquivos soltos nem no histórico do sistema. Exporte o Romaneio das ATs de mais dias (o pedido pode ter entrado numa AT antes do intervalo) e solte aqui também.</div>
            <div class="scep-sem-lista">${sem.slice(0, MOSTRAR).map(c => `<span>${_scepEsc(c)}</span>`).join("")}</div>
            ${sem.length > MOSTRAR ? `<div class="scep-sem-ajuda">e mais ${_scepN(sem.length - MOSTRAR)} (todos estão no relatório, com o CEP vazio).</div>` : ""}
        </div>` : ""}`;
    res.style.display = "";
}

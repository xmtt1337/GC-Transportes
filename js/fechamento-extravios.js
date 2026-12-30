// ───── FECHAMENTO › FECHAMENTO DE EXTRAVIOS ─────
// Extravios e multas que caem na quinzena: linhas da planilha de extravios do site com
// "Data desconto" = Q1/Q2 + mês (Q2Set...). Por entregador (nome padrão, igual ao Ticketlog),
// marcando quem tem desconto mas não tem fechamento (nenhum pacote) na quinzena — esse
// desconto não tem de onde sair. Backend: GET /extravios-quinzena.
const _FX_API = () => `${API}/admin/fechamento-transportadoras`;
let _fxMes = new Date().getMonth() + 1;
let _fxAno = new Date().getFullYear();
let _fxQuinzena = null;
let _fxDados = null;
let _fxFiltro = "";
let _fxCategoria = "";   // "" | entregador | gc_interno | terceirizada
const _FX_CATEGORIAS = { entregador: "Entregadores", gc_interno: "GC Interno", terceirizada: "Terceirizada" };
let _fxReq = 0;

function _fxEsc(t) {
    return String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function _fxNum(n) {
    return Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function _fxChave(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function abrirExtraviosFechamento(event) {
    if (event) event.preventDefault();
    xmPreencherAnos(document.getElementById("fx-ano"), 1, _fxAno); // até o ano que vem (js/anos.js)
    document.getElementById("fx-mes").value = _fxMes;
    mostrarTela("tela-extravios-fechamento");
    if (_fxQuinzena) _fxCarregar();
}

function _fxPeriodoMudou() {
    _fxMes = parseInt(document.getElementById("fx-mes").value);
    _fxAno = parseInt(document.getElementById("fx-ano").value);
    if (_fxQuinzena) _fxCarregar();
}

function _fxSelecionarQuinzena(q) {
    _fxQuinzena = q;
    document.getElementById("fx-btn-1q").classList.toggle("active", q === 1);
    document.getElementById("fx-btn-2q").classList.toggle("active", q === 2);
    _fxCarregar();
}

function _fxCarregar() {
    const el = document.getElementById("fx-conteudo");
    const req = ++_fxReq;
    el.innerHTML = `<div class="fechamento-empty">Lendo a planilha de extravios...</div>`;
    fetch(`${_FX_API()}/extravios-quinzena?mes=${_fxMes}&ano=${_fxAno}&quinzena=${_fxQuinzena}`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(d => {
        if (req !== _fxReq) return;
        if (d.error) {
            // planilha fora do ar ou fonte errada: dá pra trocar a fonte daqui mesmo
            el.innerHTML = `<div class="cft-erro">${_fxEsc(d.error)}</div>
                <div class="cft-barra"><button class="cft-btn" onclick="_fxAbrirFonte()">Fonte: planilha e aba</button></div>
                <div id="fx-fonte" class="cft-regras" style="display:none"></div>`;
            return;
        }
        _fxDados = d;
        _fxRender();
    }).catch(() => { if (req === _fxReq) el.innerHTML = `<div class="cft-erro">Erro ao carregar os extravios.</div>`; });
}

// Situação de cada entregador: sem conversão (responsável não achou entregador),
// sem fechamento (tem desconto mas nenhum pacote na quinzena) ou ok.
function _fxSituacao(r) {
    if (r.categoria && r.categoria !== "entregador") return { k: r.categoria, t: _FX_CATEGORIAS[r.categoria] };
    if (r.sem_conversao) return { k: "sem_conversao", t: "Responsável sem entregador" };
    if (!r.tem_fechamento) return { k: "sem_fechamento", t: "Sem fechamento na quinzena" };
    return { k: "ok", t: "No fechamento" };
}

function _fxRender() {
    const d = _fxDados, t = d.totais;
    const el = document.getElementById("fx-conteudo");
    el.innerHTML = `<div id="fx-fonte" class="cft-regras" style="display:none"></div>` + `
        <div class="cft-kpis">
            <div class="cft-kpi"><div class="cft-kpi-valor">${t.linhas.toLocaleString("pt-BR")}</div><div class="cft-kpi-rotulo">Extravios e multas · ${_fxEsc(d.codigo_quinzena)}</div></div>
            ${Object.entries(_FX_CATEGORIAS).map(([c, rot]) => { const x = (t.por_categoria || {})[c] || { responsaveis: 0, total: 0, linhas: 0 };
                return `<div class="cft-kpi" title="${x.linhas} linha(s), ${x.responsaveis} ${c === "entregador" ? "entregador(es)" : "responsável(is)"}"><div class="cft-kpi-valor cft-neg">${_fxNum(x.total)}</div><div class="cft-kpi-rotulo">${rot} · ${x.linhas} linha(s)</div></div>`; }).join("")}
            <div class="cft-kpi"><div class="cft-kpi-valor${t.sem_fechamento.entregadores ? " cft-aviso" : ""}">${t.sem_fechamento.entregadores} · ${_fxNum(t.sem_fechamento.total)}</div><div class="cft-kpi-rotulo">Sem fechamento na quinzena</div></div>
            <div class="cft-kpi"><div class="cft-kpi-valor${t.sem_conversao.entregadores ? " cft-aviso" : ""}">${t.sem_conversao.entregadores} · ${_fxNum(t.sem_conversao.total)}</div><div class="cft-kpi-rotulo">Responsável sem entregador</div></div>
        </div>
        <div class="cft-ajuda" style="margin-bottom:10px">Extravios com "Data desconto" desta quinzena (<b style="color:#c9d1d9">${_fxEsc(d.codigo_quinzena)}</b>)${d.regra_nova === false
            ? `. Até a Q1 Nov/2026 vale a regra antiga: código sem ano pela data do extravio, sem olhar o "Para desconto".`
            : ` e "SIM" em "Para desconto". Código sem ano ("Q1Jan") é a quinzena de quando foi escrito (Q1Jan escrito em dezembro = janeiro que vem); a data do extravio não conta.`}
            O desconto entra no Resumo da Quinzena de quem tem fechamento.
            <a href="#" class="cft-ordem" style="color:#4493f8" onclick="event.preventDefault();_fxAbrirFonte()">Fonte: planilha e aba</a>
            ${_fxHtmlCopia(d.copia)}
            ${d.tem_relatorios ? "" : `<span class="cft-aviso">Nenhum relatório de transportadora nesta quinzena ainda — todos aparecem como sem fechamento.</span>`}</div>
        <div class="cft-barra" style="justify-content:space-between">
            <span style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                ${[["", "Todos"], ["entregador", "Entregadores"], ["gc_interno", "GC Interno"], ["terceirizada", "Terceirizada"]].map(([k, rot]) =>
                    `<button class="cft-chip${_fxCategoria === k ? " on" : ""}" onclick="_fxMudarCategoria('${k}')">${rot}</button>`).join("")}
                ${_fxCategoria === "entregador" ? `<span class="cft-ajuda">·</span>` + [["", "Todos"], ["sem_fechamento", "Sem fechamento"], ["sem_conversao", "Sem entregador"], ["ok", "No fechamento"]].map(([k, rot]) =>
                    `<button class="cft-chip${_fxFiltro === k ? " on" : ""}" onclick="_fxMudarFiltro('${k}')">${rot}</button>`).join("") : ""}
                <div class="adm-search-input-area" style="max-width:260px;margin:0">
                    <input type="text" id="fx-busca" placeholder="Entregador ou código..." oninput="_fxRenderTabelas()">
                </div>
            </span>
            <button class="cft-btn" onclick="_fxExportar()">Baixar planilha</button>
        </div>
        <div class="cft-secao">Por entregador</div>
        <div class="cft-tabela-wrap" style="max-height:380px;overflow-y:auto"><table class="cft-tabela">
            <thead><tr><th>Responsável</th><th>Situação</th><th style="text-align:right">Extravios</th><th style="text-align:right">Multas</th><th style="text-align:right">Total (R$)</th></tr></thead>
            <tbody id="fx-tbody-ent"></tbody></table></div>
        <div class="cft-secao">Linhas</div>
        <div class="cft-tabela-wrap" style="max-height:480px;overflow-y:auto"><table class="cft-tabela">
            <thead><tr><th>Entregador</th><th>Responsável (planilha)</th><th>Status</th><th>Transportadora</th><th>Data</th><th>Código</th>
                <th style="text-align:right">Valor (R$)</th><th>Causa</th></tr></thead>
            <tbody id="fx-tbody-lin"></tbody></table></div>`;
    _fxRenderTabelas();
}

// Os extravios ficam no sistema (cópia da planilha, conferida sozinha a cada poucos minutos);
// "Atualizar agora" confere na hora. "Travar no sistema" para de ler a planilha: o que já está
// lançado fica como está (planilha sumida, vazia ou trocada não tira desconto).
function _fxHtmlCopia(c) {
    if (!c) return "";
    if (c.travado) {
        const d = new Date(c.travado);
        const desde = isNaN(d) ? "" : ` desde ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
        return `<div style="margin-top:4px">Extravios travados no sistema${_fxEsc(desde)}: a planilha não é lida, nada entra nem sai.
            <button class="cft-link" id="fx-tudo-btn" onclick="_fxBaixarTudo()">Baixar tudo (pra restaurar)</button>
            <button class="cft-link" id="fx-trava-btn" onclick="_fxTravar(false)">Destravar</button> <span id="fx-sinc-status"></span></div>`;
    }
    const quando = c.conferido_em ? new Date(c.conferido_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;
    return `<div style="margin-top:4px">${quando ? `Planilha conferida às ${_fxEsc(quando)}` : "Planilha ainda não conferida desde que o servidor ligou"}
        (sozinho a cada ${Number(c.intervalo_min) || 5} min).
        ${c.erro ? `<span class="cft-aviso">Última conferência falhou: ${_fxEsc(c.erro)}</span>` : ""}
        <button class="cft-link" id="fx-sinc-btn" onclick="_fxSincronizar()">Atualizar agora</button>
        <button class="cft-link" id="fx-tudo-btn" onclick="_fxBaixarTudo()">Baixar tudo (pra restaurar)</button>
        <button class="cft-link" id="fx-trava-btn" onclick="_fxTravar(true)">Travar no sistema</button> <span id="fx-sinc-status"></span></div>`;
}

// Todos os extravios guardados no sistema (todas as quinzenas), na ordem da planilha, com o
// cabeçalho que a Fonte reconhece + "Última atualização" (quando o sistema gravou a linha).
// Os que já tinham saído da planilha vão numa aba à parte.
async function _fxBaixarTudo() {
    const btn = document.getElementById("fx-tudo-btn"), st = document.getElementById("fx-sinc-status");
    btn.disabled = true;
    st.innerText = "Montando a planilha...";
    try {
        const r = await fetch(`${_FX_API()}/extravios-todos`, { headers: { "Authorization": "Bearer " + token } });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { st.innerText = d.error || "Erro ao baixar."; return; }
        const cab = d.campos.map(c => d.rotulos[c]);
        const linha = (l) => d.campos.map(c => c === "valor" ? Number(l.valor) || 0 : (l[c] ?? ""));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cab.concat("Última atualização"),
            ...d.linhas.map(l => linha(l).concat(l.atualizado_em || ""))]), "Extravios");
        if (d.saidas.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cab.concat("Última atualização", "Saiu da planilha em"),
            ...d.saidas.map(l => linha(l).concat(l.atualizado_em || "", l.saiu_em || ""))]), "Já tinham saído");
        const agora = new Date(), p = (n) => String(n).padStart(2, "0");
        XLSX.writeFile(wb, `extravios_completo_${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}_${p(agora.getHours())}h${p(agora.getMinutes())}.xlsx`);
        st.innerText = `${d.linhas.length} extravios baixados${d.saidas.length ? ` (+ ${d.saidas.length} que já tinham saído, em outra aba)` : ""}.`;
    } catch (_) { st.innerText = "Erro ao baixar."; }
    finally { btn.disabled = false; }
}

async function _fxTravar(travar) {
    const msg = travar
        ? "Travar os extravios no sistema?\n\nA planilha para de ser lida: o que já está lançado fica como está, nada novo entra e nada sai, mesmo se a planilha sumir, voltar vazia ou for trocada."
        : "Destravar os extravios?\n\nO sistema volta a comparar com a planilha da Fonte: extravio que não estiver nela SAI do fechamento.";
    if (!confirm(msg)) return;
    const btn = document.getElementById("fx-trava-btn"), st = document.getElementById("fx-sinc-status");
    btn.disabled = true;
    try {
        const r = await fetch(`${_FX_API()}/extravios-trava`, { method: "PUT",
            headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ travado: travar }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { btn.disabled = false; st.innerText = d.error || "Erro ao salvar."; return; }
        _fxCarregar();
    } catch (_) { btn.disabled = false; st.innerText = "Erro ao salvar."; }
}

async function _fxSincronizar() {
    const btn = document.getElementById("fx-sinc-btn"), st = document.getElementById("fx-sinc-status");
    btn.disabled = true;
    st.innerText = "Conferindo a planilha...";
    try {
        const r = await fetch(`${_FX_API()}/extravios-sincronizar`, { method: "POST", headers: { "Authorization": "Bearer " + token } });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { btn.disabled = false; st.innerText = d.error || "Erro ao atualizar."; return; }
        _fxCarregar();
    } catch (_) { btn.disabled = false; st.innerText = "Erro ao atualizar."; }
}

function _fxMudarFiltro(k) { _fxFiltro = k; _fxRender(); }
function _fxMudarCategoria(k) { _fxCategoria = k; _fxFiltro = ""; _fxRender(); }

function _fxSituacaoLinha(l) {
    if (l.categoria && l.categoria !== "entregador") return l.categoria;
    return l.sem_conversao ? "sem_conversao" : l.tem_fechamento ? "ok" : "sem_fechamento";
}

/** Linhas e entregadores que passam no filtro e na busca. */
function _fxFiltrados() {
    const busca = _fxChave((document.getElementById("fx-busca") || {}).value);
    const naCat = (c) => !_fxCategoria || (c || "entregador") === _fxCategoria;
    const ent = _fxDados.por_entregador.filter(r => naCat(r.categoria) && (!_fxFiltro || _fxSituacao(r).k === _fxFiltro)
        && (!busca || _fxChave(r.entregador).includes(busca) || r.responsaveis.some(x => _fxChave(x).includes(busca))));
    const lin = _fxDados.linhas.filter(l => naCat(l.categoria) && (!_fxFiltro || _fxSituacaoLinha(l) === _fxFiltro)
        && (!busca || _fxChave(l.driver).includes(busca) || _fxChave(l.responsavel).includes(busca) || _fxChave(l.codigo).includes(busca)));
    return { ent, lin };
}

function _fxRenderTabelas() {
    const { ent, lin } = _fxFiltrados();
    const vazio = (n) => `<tr><td colspan="${n}" class="cft-vazio" style="padding:14px">${_fxDados.linhas.length ? "Nada com esse filtro." : "Nenhum extravio com essa Data desconto."}</td></tr>`;
    document.getElementById("fx-tbody-ent").innerHTML = ent.length ? ent.map(r => {
        const s = _fxSituacao(r);
        return `<tr>
            <td>${_fxEsc(r.entregador)}${r.responsaveis.length && r.responsaveis.some(x => x !== r.entregador) ? ` <span class="cft-ajuda" title="Como está na planilha">(${_fxEsc(r.responsaveis.join(" · "))})</span>` : ""}</td>
            <td>${["ok", "gc_interno", "terceirizada"].includes(s.k) ? `<span class="cft-ajuda">${s.t}</span>` : `<span class="cft-aviso">${s.t}</span>`}</td>
            <td class="num">${r.extravios}</td><td class="num">${r.multas}</td>
            <td class="num cft-neg"><strong>${_fxNum(r.total)}</strong></td>
        </tr>`;
    }).join("") : vazio(5);
    document.getElementById("fx-tbody-lin").innerHTML = lin.length ? lin.slice(0, 2000).map(l => `<tr>
            <td>${_fxEsc(l.driver || "—")}${["sem_conversao", "sem_fechamento"].includes(_fxSituacaoLinha(l)) ? ` <span class="cft-aviso">${l.sem_conversao ? "sem entregador" : "sem fechamento"}</span>` : ""}</td>
            <td>${_fxEsc(l.responsavel)}</td><td>${_fxEsc(l.status)}</td><td>${_fxEsc(l.transportadora)}</td>
            <td>${_fxEsc(l.data)}</td><td>${_fxEsc(l.codigo)}</td>
            <td class="num cft-neg">${_fxNum(l.valor)}</td><td style="white-space:normal">${_fxEsc(l.causa)}</td>
        </tr>`).join("") : vazio(8);
}

/** Planilha com o que está na tela (filtro e busca): abas Por entregador e Linhas. */
function _fxAbas() {
    const { ent, lin } = _fxFiltrados();
    return [
        { nome: "Por responsável", linhas: [["Categoria", "Responsável", "Situação", "Extravios", "Multas", "Total", "Como está na planilha"]]
            .concat(ent.map(r => [_FX_CATEGORIAS[r.categoria || "entregador"], r.entregador, _fxSituacao(r).t, r.extravios, r.multas, r.total, r.responsaveis.join(" · ")])) },
        { nome: "Linhas", linhas: [["Categoria", "Entregador", "Situação", "Responsável (planilha)", "Status", "Transportadora", "Data", "Código", "Valor", "Causa", "Data desconto", "Para desconto?"]]
            .concat(lin.map(l => [_FX_CATEGORIAS[l.categoria || "entregador"], l.driver || "", { ok: "No fechamento", sem_fechamento: "Sem fechamento na quinzena", sem_conversao: "Responsável sem entregador", gc_interno: "GC Interno", terceirizada: "Terceirizada" }[_fxSituacaoLinha(l)],
                l.responsavel, l.status, l.transportadora, l.data, l.codigo, l.valor, l.causa, l.data_desconto, l.para_desconto])) },
    ];
}

function _fxExportar() {
    const wb = XLSX.utils.book_new();
    for (const a of _fxAbas()) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a.linhas), a.nome);
    const cod = String(_fxDados.codigo_quinzena || "").split("/")[0]; // "Q1Jan/2027" → "Q1Jan" (o ano vai em seguida)
    XLSX.writeFile(wb, `extravios_${cod}_${_fxAno}${_fxCategoria ? "_" + _fxCategoria : ""}${_fxFiltro ? "_" + _fxFiltro : ""}.xlsx`);
}

// ── Fonte: de qual planilha/aba vêm os extravios (vale aqui e no Resumo da Quinzena) ──
function _fxAbrirFonte() {
    const el = document.getElementById("fx-fonte");
    if (el.style.display !== "none") { el.style.display = "none"; return; }
    el.style.display = "";
    el.innerHTML = skLogo();
    fetch(`${_FX_API()}/extravios-fonte`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(f => {
        el.innerHTML = `
            <div class="cft-pend-titulo" style="color:#e6edf3">Fonte dos extravios</div>
            <div class="cft-ajuda" style="margin-bottom:8px">${f.planilha ? `Hoje: planilha <b style="color:#c9d1d9">${_fxEsc(f.planilha)}</b>, aba <b style="color:#c9d1d9">${_fxEsc(f.aba)}</b>.`
                : "Hoje: planilha de extravios do site (Extravios › Registrar)."}
                As colunas são achadas pelo nome: precisa ter <b>Data desconto</b>, <b>Responsavel</b> e <b>Valor</b>
                (Transportadora, Codigo, Endereço, Cidade e Status entram se tiver). A conta do servidor precisa ter acesso de Leitor na planilha.</div>
            <div class="cft-barra" style="margin:0;flex-wrap:wrap">
                <input class="cft-input" id="fx-fonte-link" placeholder="Link da planilha do Google" value="${f.planilha ? "https://docs.google.com/spreadsheets/d/" + _fxEsc(f.planilha) : ""}"
                    style="min-width:420px;flex:1;margin:0" onchange="_fxCarregarAbas()">
                <select class="fech-select" id="fx-fonte-aba">${(f.abas || []).map(a => `<option${a === f.aba ? " selected" : ""}>${_fxEsc(a)}</option>`).join("")
                    || `<option value="">cole o link pra ver as abas</option>`}</select>
                <button class="cft-btn primario" onclick="_fxSalvarFonte()">Salvar</button>
                <span class="cft-ajuda" id="fx-fonte-status"></span>
            </div>`;
    }).catch(() => { el.innerHTML = `<div class="cft-erro">Erro ao carregar a fonte.</div>`; });
}

function _fxCarregarAbas() {
    const link = document.getElementById("fx-fonte-link").value;
    const st = document.getElementById("fx-fonte-status");
    const sel = document.getElementById("fx-fonte-aba");
    st.innerText = "Abrindo a planilha...";
    fetch(`${_FX_API()}/extravios-fonte?link=${encodeURIComponent(link)}`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(f => {
        if (f.error) { st.innerText = f.error; return; }
        st.innerText = "";
        sel.innerHTML = (f.abas || []).map(a => `<option>${_fxEsc(a)}</option>`).join("");
    }).catch(() => { st.innerText = "Erro ao abrir a planilha."; });
}

async function _fxSalvarFonte() {
    const st = document.getElementById("fx-fonte-status");
    st.innerText = "Conferindo as colunas...";
    try {
        const r = await fetch(`${_FX_API()}/extravios-fonte`, { method: "PUT",
            headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify({ link: document.getElementById("fx-fonte-link").value, aba: document.getElementById("fx-fonte-aba").value }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
            st.innerText = (d.error || "Erro ao salvar.") + (d.cabecalho_encontrado && d.cabecalho_encontrado.length ? " Colunas da aba: " + d.cabecalho_encontrado.join(" · ") : "");
            return;
        }
        if (_fxQuinzena) _fxCarregar();
    } catch (_) { st.innerText = "Erro ao salvar."; }
}

// ───── VIAGENS DOS ENTREGADORES ─────
// Operação › Viagens: o admin lança o entregador, os dias em que ele viajou e o valor de cada
// viagem. Fechamento › Viagens: quem faz o fechamento (dev, diretor e o cargo "fechamento")
// aprova, recusa ou muda o valor. Só a aprovada entra no fechamento: coluna "Viagem" do Resumo
// da Quinzena (soma no líquido) e linha "Viagem" no fechamento do entregador, na quinzena do
// dia. Quinzena já paga (45 dias depois do fim) não recebe nem muda viagem.
// Backend: modules/fechamento-transportadoras/viagens.js e rotas-viagens.js.
const _VG_API = () => `${API}/admin/fechamento-transportadoras`;
const _VG_MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const _VG_SITUACAO = { pendente: "Aguardando", aprovada: "Aprovada", recusada: "Recusada" };
let _vgDados = null;          // o que veio do servidor
let _vgEntregadores = null;   // nomes pro campo do entregador
let _vgDias = [];             // dias escolhidos no lançamento ("AAAA-MM-DD")
let _vgJanela = 120;          // dias pra trás na lista
let _vgModo = "operacao";     // "operacao" (lançar) ou "fechamento" (aprovar)
let _vgMotivoTmp = "";

function _vgEsc(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function _vgR(n) { return "R$ " + Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function _vgValorTxt(n) { return Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function _vgHeaders(json) {
    const h = { "Authorization": "Bearer " + token };
    if (json) h["Content-Type"] = "application/json";
    return h;
}
function _vgNorm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }

/** "AAAA-MM-DD" de hoje (fuso do navegador). */
function _vgHojeIso(hoje) {
    const d = hoje ? new Date(hoje) : new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function _vgDiaBr(iso) {
    const [a, m, d] = String(iso || "").split("-");
    return d ? `${d}/${m}/${a}` : "";
}
/** Quinzena de um dia "AAAA-MM-DD" (1 a 15 = Q1). */
function _vgQuinzenaDoDia(iso) {
    const [a, m, d] = String(iso || "").split("-").map(Number);
    if (!a || !m || !d) return null;
    return { mes: m, ano: a, quinzena: d <= 15 ? 1 : 2 };
}
function _vgRotuloQz(p) { return p ? `Q${p.quinzena} ${_VG_MESES[p.mes - 1] || p.mes}/${p.ano}` : ""; }
/** Quinzena já paga? (45 dias depois do fim — a mesma conta do servidor) */
function _vgPaga(p, hoje) {
    if (!p) return false;
    const pag = p.quinzena === 1 ? new Date(p.ano, p.mes - 1, 15) : new Date(p.ano, p.mes, 0);
    pag.setDate(pag.getDate() + 45);
    pag.setHours(0, 0, 0, 0);
    const h = hoje ? new Date(hoje) : new Date();
    h.setHours(0, 0, 0, 0);
    return h >= pag;
}
/** Valor digitado ("1.200,50") → número, ou null. */
function _vgNumero(v) {
    const t = String(v ?? "").replace(/\s/g, "").replace(/^R\$/i, "");
    if (!t) return null;
    const n = Number(t.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
}

/**
 * Põe um dia na lista do lançamento (sem repetir, em ordem). Dia no futuro ou de quinzena paga
 * não entra: volta { lista, erro }.
 */
function _vgAdicionarDia(lista, iso, hoje) {
    const atual = (lista || []).slice();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return { lista: atual, erro: "Escolha o dia." };
    if (iso > _vgHojeIso(hoje)) return { lista: atual, erro: "Dia no futuro: lance depois que a viagem acontecer." };
    const qz = _vgQuinzenaDoDia(iso);
    if (_vgPaga(qz, hoje)) return { lista: atual, erro: `A ${_vgRotuloQz(qz)} já foi paga: não recebe viagem nova.` };
    if (!atual.includes(iso)) atual.push(iso);
    return { lista: atual.sort(), erro: null };
}

/** Filtra a lista. f = { status: "pendente"|"aprovada"|"recusada"|"", qz: "ano-mes-q"|"", busca } */
function _vgFiltrar(linhas, f) {
    const busca = _vgNorm(f && f.busca);
    return (linhas || []).filter(l => (!f || !f.status || l.status === f.status)
        && (!f || !f.qz || `${l.ano}-${l.mes}-${l.quinzena}` === f.qz)
        && (!busca || _vgNorm(l.driver).includes(busca) || _vgNorm(l.descricao).includes(busca)));
}

/** Contas do topo da lista: quantas e quanto em cada situação. */
function _vgResumo(linhas) {
    const r = { pendente: { n: 0, valor: 0 }, aprovada: { n: 0, valor: 0 }, recusada: { n: 0, valor: 0 } };
    for (const l of linhas || []) {
        const s = r[l.status];
        if (!s) continue;
        s.n++;
        s.valor = Math.round((s.valor + (Number(l.valor) || 0)) * 100) / 100;
    }
    return r;
}

/** Quinzenas que aparecem na lista (da mais nova pra mais velha). */
function _vgQuinzenas(linhas) {
    const m = new Map();
    for (const l of linhas || []) m.set(`${l.ano}-${l.mes}-${l.quinzena}`, l);
    return [...m.entries()].sort((a, b) => ((b[1].ano * 12 + b[1].mes) * 2 + b[1].quinzena) - ((a[1].ano * 12 + a[1].mes) * 2 + a[1].quinzena))
        .map(([k, l]) => ({ chave: k, label: l.quinzena_label || _vgRotuloQz(l) }));
}

// ── Telas ──
function abrirViagens(event) { _vgAbrir(event, "operacao"); }
function abrirViagensFechamento(event) { _vgAbrir(event, "fechamento"); }

function _vgAbrir(event, modo) {
    if (event) event.preventDefault();
    _vgModo = modo;
    mostrarTela("tela-viagens", modo === "fechamento" ? "Fechamento/Viagens" : "Operacao/Viagens");
    const hoje = _vgHojeIso();
    const lancar = `
        <div class="cft-pend-titulo" style="color:#e2e8f0">Lançar viagem</div>
        <div class="cft-ajuda" style="margin-bottom:8px">Cada dia vira uma viagem e vai pro fechamento da quinzena daquele dia.
            Quinzena já paga não recebe viagem nova. <span id="vg-quem-aprova"></span></div>
        <datalist id="vg-entregadores"></datalist>
        <div class="cft-barra" style="margin:0 0 8px;flex-wrap:wrap">
            <input class="cft-input" id="vg-driver" list="vg-entregadores" placeholder="Entregador..." style="width:300px;flex:0 0 auto;margin:0" onfocus="_vgGarantirEntregadores()">
            <input class="cft-input" id="vg-valor" inputmode="decimal" placeholder="Valor por viagem (R$)" style="width:170px;flex:0 0 auto;margin:0" oninput="_vgPintarDias()">
            <input class="cft-input" id="vg-desc" placeholder="Descrição (opcional): de onde até onde" maxlength="300" style="min-width:220px;flex:1;margin:0">
        </div>
        <div class="cft-barra" style="margin:0 0 8px;flex-wrap:wrap;align-items:center">
            <label class="cft-rotulo" for="vg-dia">Dia da viagem</label>
            <input class="cft-input" type="date" id="vg-dia" max="${hoje}" style="width:160px;flex:0 0 auto;margin:0"
                onkeydown="if(event.key==='Enter'){event.preventDefault();_vgAddDia();}">
            <button class="cft-btn" onclick="_vgAddDia()">Adicionar dia</button>
            <span id="vg-dias" class="cft-ajuda"></span>
        </div>
        <div class="cft-barra" style="margin:0;flex-wrap:wrap;align-items:center">
            <button class="cft-btn primario" id="vg-btn-lancar" onclick="_vgLancar()">Lançar</button>
            <span class="cft-ajuda" id="vg-status"></span>
        </div>`;
    document.getElementById("vg-conteudo").innerHTML = `
        ${modo === "fechamento"
            ? `<div class="cft-regras"><details><summary class="cft-pend-titulo" style="color:#e2e8f0;cursor:pointer">Lançar viagem</summary>
                <div style="margin-top:8px">${lancar.replace('<div class="cft-pend-titulo" style="color:#e2e8f0">Lançar viagem</div>', "")}</div></details></div>`
            : `<div class="cft-regras">${lancar}</div>`}
        <div class="cft-regras">
            <div class="cft-pend-titulo" style="color:#e2e8f0">Viagens</div>
            <div class="cft-barra" style="margin:0 0 8px;flex-wrap:wrap;align-items:center">
                <select class="fech-select" id="vg-f-status" onchange="_vgRender()">
                    <option value="pendente"${modo === "fechamento" ? " selected" : ""}>Aguardando aprovação</option>
                    <option value="aprovada">Aprovadas</option>
                    <option value="recusada">Recusadas</option>
                    <option value=""${modo === "fechamento" ? "" : " selected"}>Todas</option>
                </select>
                <select class="fech-select" id="vg-f-qz" onchange="_vgRender()"><option value="">Todas as quinzenas</option></select>
                <input class="cft-input" id="vg-f-busca" placeholder="Buscar entregador..." style="width:220px;flex:0 0 auto;margin:0" oninput="_vgRender()">
                <select class="fech-select" id="vg-f-janela" onchange="_vgJanela=Number(this.value);_vgCarregar()">
                    ${[30, 120, 365, 730].map(n => `<option value="${n}"${n === _vgJanela ? " selected" : ""}>Últimos ${n} dias</option>`).join("")}
                </select>
                <button class="cft-btn" onclick="_vgCarregar()">Atualizar</button>
            </div>
            <div id="vg-lista"></div>
        </div>`;
    _vgDias = [];
    _vgPintarDias();
    _vgGarantirEntregadores();
    if (_vgDados) _vgRender();
    _vgCarregar();
}

function _vgGarantirEntregadores() {
    const pintar = () => {
        const dl = document.getElementById("vg-entregadores");
        if (dl) dl.innerHTML = (_vgEntregadores || []).map(n => `<option value="${_vgEsc(n)}">`).join("");
    };
    if (_vgEntregadores) { pintar(); return; }
    fetch(`${_VG_API()}/entregadores`, { headers: _vgHeaders() }).then(r => r.json())
        .then(d => { _vgEntregadores = d.nomes || []; pintar(); }).catch(() => {});
}

function _vgAddDia() {
    const inp = document.getElementById("vg-dia");
    const r = _vgAdicionarDia(_vgDias, inp.value);
    const st = document.getElementById("vg-status");
    if (r.erro) { st.innerHTML = `<span class="cft-erro-txt" style="color:#f87171">${_vgEsc(r.erro)}</span>`; return; }
    _vgDias = r.lista;
    st.innerText = "";
    inp.value = "";
    _vgPintarDias();
}
function _vgTirarDia(iso) {
    _vgDias = _vgDias.filter(d => d !== iso);
    _vgPintarDias();
}
function _vgPintarDias() {
    const el = document.getElementById("vg-dias");
    if (!el) return;
    el.innerHTML = _vgDias.length
        ? _vgDias.map(d => `<span style="display:inline-block;margin:2px 6px 2px 0;padding:2px 8px;border:1px solid #334155;border-radius:6px;color:#e2e8f0">
            ${_vgDiaBr(d)} <span style="color:#94a3b8">${_vgRotuloQz(_vgQuinzenaDoDia(d))}</span>
            <button class="cft-btn" style="padding:0 4px;margin-left:4px" title="Tirar este dia" onclick="_vgTirarDia('${d}')">×</button></span>`).join("")
        : "Nenhum dia escolhido.";
    const btn = document.getElementById("vg-btn-lancar");
    if (btn) {
        const v = _vgNumero((document.getElementById("vg-valor") || {}).value);
        const n = _vgDias.length;
        btn.innerText = n ? `Lançar ${n} ${n === 1 ? "viagem" : "viagens"}${v > 0 ? ` (${_vgR(v * n)})` : ""}` : "Lançar";
    }
}

async function _vgLancar() {
    const st = document.getElementById("vg-status");
    const dia = document.getElementById("vg-dia");
    // Escolheu o dia e não clicou em "Adicionar dia": vale também.
    if (dia && dia.value && !_vgDias.includes(dia.value)) {
        const r = _vgAdicionarDia(_vgDias, dia.value);
        if (r.erro) { st.innerHTML = `<span style="color:#f87171">${_vgEsc(r.erro)}</span>`; return; }
        _vgDias = r.lista;
        dia.value = "";
        _vgPintarDias();
    }
    const corpo = { driver: document.getElementById("vg-driver").value, datas: _vgDias,
        valor: document.getElementById("vg-valor").value, descricao: document.getElementById("vg-desc").value };
    const btn = document.getElementById("vg-btn-lancar");
    btn.disabled = true;
    try {
        const r = await fetch(`${_VG_API()}/viagens`, { method: "POST", headers: _vgHeaders(true), body: JSON.stringify(corpo) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { st.innerHTML = `<span style="color:#f87171">${_vgEsc(d.error || "Erro ao lançar.")}</span>`; return; }
        const partes = [];
        if (d.inseridas) partes.push(`${d.inseridas} ${d.inseridas === 1 ? "viagem lançada" : "viagens lançadas"}${d.status === "aprovada" ? " já aprovada(s)" : ", aguardando aprovação"}.`);
        if ((d.ja_lancadas || []).length) partes.push(`Já estava(m) lançada(s) pra esse entregador: ${d.ja_lancadas.map(_vgDiaBr).join(", ")}.`);
        st.innerText = partes.join(" ") || "Nada novo pra lançar.";
        _vgDias = [];
        _vgPintarDias();
        _vgCarregar();
    } catch (_) {
        st.innerHTML = `<span style="color:#f87171">Erro ao lançar.</span>`;
    } finally { btn.disabled = false; }
}

function _vgCarregar() {
    const el = document.getElementById("vg-lista");
    if (!el) return;
    if (!_vgDados) el.innerHTML = skLogo();
    fetch(`${_VG_API()}/viagens?dias=${_vgJanela}`, { headers: _vgHeaders() })
    .then(r => r.json())
    .then(d => {
        if (d.error) { el.innerHTML = `<div class="cft-erro">${_vgEsc(d.error)}</div>`; return; }
        _vgDados = d;
        _vgRender();
    }).catch(() => { el.innerHTML = `<div class="cft-erro">Erro ao carregar as viagens.</div>`; });
}

function _vgRender() {
    const el = document.getElementById("vg-lista");
    if (!el || !_vgDados) return;
    const decide = !!_vgDados.pode_decidir;
    const quem = document.getElementById("vg-quem-aprova");
    if (quem) quem.innerText = decide ? "Você faz o fechamento: o que você lançar já entra aprovado."
        : "Quem faz o fechamento aprova ou recusa; só a aprovada entra no fechamento do entregador.";
    // Quinzenas do filtro, mantendo a escolhida.
    const selQz = document.getElementById("vg-f-qz");
    const qzAtual = selQz.value;
    const qzs = _vgQuinzenas(_vgDados.linhas);
    selQz.innerHTML = `<option value="">Todas as quinzenas</option>` + qzs.map(q => `<option value="${q.chave}"${q.chave === qzAtual ? " selected" : ""}>${_vgEsc(q.label)}</option>`).join("");
    const f = { status: document.getElementById("vg-f-status").value, qz: selQz.value, busca: document.getElementById("vg-f-busca").value };
    const linhas = _vgFiltrar(_vgDados.linhas, f);
    const res = _vgResumo(_vgFiltrar(_vgDados.linhas, { ...f, status: "" }));
    const aprovaveis = linhas.filter(l => l.status === "pendente" && l.pode_decidir);
    el.innerHTML = `
        <div class="cft-ajuda" style="margin-bottom:6px">
            <span style="color:#fbbf24">${res.pendente.n} aguardando</span> (${_vgR(res.pendente.valor)}) ·
            <span style="color:#4ade80">${res.aprovada.n} ${res.aprovada.n === 1 ? "aprovada" : "aprovadas"}</span> (${_vgR(res.aprovada.valor)}) ·
            <span style="color:#f87171">${res.recusada.n} ${res.recusada.n === 1 ? "recusada" : "recusadas"}</span>
            ${decide && aprovaveis.length > 1 ? ` · <button class="cft-btn" onclick="_vgAprovarTodas()">Aprovar as ${aprovaveis.length} da lista</button>` : ""}
        </div>
        <div class="cft-tabela-wrap" style="max-height:620px;overflow-y:auto"><table class="cft-tabela">
            <thead><tr><th>Dia</th><th>Quinzena</th><th>Entregador</th><th style="text-align:right">Valor</th><th>Descrição</th>
                <th>Lançada por</th><th>Situação</th><th></th></tr></thead>
            <tbody>${linhas.length ? linhas.map(l => _vgLinhaHtml(l)).join("")
                : `<tr><td colspan="8" class="cft-vazio" style="padding:14px">Nenhuma viagem${f.status ? " nessa situação" : ""}.</td></tr>`}</tbody>
        </table></div>
        <div class="cft-ajuda" style="margin-top:6px">A aprovada entra no Resumo da Quinzena (coluna Viagem, soma no líquido) e no fechamento do entregador.
            As que aguardam aprovação aparecem sempre, de qualquer data.</div>`;
}

function _vgLinhaHtml(l) {
    const cor = { pendente: "#fbbf24", aprovada: "#4ade80", recusada: "#f87171" }[l.status] || "#e2e8f0";
    const detalhe = l.status === "recusada" ? (l.motivo ? `<div class="cft-ajuda">${_vgEsc(l.motivo)}</div>` : "")
        : l.status === "aprovada" && l.decidido_por_nome ? `<div class="cft-ajuda">por ${_vgEsc(l.decidido_por_nome)}</div>` : "";
    const valor = l.pode_decidir && l.status !== "recusada"
        ? `<input class="cft-input" id="vg-v-${l.id}" inputmode="decimal" value="${_vgValorTxt(l.valor)}" style="width:90px;margin:0;text-align:right">`
        : `<strong>${_vgR(l.valor)}</strong>`;
    const acoes = [];
    if (l.paga) acoes.push(`<span class="cft-ajuda">Quinzena paga</span>`);
    else {
        if (l.pode_decidir && l.status === "pendente") acoes.push(`<button class="cft-btn" onclick="_vgDecidir(${l.id},'aprovar')">Aprovar</button>`);
        if (l.pode_decidir && l.status === "aprovada") acoes.push(`<button class="cft-btn" onclick="_vgDecidir(${l.id},'aprovar')">Salvar valor</button>`);
        if (l.pode_decidir && l.status === "recusada") acoes.push(`<button class="cft-btn" onclick="_vgDecidir(${l.id},'aprovar')">Aprovar</button>`);
        if (l.pode_decidir && l.status !== "recusada") acoes.push(`<button class="cft-btn" onclick="_vgRecusar(${l.id})">Recusar</button>`);
        if (l.pode_apagar) acoes.push(`<button class="cft-btn perigo" onclick="_vgApagar(${l.id})">Apagar</button>`);
    }
    return `<tr>
        <td>${_vgDiaBr(l.data)}</td>
        <td>${_vgEsc(l.quinzena_label)}${l.paga ? ` <span class="cft-ajuda">paga</span>` : ""}</td>
        <td>${_vgEsc(l.driver)}</td>
        <td class="num">${valor}${l.valor_lancado != null ? `<div class="cft-ajuda">lançado ${_vgR(l.valor_lancado)}</div>` : ""}</td>
        <td style="white-space:normal" class="cft-ajuda">${_vgEsc(l.descricao || "")}</td>
        <td>${_vgEsc(l.lancado_por_nome || "—")}</td>
        <td><span style="color:${cor}">${_VG_SITUACAO[l.status] || _vgEsc(l.status)}</span>${detalhe}</td>
        <td style="white-space:nowrap">${acoes.join(" ")}</td>
    </tr>`;
}

async function _vgPost(id, corpo) {
    const r = await fetch(`${_VG_API()}/viagens/${id}/decidir`, { method: "POST", headers: _vgHeaders(true), body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Erro ao salvar.");
    return d;
}

async function _vgDecidir(id, acao) {
    const inp = document.getElementById(`vg-v-${id}`);
    try {
        await _vgPost(id, { acao, valor: inp ? inp.value : undefined });
        _vgCarregar();
    } catch (err) { gcAlert(_vgEsc(err.message)); }
}

function _vgRecusar(id) {
    const l = ((_vgDados && _vgDados.linhas) || []).find(x => x.id === id);
    if (!l) return;
    _vgMotivoTmp = "";
    gcConfirm(`Recusar a viagem de <b>${_vgEsc(l.driver)}</b> em ${_vgDiaBr(l.data)} (${_vgR(l.valor)})? Ela não entra no fechamento.
        <div style="margin-top:10px"><input class="cft-input" placeholder="Motivo (opcional)" maxlength="300" style="width:100%;margin:0"
            oninput="_vgMotivoTmp=this.value"></div>`,
        async () => {
            try { await _vgPost(id, { acao: "recusar", motivo: _vgMotivoTmp }); _vgCarregar(); }
            catch (err) { gcAlert(_vgEsc(err.message)); }
        }, "Recusar viagem", "Recusar");
}

function _vgApagar(id) {
    const l = ((_vgDados && _vgDados.linhas) || []).find(x => x.id === id);
    if (!l) return;
    gcConfirm(`Apagar a viagem de <b>${_vgEsc(l.driver)}</b> em ${_vgDiaBr(l.data)} (${_vgR(l.valor)})?`, async () => {
        try {
            const r = await fetch(`${_VG_API()}/viagens/${id}`, { method: "DELETE", headers: _vgHeaders() });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || "Erro ao apagar.");
            _vgCarregar();
        } catch (err) { gcAlert(_vgEsc(err.message)); }
    }, "Apagar viagem", "Apagar");
}

function _vgAprovarTodas() {
    const f = { status: "pendente", qz: document.getElementById("vg-f-qz").value, busca: document.getElementById("vg-f-busca").value };
    const lista = _vgFiltrar((_vgDados && _vgDados.linhas) || [], f).filter(l => l.pode_decidir);
    if (!lista.length) return;
    const total = lista.reduce((s, l) => s + (_vgNumero((document.getElementById(`vg-v-${l.id}`) || {}).value) ?? l.valor), 0);
    gcConfirm(`Aprovar as ${lista.length} viagens da lista (${_vgR(total)}), com o valor que está em cada linha?`, async () => {
        const erros = [];
        for (const l of lista) {
            const inp = document.getElementById(`vg-v-${l.id}`);
            try { await _vgPost(l.id, { acao: "aprovar", valor: inp ? inp.value : undefined }); }
            catch (err) { erros.push(`${l.driver} ${_vgDiaBr(l.data)}: ${err.message}`); }
        }
        _vgCarregar();
        if (erros.length) gcAlert(erros.map(_vgEsc).join("<br>"), "Algumas não foram aprovadas");
    }, "Aprovar viagens", "Aprovar");
}

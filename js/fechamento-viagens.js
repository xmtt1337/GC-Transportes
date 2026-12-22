// ───── VIAGENS DOS ENTREGADORES ─────
// Operação › Viagens: o admin lança uma viagem por vez (um entregador, um dia, o valor).
// Fechamento › Viagens: quem faz o fechamento (dev, diretor e o cargo "fechamento")
// aprova, recusa ou muda o valor. Só a aprovada entra no fechamento: coluna "Viagem" do Resumo
// da Quinzena (soma no líquido) e linha "Viagem" no fechamento do entregador, na quinzena do
// dia. Quinzena já paga (45 dias depois do fim) não recebe nem muda viagem.
// Backend: modules/fechamento-transportadoras/viagens.js e rotas-viagens.js.
const _VG_API = () => `${API}/admin/fechamento-transportadoras`;
const _VG_MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const _VG_SITUACAO = { pendente: "Aguardando", aprovada: "Aprovada", recusada: "Recusada" };
let _vgDados = null;          // o que veio do servidor
let _vgEntregadores = null;   // nomes pro campo do entregador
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
 * O dia da viagem pode ser lançado? Dia no futuro ou de quinzena paga não. Volta a quinzena do
 * dia (pra mostrar "vai pro fechamento da Q2 Dez/2026") ou o erro.
 * @return {{qz: {mes, ano, quinzena}|null, erro: string|null}}
 */
function _vgChecarDia(iso, hoje) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return { qz: null, erro: "Escolha o dia da viagem." };
    if (iso > _vgHojeIso(hoje)) return { qz: null, erro: "Dia no futuro: lance depois que a viagem acontecer." };
    const qz = _vgQuinzenaDoDia(iso);
    if (_vgPaga(qz, hoje)) return { qz, erro: `A ${_vgRotuloQz(qz)} já foi paga: não recebe viagem nova.` };
    return { qz, erro: null };
}

/**
 * O entregador digitado é um da lista? Volta o nome como está na lista (com a grafia certa),
 * ou null. Sem lista carregada, aceita o que foi digitado (o servidor confere o resto).
 */
function _vgEntregadorDaLista(nome, lista) {
    const n = _vgNorm(nome).replace(/\s+/g, " ");
    if (!n) return null;
    if (!lista || !lista.length) return String(nome).trim();
    return lista.find(x => _vgNorm(x).replace(/\s+/g, " ") === n) || null;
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
    // Um lançamento por vez: um entregador, um dia, o valor. Cada campo com o nome em cima.
    const lancar = `
        <div class="cft-pend-titulo" style="color:#e2e8f0">Lançar viagem</div>
        <div class="cft-ajuda" id="vg-quem-aprova" style="margin-bottom:10px"></div>
        <datalist id="vg-entregadores"></datalist>
        <div class="vg-form">
            <label class="vg-campo vg-campo-ent"><span class="cft-rotulo">Entregador</span>
                <input class="cft-input" id="vg-driver" list="vg-entregadores" placeholder="Comece a digitar o nome" autocomplete="off" onfocus="_vgGarantirEntregadores()"></label>
            <div class="vg-campo vg-campo-dia"><span class="cft-rotulo">Dia da viagem</span>
                <input type="hidden" id="vg-dia"><div class="slh-cal" id="vg-dia-cal"></div></div>
            <label class="vg-campo"><span class="cft-rotulo">Valor (R$)</span>
                <input class="cft-input" id="vg-valor" inputmode="decimal" placeholder="0,00"></label>
            <label class="vg-campo vg-campo-desc"><span class="cft-rotulo">Descrição (opcional)</span>
                <input class="cft-input" id="vg-desc" placeholder="De onde até onde" maxlength="300"
                    onkeydown="if(event.key==='Enter'){event.preventDefault();_vgLancar();}"></label>
        </div>
        <div class="vg-acoes">
            <button class="cft-btn primario" id="vg-btn-lancar" onclick="_vgLancar()">Lançar viagem</button>
            <span class="cft-ajuda" id="vg-qz"></span>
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
    _vgMontarCalendario();
    _vgGarantirEntregadores();
    if (_vgDados) _vgRender();
    _vgCarregar();
}

/**
 * Dias que o calendário deixa escolher: de hoje pra trás, só os que recebem viagem (nem futuro
 * nem quinzena paga). Os outros aparecem apagados e não clicam. A quinzena paga é a de 45 dias
 * depois do fim, então 75 dias pra trás sempre cobrem as que ainda estão abertas.
 */
function _vgDiasDoCalendario(hoje) {
    const base = hoje ? new Date(hoje) : new Date();
    const dias = [];
    for (let i = 0; i <= 75; i++) {
        const iso = _vgHojeIso(new Date(base.getFullYear(), base.getMonth(), base.getDate() - i));
        const chk = _vgChecarDia(iso, hoje);
        if (!chk.erro) dias.push({ dia: iso, resumo: _vgRotuloQz(chk.qz) });
    }
    return dias;
}

// O calendário é o compartilhado do sistema (js/calendario-dias.js), o mesmo do Line Haul e das
// Anotações, no lugar do campo de data do navegador.
function _vgMontarCalendario() {
    const campo = document.getElementById("vg-dia");
    if (!campo || typeof gcCalMontar !== "function") return;
    gcCalMontar({
        alvo: "vg-dia-cal",
        dias: _vgDiasDoCalendario(),
        dia: campo.value,
        hoje: _vgHojeIso(),
        aoEscolher: (dia) => {
            const c = document.getElementById("vg-dia");
            if (c) c.value = dia;
            _vgMontarCalendario();
            _vgMostrarQuinzena();
        },
    });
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

/** A quinzena do dia já aparece no botão do calendário; aqui só sai o erro, se houver. */
function _vgMostrarQuinzena() {
    const el = document.getElementById("vg-qz");
    const dia = (document.getElementById("vg-dia") || {}).value;
    if (!el) return;
    const r = dia ? _vgChecarDia(dia) : { erro: null };
    el.innerHTML = r.erro ? `<span style="color:#f87171">${_vgEsc(r.erro)}</span>` : "";
}

async function _vgLancar() {
    const st = document.getElementById("vg-status");
    const erro = (msg) => { st.innerHTML = `<span style="color:#f87171">${_vgEsc(msg)}</span>`; };
    const campo = (id) => document.getElementById(id);
    const driver = _vgEntregadorDaLista(campo("vg-driver").value, _vgEntregadores);
    if (!driver) { erro(campo("vg-driver").value.trim() ? "Escolha o entregador da lista (comece a digitar o nome e clique nele)." : "Escolha o entregador."); campo("vg-driver").focus(); return; }
    const dia = campo("vg-dia").value;
    const chk = _vgChecarDia(dia);
    if (chk.erro) { erro(chk.erro); return; }
    const valor = _vgNumero(campo("vg-valor").value);
    if (!(valor > 0)) { erro("Informe o valor da viagem."); campo("vg-valor").focus(); return; }
    const btn = campo("vg-btn-lancar");
    btn.disabled = true;
    st.innerText = "";
    try {
        const r = await fetch(`${_VG_API()}/viagens`, { method: "POST", headers: _vgHeaders(true),
            body: JSON.stringify({ driver, datas: [dia], valor, descricao: campo("vg-desc").value }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { erro(d.error || "Erro ao lançar."); return; }
        if (!d.inseridas) { erro(`${driver} já tem viagem lançada em ${_vgDiaBr(dia)}.`); return; }
        st.innerText = `Lançada: ${driver}, ${_vgDiaBr(dia)}, ${_vgR(valor)}${d.status === "aprovada" ? " (aprovada)" : ""}.`;
        // Um por vez: limpa tudo pro próximo lançamento.
        for (const id of ["vg-driver", "vg-dia", "vg-valor", "vg-desc"]) campo(id).value = "";
        _vgMontarCalendario();
        _vgMostrarQuinzena();
        campo("vg-driver").focus();
        _vgCarregar();
    } catch (_) {
        erro("Erro ao lançar.");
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
    if (quem) quem.innerText = decide ? "O que você lançar já entra aprovado." : "A aprovação é feita em Fechamento › Viagens.";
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
            Aguardando: ${res.pendente.n} (${_vgR(res.pendente.valor)}) &nbsp; Aprovadas: ${res.aprovada.n} (${_vgR(res.aprovada.valor)}) &nbsp; Recusadas: ${res.recusada.n}
            ${decide && aprovaveis.length > 1 ? ` &nbsp; <button class="cft-btn" onclick="_vgAprovarTodas()">Aprovar todas da lista (${aprovaveis.length})</button>` : ""}
        </div>
        <div class="cft-tabela-wrap" style="max-height:620px;overflow-y:auto"><table class="cft-tabela">
            <thead><tr><th>Dia</th><th>Quinzena</th><th>Entregador</th><th style="text-align:right">Valor</th><th>Descrição</th>
                <th>Lançada por</th><th>Situação</th><th></th></tr></thead>
            <tbody>${linhas.length ? linhas.map(l => _vgLinhaHtml(l)).join("")
                : `<tr><td colspan="8" class="cft-vazio" style="padding:14px">Nenhuma viagem${f.status ? " nessa situação" : ""}.</td></tr>`}</tbody>
        </table></div>`;
}

function _vgLinhaHtml(l) {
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
        <td>${_VG_SITUACAO[l.status] || _vgEsc(l.status)}${detalhe}</td>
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

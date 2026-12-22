// ───── FECHAMENTO › PACOTES DESCONSIDERADOS ─────
// Tudo o que não conta na performance, de TODAS as quinzenas numa lista só, com a quinzena de
// cada linha (backend rotas-desconsiderados.js). A lista de uma quinzena só continua em Criar
// Fechamento › Desconsiderados.
//
// Mexer numa linha usa as rotas da quinzena dela (que gravam e recalculam):
//   tirar         código colado à mão       DELETE onholds-ignorar / pacotes-ignorar
//   contar        o sistema tirou sozinho   POST   onholds-contar   ("Contar mesmo assim")
//   desconsiderar voltou a contar           DELETE onholds-contar
// Adicionar cola códigos e o servidor acha a quinzena de cada um.
//
// Pra abrir rápido: a lista fica guardada no servidor (2 min) e aqui na página; abrir de novo
// mostra a que já tinha na hora e atualiza por trás.
const _PDG_API = () => `${API}/admin/fechamento-transportadoras`;
const _PDG_PAGINA = 300;
let _pdgDados = null;     // o que veio do servidor
let _pdgMostrar = _PDG_PAGINA;
let _pdgBuscaTimer = null;
// Nome curto do motivo na tabela e no filtro (o texto inteiro fica no "title" da célula).
const _PDG_CURTO = {
    onhold_manual: "Colado à mão", pedido_manual: "Colado à mão", faltante: "Pacote faltante",
    fora_rota: "Devolução fora de rota", avariado: "Item avariado", office_closed: "Office closed no fim de semana",
    entregue_mesmo_dia: "Entregue no mesmo dia do onhold", prazo: "Prazo do entregador", dia_sem_prazo: "Feriado",
    sem_entregador: "Sem entregador",
};
function _pdgMotivo(chave, longo) { return _PDG_CURTO[chave] || longo || ""; }

function _pdgEsc(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function _pdgN(x) { return Number(x || 0).toLocaleString("pt-BR"); }
function _pdgDia(iso) {
    const [, m, d] = String(iso || "").split("-");
    return d ? `${d}/${m}` : "";
}
function _pdgNorm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
function _pdgChaveQz(l) { return `${l.ano}-${l.mes}-${l.quinzena}`; }

/**
 * Filtra as linhas. f = { qz: "ano-mes-q" | "", motivo, transp, busca, contando: bool }.
 * Sem "contando", os que voltaram a contar ficam de fora.
 */
function _pdgFiltrar(linhas, f) {
    const busca = _pdgNorm(f.busca);
    return (linhas || []).filter(l => (f.contando || !l.contando)
        && (!f.qz || _pdgChaveQz(l) === f.qz)
        && (!f.motivo || l.motivo_chave === f.motivo)
        && (!f.transp || l.transportadora === f.transp)
        && (!busca || _pdgNorm(l.codigo).includes(busca) || _pdgNorm(l.entregador).includes(busca)));
}

/** Opções dos filtros, a partir do que veio (quinzena da mais nova pra mais velha). */
function _pdgOpcoes(d) {
    const linhas = (d && d.linhas) || [];
    const transp = [...new Set(linhas.map(l => l.transportadora).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    return { quinzenas: (d && d.quinzenas) || [], motivos: (d && d.resumo) || [], transportadoras: transp };
}

/**
 * O que o botão da linha faz: método, endereço, corpo, rótulo e a pergunta de confirmação.
 * null = linha só pra ver (sem entregador, prazo do entregador, feriado).
 */
function _pdgAcao(l, api) {
    if (!l || !l.acao || !l.codigo || !l.transportadora_chave) return null;
    const qs = `mes=${l.mes}&ano=${l.ano}&quinzena=${l.quinzena}&transportadora=${encodeURIComponent(l.transportadora_chave)}&codigo=${encodeURIComponent(l.codigo)}`;
    const corpo = { mes: l.mes, ano: l.ano, quinzena: l.quinzena, transportadora: l.transportadora_chave, codigo: l.codigo };
    const qz = l.quinzena_label || "";
    const aviso = l.paga ? " Essa quinzena já foi paga: o valor dela vai mudar." : "";
    if (l.acao === "tirar") {
        const pedido = l.tipo === "Pedido";
        return { metodo: "DELETE", url: `${api}/${pedido ? "pacotes-ignorar" : "onholds-ignorar"}?${qs}`, corpo: null, rotulo: "Tirar",
            pergunta: `Tirar ${l.codigo} dos desconsiderados da ${qz}? ${pedido ? "O pedido" : "O onhold"} volta a contar na performance e a quinzena é recalculada.${aviso}` };
    }
    if (l.acao === "contar") {
        return { metodo: "POST", url: `${api}/onholds-contar`, corpo, rotulo: "Contar mesmo assim",
            pergunta: `Contar o onhold de ${l.codigo} na ${qz} mesmo assim (${_pdgMotivo(l.motivo_chave, l.motivo)})? A quinzena é recalculada.${aviso}` };
    }
    if (l.acao === "desconsiderar") {
        return { metodo: "DELETE", url: `${api}/onholds-contar?${qs}`, corpo: null, rotulo: "Desconsiderar de novo",
            pergunta: `Voltar a desconsiderar o onhold de ${l.codigo} na ${qz}? A quinzena é recalculada.${aviso}` };
    }
    return null;
}

function abrirPacotesDesconsiderados(event) {
    if (event) event.preventDefault();
    mostrarTela("tela-pacotes-desconsiderados");
    const el = document.getElementById("pdg-conteudo");
    el.innerHTML = `
        <div class="cft-regras">
            <div class="cft-pend-titulo" style="color:#e2e8f0">Pacotes desconsiderados</div>
            <div class="cft-ajuda" style="margin-bottom:10px">Tudo o que não conta na performance, de todas as quinzenas.
                O que foi colado à mão sai com <b>Tirar</b>. O que o sistema desconsiderou sozinho (pacote faltante, devolução fora de rota,
                Item avariado, Office closed no fim de semana, entregue no mesmo dia do onhold) pode <b>Contar mesmo assim</b>.
                Mexer numa linha recalcula a quinzena dela.</div>
            <details id="pdg-add" style="margin-bottom:10px">
                <summary class="cft-btn" style="display:inline-block">Adicionar pacotes</summary>
                <div style="margin-top:8px">
                    <div class="cft-ajuda" style="margin-bottom:6px">Cole os códigos (um por linha, ou do jeito que vierem), de qualquer transportadora.
                        O sistema acha em qual quinzena cada um está: na Shopee, onde ele teve onhold; nas outras, o relatório onde ele está.</div>
                    <textarea id="pdg-add-texto" class="cft-input" rows="3" placeholder="BR2612345678901&#10;IM0000000001"></textarea>
                    <input id="pdg-add-motivo" class="cft-input" placeholder="Motivo (opcional), aparece nos pedidos das outras transportadoras" style="margin-top:6px">
                    <div class="cft-barra" style="margin:8px 0 0">
                        <button class="cft-btn primario" id="pdg-add-btn" onclick="_pdgAdicionar()">Desconsiderar</button>
                    </div>
                    <div class="cft-ajuda" id="pdg-add-status" style="margin-top:6px"></div>
                </div>
            </details>
            <div class="cft-barra" style="margin:0;flex-wrap:wrap;gap:8px">
                <select class="fech-select" id="pdg-qz" onchange="_pdgRender(true)"><option value="">Todas as quinzenas</option></select>
                <select class="fech-select" id="pdg-motivo" onchange="_pdgRender(true)"><option value="">Todos os motivos</option></select>
                <select class="fech-select" id="pdg-transp" onchange="_pdgRender(true)"><option value="">Todas as transportadoras</option></select>
                <div class="adm-search-input-area" style="max-width:260px;margin:0">
                    <input type="text" id="pdg-busca" placeholder="Buscar código ou entregador..." oninput="_pdgBuscar()">
                </div>
                <label class="cft-ajuda" style="display:flex;align-items:center;gap:6px;cursor:pointer">
                    <input type="checkbox" id="pdg-contando" onchange="_pdgRender(true)"> mostrar os que voltaram a contar</label>
                <span style="flex:1"></span>
                <span class="cft-ajuda" id="pdg-atualizado"></span>
                <button class="cft-btn" onclick="_pdgCarregar(true)">Atualizar</button>
            </div>
        </div>
        <div id="pdg-lista"></div>`;
    // Já tinha a lista nesta página: mostra na hora e atualiza por trás.
    if (_pdgDados) { _pdgPreencherFiltros(); _pdgRender(true); }
    _pdgCarregar(false);
}

function _pdgCarregar(fresco) {
    const el = document.getElementById("pdg-lista");
    if (!el) return;
    if (!_pdgDados) el.innerHTML = skLogo();
    const at = document.getElementById("pdg-atualizado");
    if (at) at.textContent = "Atualizando...";
    fetch(`${_PDG_API()}/desconsiderados-geral${fresco ? "?fresco=1" : ""}`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(d => {
        if (d.error) throw new Error(d.error);
        _pdgDados = d;
        _pdgPreencherFiltros();
        _pdgRender(false);
    }).catch(err => {
        if (!_pdgDados) el.innerHTML = `<div class="cft-erro">${_pdgEsc(err.message || "Erro ao carregar.")}</div>`;
        else if (at) at.textContent = "Não consegui atualizar.";
    });
}

// Preenche os filtros mantendo o que estava escolhido.
function _pdgPreencherFiltros() {
    const o = _pdgOpcoes(_pdgDados);
    const preencher = (id, todos, itens) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        const atual = sel.value;
        sel.innerHTML = `<option value="">${todos}</option>` + itens.map(([v, t]) =>
            `<option value="${_pdgEsc(v)}"${v === atual ? " selected" : ""}>${_pdgEsc(t)}</option>`).join("");
    };
    preencher("pdg-qz", `Todas as quinzenas (${_pdgN(_pdgDados.total)})`,
        o.quinzenas.map(q => [`${q.ano}-${q.mes}-${q.quinzena}`, `${q.label}${q.paga ? " · paga" : ""} (${_pdgN(q.n)})`]));
    preencher("pdg-motivo", "Todos os motivos", o.motivos.map(m => [m.chave, `${_pdgMotivo(m.chave, m.motivo)} (${_pdgN(m.n)})`]));
    preencher("pdg-transp", "Todas as transportadoras", o.transportadoras.map(t => [t, t]));
    const at = document.getElementById("pdg-atualizado");
    if (at && _pdgDados.gerado_em) {
        at.textContent = `Atualizado às ${new Date(_pdgDados.gerado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
    }
}

function _pdgBuscar() {
    clearTimeout(_pdgBuscaTimer);
    _pdgBuscaTimer = setTimeout(() => _pdgRender(true), 150);
}

function _pdgFiltroAtual() {
    const v = (id) => (document.getElementById(id) || {}).value || "";
    return { qz: v("pdg-qz"), motivo: v("pdg-motivo"), transp: v("pdg-transp"), busca: v("pdg-busca"),
        contando: !!(document.getElementById("pdg-contando") || {}).checked };
}

// zerar = filtro mudou: volta pra primeira página.
function _pdgRender(zerar) {
    const el = document.getElementById("pdg-lista");
    if (!el || !_pdgDados) return;
    if (zerar) _pdgMostrar = _PDG_PAGINA;
    const lista = _pdgFiltrar(_pdgDados.linhas, _pdgFiltroAtual());
    if (!lista.length) {
        el.innerHTML = `<div class="cft-ajuda" style="margin-top:10px">${(_pdgDados.linhas || []).length ? "Nada com esses filtros." : "Nada desconsiderado."}</div>`;
        return;
    }
    const api = _PDG_API();
    const linhas = lista.slice(0, _pdgMostrar).map((l, i) => {
        const a = _pdgAcao(l, api);
        const situacao = l.contando ? `<span style="color:#fbbf24">Contando</span>` : "Não conta";
        return `<tr>
            <td style="white-space:nowrap">${_pdgEsc(l.quinzena_label)}${l.paga ? ` <span class="cft-ajuda">paga</span>` : ""}</td>
            <td>${_pdgEsc(l.transportadora || "")}</td>
            <td>${_pdgEsc(l.codigo || "")}</td>
            <td>${_pdgDia(l.dia)}</td>
            <td>${_pdgEsc(l.entregador || "")}</td>
            <td title="${_pdgEsc(l.motivo)}">${_pdgEsc(_pdgMotivo(l.motivo_chave, l.motivo))}${l.motivo_onhold ? `<div class="cft-ajuda">${_pdgEsc(l.motivo_onhold)}</div>` : ""}</td>
            <td>${_pdgEsc(l.detalhe || l.situacao || "")}</td>
            <td style="white-space:nowrap">${situacao}${a ? `<div><button class="cft-btn${l.acao === "tirar" ? " perigo" : ""}" style="padding:0" data-i="${i}" onclick="_pdgAgir(this)">${a.rotulo}</button></div>` : ""}</td>
        </tr>`;
    }).join("");
    el.innerHTML = `
        <div class="cft-tabela-wrap" style="margin-top:10px;max-height:calc(100vh - 330px);overflow-y:auto"><table class="cft-tabela">
            <thead><tr><th>Quinzena</th><th>Transportadora</th><th>Pedido</th><th>Dia</th><th>Entregador / login</th><th>Motivo</th><th>Detalhe</th><th>Situação</th></tr></thead>
            <tbody>${linhas}</tbody>
        </table></div>
        <div class="cft-barra" style="margin:6px 0 0">
            <span class="cft-ajuda">Mostrando ${_pdgN(Math.min(_pdgMostrar, lista.length))} de ${_pdgN(lista.length)}</span>
            ${lista.length > _pdgMostrar ? `<button class="cft-btn" onclick="_pdgMais()">Mostrar mais</button>` : ""}
        </div>`;
    el._pdgLista = lista;
}

function _pdgMais() {
    _pdgMostrar += _PDG_PAGINA;
    _pdgRender(false);
}

function _pdgAgir(botao) {
    const lista = (document.getElementById("pdg-lista") || {})._pdgLista || [];
    const l = lista[Number(botao.dataset.i)];
    const a = _pdgAcao(l, _PDG_API());
    if (!a) return;
    gcConfirm(_pdgEsc(a.pergunta), async () => {
        botao.disabled = true;
        botao.textContent = "Recalculando...";
        try {
            const r = await fetch(a.url, { method: a.metodo,
                headers: a.corpo ? { "Authorization": "Bearer " + token, "Content-Type": "application/json" } : { "Authorization": "Bearer " + token },
                body: a.corpo ? JSON.stringify(a.corpo) : undefined });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || "Erro ao gravar.");
            _pdgCarregar(true);
        } catch (err) {
            botao.disabled = false;
            botao.textContent = a.rotulo;
            gcAlert(_pdgEsc(err.message));
        }
    }, a.rotulo, a.rotulo);
}

async function _pdgAdicionar() {
    const txt = document.getElementById("pdg-add-texto");
    const st = document.getElementById("pdg-add-status");
    const btn = document.getElementById("pdg-add-btn");
    const codigos = String(txt.value || "").split(/[\s,;]+/).filter(Boolean);
    if (!codigos.length) { st.textContent = "Cole pelo menos um código."; return; }
    btn.disabled = true;
    st.textContent = "Procurando os códigos e recalculando as quinzenas...";
    try {
        const r = await fetch(`${_PDG_API()}/desconsiderados-geral`, { method: "POST",
            headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify({ codigos, motivo: (document.getElementById("pdg-add-motivo") || {}).value || "" }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Erro ao gravar.");
        const partes = [`${_pdgN(d.adicionados)} desconsiderado${d.adicionados !== 1 ? "s" : ""}`];
        if (d.ja_estavam) partes.push(`${_pdgN(d.ja_estavam)} já estava${d.ja_estavam !== 1 ? "m" : ""}`);
        if (d.quinzenas && d.quinzenas.length) partes.push(`em ${d.quinzenas.join(", ")}`);
        if (d.recalculadas && d.recalculadas.length) partes.push(`recalculada${d.recalculadas.length !== 1 ? "s" : ""}: ${d.recalculadas.join(", ")}`);
        let msg = partes.join(" · ") + ".";
        if (d.nao_encontrados && d.nao_encontrados.length) {
            msg += ` Não achei em nenhuma quinzena (${_pdgN(d.nao_encontrados.length)}): ${d.nao_encontrados.slice(0, 20).join(", ")}${d.nao_encontrados.length > 20 ? "..." : ""}`;
        }
        st.textContent = msg;
        txt.value = (d.nao_encontrados || []).join("\n");
        _pdgCarregar(true);
    } catch (err) {
        st.textContent = err.message;
    } finally {
        btn.disabled = false;
    }
}

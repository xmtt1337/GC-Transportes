// ───── TORRE DE CONTROLE › TRANSPORTADORAS › SHOPEE › CONFERIDOS X SHOPEE ─────
// Todo pacote que o entregador conferiu no app (bipe "confere" na conferência dele) e o que a
// Shopee disse depois, pelos disparos do webhook (Agency Router, order_update):
//   Sem movimentação  conferido e nenhum disparo: não subiu no app da Shopee (não está "em
//                     entrega" para eles). É a pendência que a Torre cobra primeiro.
//   Em rota           último disparo Delivering: saiu, ainda sem baixa.
//   Insucesso         OnHold (com o motivo que a Shopee manda).
//   Devolução         Return_* (voltando ou voltou para o hub).
//   Entregue          Delivered.
// No desenho das conferências (números no topo, abas e "Visualizar" com os pacotes), como a
// Conferência do dia da Anjun e da iMile.
// Webhook parado faria tudo parecer "sem movimentação": a tela mostra quando chegou o último
// disparo e avisa quando o dia não tem nenhum.
// Backend: GET /shopee/conferidos (sistema-backend/modules/shopee-conferidos). Nada de dado
// real aqui: o site é público.

const _TCS_GRUPOS = {
    sem_movimento: { nome: "Sem movimentação", aba: "Sem movimentação", cor: "erro" },
    em_rota:       { nome: "Em rota, sem baixa", aba: "Em rota", cor: "base" },
    insucesso:     { nome: "Insucesso", aba: "Insucesso", cor: "sub" },
    devolucao:     { nome: "Devolução", aba: "Devolução", cor: "sub" },
    outro:         { nome: "Outro status", aba: "Outro status", cor: "sub" },
    entregue:      { nome: "Entregue", aba: "Entregues", cor: "ok" },
};
const _TCS_ORDEM = ["sem_movimento", "em_rota", "insucesso", "devolucao", "outro", "entregue"];
const _TCS_PENDENTES = ["sem_movimento", "em_rota"];
const _TCS_POLOS = { cacador: "Caçador", videira: "Videira" };
const _TCS_ATUALIZAR_MS = 120000;
const _TCS_MAX_LINHAS = 300;
// Faz tanto tempo assim que a Shopee não manda nada, num dia de hoje: avisar.
const _TCS_WEBHOOK_PARADO_MS = 2 * 60 * 60 * 1000;

const _tcs = { dados: null, dia: "", polo: "", aba: "entregador", busca: "", janela: null, timer: null, ligado: false };

const _tcsEsc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const _tcsNum = n => Number(n || 0).toLocaleString("pt-BR");
const _tcsChave = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const _tcsDiaBr = d => { const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };

// 2 casas, para baixo: 99,996% não vira 100,00%.
function _tcsPct(a, t) {
    if (!t) return "—";
    const v = Math.floor((Number(a || 0) * 10000) / t) / 100;
    return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

// Os horários vêm em ISO (UTC); a tela mostra no horário de Brasília. Um formatador só.
const _TCS_FMT_HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const _TCS_FMT_DIA  = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/** "14:05"; de outro dia que não o da tela, "16/12 00:30". Sem data, "". */
function _tcsHora(iso, diaDaTela) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const hora = _TCS_FMT_HORA.format(d);
    const dia = _TCS_FMT_DIA.format(d);
    return diaDaTela && dia !== diaDaTela ? `${dia.slice(8, 10)}/${dia.slice(5, 7)} ${hora}` : hora;
}

/** Texto da situação de um pacote. */
function _tcsSituacao(p, diaDaTela) {
    switch (p.grupo) {
        case "sem_movimento": return "Sem movimentação na Shopee";
        case "em_rota": return p.saiu_em ? `Em rota desde ${_tcsHora(p.saiu_em, diaDaTela)}` : "Em rota";
        case "insucesso": return p.motivo ? `Insucesso · ${p.motivo}` : "Insucesso";
        case "devolucao": return `Devolução · ${p.status || ""}`.replace(/ · $/, "");
        case "entregue": return p.ultimo_em ? `Entregue às ${_tcsHora(p.ultimo_em, diaDaTela)}` : "Entregue";
        default: return p.status || "—";
    }
}

/** Pacotes do recorte: grupo ("todos" ou um grupo), entregador (nome) e busca. */
function _tcsFiltrar(pacotes, { grupo = "todos", entregador = null, busca = "" } = {}) {
    const b = _tcsChave(busca);
    return (pacotes || []).filter(p =>
        (grupo === "todos" || p.grupo === grupo)
        && (!entregador || p.entregador === entregador)
        && (!b || [p.codigo, p.entregador, p.cluster, p.motivo, p.status, p.at, p.base].some(v => _tcsChave(v).includes(b))));
}

/** Contagem por grupo de uma lista de pacotes. */
function _tcsContar(pacotes) {
    const c = { todos: 0 };
    for (const g of _TCS_ORDEM) c[g] = 0;
    for (const p of pacotes || []) { c.todos += 1; c[p.grupo] = (c[p.grupo] || 0) + 1; }
    return c;
}

/** Com baixa = tudo que não está pendente (entregue, insucesso, devolução, outro). */
const _tcsComBaixa = c => (c.total ?? c.todos ?? 0) - _TCS_PENDENTES.reduce((s, g) => s + (c[g] || 0), 0);

/** Aviso do webhook: null quando está chegando normal. */
function _tcsAvisoWebhook(d, agora = Date.now()) {
    const w = d.webhook || {};
    const total = (d.contagem && d.contagem.total) || 0;
    const ultimo = w.ultimo_em ? `O último disparo de entrega chegou em ${_tcsDiaBr(_TCS_FMT_DIA.format(new Date(w.ultimo_em)))} às ${_tcsHora(w.ultimo_em)}.` : "Nenhum disparo de entrega chegou ainda.";
    if (total && !w.disparos) {
        return `A Shopee não mandou nenhum disparo de entrega para este dia. ${ultimo} Enquanto o webhook não manda, todo pacote aparece como sem movimentação, mesmo o que já saiu.`;
    }
    if (total && d.dia === d.hoje && w.ultimo_em && agora - new Date(w.ultimo_em).getTime() > _TCS_WEBHOOK_PARADO_MS) {
        return `Faz mais de 2 horas que a Shopee não manda disparo de entrega. ${ultimo} Os números podem estar atrasados.`;
    }
    return null;
}

// ── estilo (só desta tela; cores do tema escuro, como a conferência do dia) ──
const _TCS_CSS = `
.tcs { color: #e2e8f0; font-size: 14px; line-height: 1.5; }
.tcs [hidden] { display: none !important; }
.tcs-cartoes { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 8px; }
.tcs-cartao { border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 16px 18px; min-width: 0; }
.tcs-cartao small { display: block; color: #8494a9; font-size: 12px; }
.tcs-cartao strong { display: block; font-size: 24px; font-weight: 600; line-height: 1.3; font-variant-numeric: tabular-nums; }
.tcs-cartao .tcs-detalhe { display: block; color: #8494a9; font-size: 12px; margin-top: 2px; }
.tcs-kpi-baixa { display: flex; gap: 14px; align-items: center; grid-column: span 2; }
@media (max-width: 760px) { .tcs-kpi-baixa { grid-column: auto; } }
.tcs-pizza { --pct: 0; position: relative; flex: none; width: 84px; height: 84px; display: grid; place-items: center; }
.tcs-pizza::before { content: ''; position: absolute; inset: 0; border-radius: 50%;
  background: conic-gradient(#22c55e calc(var(--pct) * 1%), rgba(255,255,255,0.08) 0);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 11px), #000 calc(100% - 10px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 11px), #000 calc(100% - 10px)); }
.tcs-pizza b { position: relative; font-size: 13px; font-variant-numeric: tabular-nums; }
.tcs-t-ok { color: #22c55e; } .tcs-t-erro { color: #ef4444; } .tcs-t-base { color: #f59e0b; } .tcs-t-sub { color: #8494a9; }
.tcs-link { background: none; border: 0; padding: 0; font: inherit; font-size: 12px; color: #3a86ff; cursor: pointer; }
.tcs-link:hover { text-decoration: underline; }
.tcs-info { color: #8494a9; font-size: 12px; margin: 0 0 12px; }
.tcs-aviso { border: 1px solid rgba(245,158,11,0.35); border-left: 3px solid #f59e0b; border-radius: 0 8px 8px 0; padding: 10px 14px; margin: 0 0 14px; font-size: 13px; color: #fbbf24; }
.tcs-abas { display: flex; flex-wrap: wrap; align-items: center; gap: 0 20px; border-bottom: 1px solid rgba(255,255,255,0.08); margin: 0 0 12px; }
.tcs-aba { background: none; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; padding: 10px 0 8px; font: inherit; font-size: 13px; color: #8494a9; cursor: pointer; white-space: nowrap; }
.tcs-aba:hover { color: #e2e8f0; }
.tcs-aba.tcs-sel { color: #3a86ff; border-bottom-color: #3a86ff; font-weight: 500; }
.tcs-aba em { font-style: normal; margin-left: 4px; font-variant-numeric: tabular-nums; }
.tcs-ferramentas { margin-left: auto; display: flex; gap: 10px; align-items: center; padding: 6px 0; }
.tcs-busca { height: 30px; width: 240px; max-width: 100%; border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; padding: 0 10px; font: inherit; font-size: 13px; background: rgba(255,255,255,0.04); color: #e2e8f0; outline: none; }
.tcs-busca:focus { border-color: #3a86ff; }
.tcs-copiado { color: #8494a9; font-size: 12px; }
.tcs-tabela-caixa { max-height: 60vh; overflow: auto; border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; }
table.tcs-tabela { width: 100%; border-collapse: collapse; font-size: 13px; }
.tcs-tabela th { position: sticky; top: 0; z-index: 1; background: #141b26; color: #8494a9; font-weight: 500; text-align: left; padding: 9px 12px; border-bottom: 1px solid rgba(255,255,255,0.08); white-space: nowrap; }
.tcs-tabela td { padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.04); white-space: nowrap; }
.tcs-tabela tr:hover td { background: rgba(255,255,255,0.03); }
.tcs-tabela .tcs-num { text-align: right; font-variant-numeric: tabular-nums; }
.tcs-tabela .tcs-cod { font-variant-numeric: tabular-nums; }
.tcs-trilho { display: flex; width: 140px; height: 8px; border-radius: 4px; overflow: hidden; background: rgba(255,255,255,0.08); }
.tcs-trilho i { display: block; height: 100%; }
.tcs-b-ok { background: #22c55e; } .tcs-b-erro { background: #ef4444; } .tcs-b-base { background: #f59e0b; } .tcs-b-sub { background: #64748b; }
.tcs-legenda { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: #8494a9; margin: 10px 0 0; }
.tcs-legenda i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
.tcs-vazio { color: #8494a9; font-size: 13px; padding: 10px 0; }
.tcs-mais { color: #8494a9; font-size: 12px; margin-top: 8px; }
.tcs-fundo { position: fixed; inset: 0; z-index: 3000; background: rgba(2,6,14,0.7); display: flex; align-items: center; justify-content: center; padding: 24px; }
.tcs-janela { width: min(1100px, 100%); max-height: 86vh; display: flex; flex-direction: column; background: #121a26; color: #e2e8f0;
  border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 18px 20px; font-size: 14px; line-height: 1.5; }
.tcs-janela-topo { display: flex; align-items: baseline; gap: 12px; margin-bottom: 4px; }
.tcs-janela-topo h3 { margin: 0; font-size: 16px; font-weight: 600; }
.tcs-janela-topo span { color: #8494a9; font-size: 12px; }
.tcs-fechar { margin-left: auto; background: none; border: 0; font-size: 20px; line-height: 1; color: #8494a9; cursor: pointer; padding: 0 4px; }
.tcs-fechar:hover { color: #e2e8f0; }
.tcs-janela .tcs-abas { margin: 4px 0 12px; }
.tcs-janela .tcs-tabela-caixa { max-height: none; flex: 1; min-height: 0; }
`;

function _tcsColocarEstilo() {
    if (document.getElementById("tcs-estilo")) return;
    const s = document.createElement("style");
    s.id = "tcs-estilo";
    s.textContent = _TCS_CSS;
    document.head.appendChild(s);
}

// ── abrir e carregar ──
function abrirTorreConferidosShopee(event) {
    if (event) event.preventDefault();
    _tcsColocarEstilo();
    _tcs.dia = "";
    _tcs.aba = "entregador";
    _tcs.busca = "";
    _tcsFecharJanela();
    mostrarTela("tela-torre-conferidos-shopee", "TorreControle/Shopee/Conferidos");
    _tcsLigar();
    _tcsCarregar();
    clearInterval(_tcs.timer);
    _tcs.timer = setInterval(() => {
        const tela = document.getElementById("tela-torre-conferidos-shopee");
        if (!tela || !tela.classList.contains("active-view")) { clearInterval(_tcs.timer); _tcsFecharJanela(); return; }
        if (!document.hidden) _tcsCarregar(true);
    }, _TCS_ATUALIZAR_MS);
}

function _tcsCarregar(quieto) {
    const res = document.getElementById("tcs-resultado");
    if (!quieto && res) res.innerHTML = `<div class="cft-ajuda">Carregando...</div>`;
    const q = new URLSearchParams();
    if (_tcs.dia) q.set("dia", _tcs.dia);
    if (_tcs.polo) q.set("polo", _tcs.polo);
    return fetch(`${API}/shopee/conferidos${q.toString() ? "?" + q : ""}`, { headers: { "Authorization": "Bearer " + token } })
        .then(r => r.json())
        .then(d => {
            if (d.sem_polo) { _tcsMensagem("Você ainda não tem polo definido. Escolha o seu polo para ver os conferidos."); return; }
            if (d.error) { _tcsMensagem(d.error, true); return; }
            if (d.polo_sem_xpt) { _tcsMensagem(`O polo ${d.polo_label} não recebe Shopee.`); return; }
            _tcs.dados = d;
            _tcs.dia = d.dia || "";
            _tcsPintar();
        })
        .catch(() => { if (!quieto) _tcsMensagem("Erro ao conectar com o servidor.", true); });
}

function _tcsMensagem(texto, erro) {
    const res = document.getElementById("tcs-resultado");
    if (res) res.innerHTML = `<div class="${erro ? "cft-erro" : "cft-ajuda"}">${_tcsEsc(texto)}</div>`;
}

function _tcsMudarDia(dia) { _tcs.dia = dia; _tcsFecharJanela(); _tcsCarregar(); }
function _tcsMudarPolo(polo) { _tcs.polo = polo; _tcs.dia = ""; _tcsFecharJanela(); _tcsCarregar(); }

// ── desenho ──
function _tcsBarra(d) {
    const dias = d.dias || [];
    const selDia = dias.length ? `<select class="cft-input" style="width:auto;flex:0 0 auto;margin:0" onchange="_tcsMudarDia(this.value)">
        ${dias.map(x => `<option value="${_tcsEsc(x.dia)}"${x.dia === d.dia ? " selected" : ""}>${_tcsDiaBr(x.dia)}${x.dia === d.hoje ? " (hoje)" : ""} · ${_tcsNum(x.entregadores)} entregador${x.entregadores === 1 ? "" : "es"}</option>`).join("")}</select>` : "";
    const selPolo = d.ve_tudo ? `<select class="cft-input" style="width:auto;flex:0 0 auto;margin:0" onchange="_tcsMudarPolo(this.value)">
        <option value="">Todos os polos</option>${Object.entries(_TCS_POLOS).map(([k, n]) => `<option value="${k}"${k === (d.polo || "") ? " selected" : ""}>${n}</option>`).join("")}</select>`
        : (d.polo ? `<span class="cft-ajuda">Polo ${_tcsEsc(_TCS_POLOS[d.polo] || d.polo)}</span>` : "");
    return selDia + selPolo + `<button class="cft-btn" onclick="_tcsCarregar()">Atualizar</button>`;
}

function _tcsVer(tipo, valor, texto = "Visualizar") {
    return `<button type="button" class="tcs-link" data-ver="${_tcsEsc(tipo)}" data-valor="${_tcsEsc(valor)}">${_tcsEsc(texto)}</button>`;
}

function _tcsCartoes(c) {
    const baixa = _tcsComBaixa(c);
    const pctBaixa = c.total ? Math.floor((baixa * 10000) / c.total) / 100 : 0;
    const extra = [c.devolucao ? `${_tcsNum(c.devolucao)} em devolução` : "", c.outro ? `${_tcsNum(c.outro)} com outro status` : ""].filter(Boolean).join(" · ");
    const cartao = (g, titulo, detalhe, corSe) => `<div class="tcs-cartao"><small>${titulo}</small>
        <strong class="${c[g] ? `tcs-t-${corSe}` : "tcs-t-ok"}">${_tcsNum(c[g])}</strong>
        <span class="tcs-detalhe">${detalhe}${c[g] ? ` · ${_tcsVer("grupo", g)}` : ""}</span></div>`;
    return `<div class="tcs-cartoes">
        <div class="tcs-cartao tcs-kpi-baixa">
            <div class="tcs-pizza" style="--pct:${Math.min(100, pctBaixa)}"><b>${_tcsPct(baixa, c.total)}</b></div>
            <div><small>Com baixa na Shopee</small><strong class="${c.total && baixa === c.total ? "tcs-t-ok" : ""}">${_tcsNum(baixa)} de ${_tcsNum(c.total)}</strong>
            <span class="tcs-detalhe">${_tcsNum(c.entregue)} entregue${c.entregue === 1 ? "" : "s"} · ${_tcsNum(c.insucesso)} insucesso${extra ? " · " + extra : ""}</span></div>
        </div>
        ${cartao("sem_movimento", "Sem movimentação", "conferidos que não subiram no app", "erro")}
        ${cartao("em_rota", "Em rota, sem baixa", "saíram e ainda sem baixa", "base")}
        <div class="tcs-cartao"><small>Insucesso</small><strong>${_tcsNum(c.insucesso)}</strong>
            <span class="tcs-detalhe">OnHold${c.insucesso ? ` · ${_tcsVer("grupo", "insucesso")}` : ""}</span></div>
        <div class="tcs-cartao"><small>Entregues</small><strong class="${c.entregue ? "tcs-t-ok" : ""}">${_tcsNum(c.entregue)}</strong>
            <span class="tcs-detalhe">${_tcsPct(c.entregue, c.total)} dos conferidos${c.entregue ? ` · ${_tcsVer("grupo", "entregue")}` : ""}</span></div>
    </div>`;
}

function _tcsInfo(d) {
    const c = d.contagem || {};
    const ents = (d.entregadores || []).length;
    const w = d.webhook || {};
    return `${_tcsNum(c.total)} pacote${c.total === 1 ? "" : "s"} conferido${c.total === 1 ? "" : "s"} por ${_tcsNum(ents)} entregador${ents === 1 ? "" : "es"} ${d.dia === d.hoje ? "hoje" : "em " + _tcsDiaBr(d.dia)}`
        + (d.polo ? ` · ${_tcsEsc(_TCS_POLOS[d.polo] || d.polo)}` : (d.ve_tudo ? " · todos os polos" : ""))
        + (w.ultimo_em ? ` · último disparo da Shopee ${_tcsHora(w.ultimo_em, d.dia)}` : "")
        + (d.lido_em ? ` · atualizado às ${_tcsHora(d.lido_em)}` : "")
        + ". Vale o último disparo de cada pacote, do começo do dia até o fim do dia seguinte.";
}

function _tcsAbas(c) {
    const lista = [["entregador", "Por entregador"], ...["sem_movimento", "em_rota", "insucesso", "devolucao", "outro", "entregue"]
        .filter(g => c[g] || ["sem_movimento", "em_rota", "insucesso", "entregue"].includes(g))
        .map(g => [g, _TCS_GRUPOS[g].aba, c[g]]), ["todos", "Todos", c.total]];
    if (!lista.some(([k]) => k === _tcs.aba)) _tcs.aba = "entregador";
    return `<div class="tcs-abas">${lista.map(([k, t, n]) => `<button type="button" class="tcs-aba${_tcs.aba === k ? " tcs-sel" : ""}" data-aba="${k}">${_tcsEsc(t)}${n != null ? `<em>${_tcsNum(n)}</em>` : ""}</button>`).join("")}
        <span class="tcs-ferramentas"><input class="tcs-busca" type="search" placeholder="Buscar código ou entregador" value="${_tcsEsc(_tcs.busca)}">
        <button type="button" class="tcs-link" data-copiar="aba"${_tcs.aba === "entregador" ? " hidden" : ""}>Copiar códigos</button><span class="tcs-copiado" data-copiado></span></span></div>`;
}

function _tcsTabela(cab, linhas) {
    return `<div class="tcs-tabela-caixa"><table class="tcs-tabela"><thead><tr>${cab}</tr></thead><tbody>${linhas}</tbody></table></div>`;
}

function _tcsMais(n) {
    return n > _TCS_MAX_LINHAS ? `<div class="tcs-mais">Mostrando ${_tcsNum(_TCS_MAX_LINHAS)} de ${_tcsNum(n)}. "Copiar códigos" leva todos.</div>` : "";
}

function _tcsTabelaEntregadores(d) {
    const b = _tcsChave(_tcs.busca);
    const lista = (d.entregadores || []).filter(e => !b || _tcsChave(e.nome).includes(b) || _tcsChave(e.base).includes(b));
    if (!lista.length) return `<div class="tcs-vazio">${b ? "Nenhum entregador encontrado." : "Nenhum entregador conferiu neste dia."}</div>`;
    const comBase = !d.polo;
    const maior = Math.max(1, ...lista.map(e => e.total));
    const seg = (cor, n) => (n ? `<i class="tcs-b-${cor}" style="width:${(n / maior) * 100}%"></i>` : "");
    const n = (v, cor) => `<td class="tcs-num${v && cor ? ` tcs-t-${cor}` : ""}">${_tcsNum(v)}</td>`;
    return _tcsTabela(`<th>Entregador</th>${comBase ? "<th>Polo</th>" : ""}<th></th><th class="tcs-num">Conferidos</th><th class="tcs-num">Sem movim.</th><th class="tcs-num">Em rota</th><th class="tcs-num">Insucesso</th><th class="tcs-num">Entregues</th><th class="tcs-num">% com baixa</th><th>Último disparo</th><th></th>`,
        lista.map(e => {
            const outros = (e.insucesso || 0) + (e.devolucao || 0) + (e.outro || 0);
            return `<tr><td><button type="button" class="tcs-link" style="font-size:inherit;color:inherit" data-ver="entregador" data-valor="${_tcsEsc(e.nome)}">${_tcsEsc(e.nome)}</button></td>
            ${comBase ? `<td>${_tcsEsc(e.base || "—")}</td>` : ""}
            <td><div class="tcs-trilho">${seg("ok", e.entregue)}${seg("sub", outros)}${seg("base", e.em_rota)}${seg("erro", e.sem_movimento)}</div></td>
            ${n(e.total)}${n(e.sem_movimento, "erro")}${n(e.em_rota, "base")}${n(e.insucesso)}${n(e.entregue, "ok")}
            <td class="tcs-num">${_tcsPct(_tcsComBaixa(e), e.total)}</td>
            <td>${_tcsEsc(_tcsHora(e.ultimo_em, d.dia) || "—")}</td>
            <td>${_tcsVer("entregador", e.nome)}</td></tr>`;
        }).join(""))
        + `<div class="tcs-legenda"><span><i class="tcs-b-ok"></i>Entregue</span><span><i class="tcs-b-sub"></i>Insucesso / devolução</span><span><i class="tcs-b-base"></i>Em rota, sem baixa</span><span><i class="tcs-b-erro"></i>Sem movimentação</span></div>`;
}

function _tcsTabelaPacotes(lista, d, comEntregador) {
    if (!lista.length) return `<div class="tcs-vazio">${_tcs.busca ? "Nada encontrado." : "Nenhum pacote."}</div>`;
    const comBase = comEntregador && !d.polo;
    return _tcsTabela(`<th>Código</th>${comEntregador ? "<th>Entregador</th>" : ""}${comBase ? "<th>Polo</th>" : ""}<th>Cluster</th><th>Situação</th><th>Conferido</th><th>Saiu</th><th>Último disparo</th><th>AT</th>`,
        lista.slice(0, _TCS_MAX_LINHAS).map(p => `<tr><td class="tcs-cod">${_tcsEsc(p.codigo)}</td>
            ${comEntregador ? `<td>${_tcsEsc(p.entregador)}</td>` : ""}${comBase ? `<td>${_tcsEsc(p.base || "—")}</td>` : ""}
            <td>${_tcsEsc(p.cluster || "—")}</td>
            <td class="tcs-t-${(_TCS_GRUPOS[p.grupo] || _TCS_GRUPOS.outro).cor}">${_tcsEsc(_tcsSituacao(p, d.dia))}</td>
            <td>${_tcsEsc(_tcsHora(p.conferido_em, d.dia) || "—")}</td>
            <td>${_tcsEsc(_tcsHora(p.saiu_em, d.dia) || "—")}</td>
            <td>${_tcsEsc(_tcsHora(p.ultimo_em, d.dia) || "—")}</td>
            <td>${_tcsEsc(p.at || "—")}</td></tr>`).join("")) + _tcsMais(lista.length);
}

/** Pacotes da aba aberta (com a busca). */
function _tcsListaDaAba() {
    const d = _tcs.dados || {};
    if (_tcs.aba === "entregador") return [];
    return _tcsFiltrar(d.pacotes, { grupo: _tcs.aba, busca: _tcs.busca });
}

function _tcsDesenharConteudo() {
    const d = _tcs.dados || {};
    const el = document.getElementById("tcs-conteudo");
    if (!el) return;
    el.innerHTML = _tcs.aba === "entregador" ? _tcsTabelaEntregadores(d) : _tcsTabelaPacotes(_tcsListaDaAba(), d, true);
}

function _tcsPintar() {
    const d = _tcs.dados || {};
    const barra = document.getElementById("tcs-barra");
    if (barra) barra.innerHTML = _tcsBarra(d);
    const res = document.getElementById("tcs-resultado");
    if (!res) return;
    if (!d.dia) {
        res.innerHTML = `<div class="cft-ajuda">Nenhum entregador abriu a conferência no app nos últimos 30 dias${d.polo ? " neste polo" : ""}.</div>`;
        return;
    }
    const c = d.contagem || { total: 0 };
    if (!c.total) {
        res.innerHTML = `<div class="cft-ajuda">Os entregadores abriram a conferência em ${_tcsDiaBr(d.dia)}, mas ainda não biparam nenhum pacote da rota.</div>`;
        return;
    }
    const aviso = _tcsAvisoWebhook(d);
    const foco = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("tcs-busca") && res.contains(document.activeElement);
    res.innerHTML = `<div class="tcs">${_tcsCartoes(c)}<p class="tcs-info">${_tcsInfo(d)}</p>
        ${aviso ? `<div class="tcs-aviso">${_tcsEsc(aviso)}</div>` : ""}
        ${_tcsAbas(c)}<div id="tcs-conteudo"></div></div>`;
    _tcsDesenharConteudo();
    if (foco) { const b = res.querySelector(".tcs-busca"); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }
    if (_tcs.janela) _tcsDesenharJanela();
}

// ── cliques e busca (uma vez só, no contêiner da tela) ──
function _tcsLigar() {
    if (_tcs.ligado) return;
    const res = document.getElementById("tcs-resultado");
    if (!res) return;
    _tcs.ligado = true;
    res.addEventListener("click", e => {
        const alvo = e.target && e.target.closest ? e.target : null;
        if (!alvo) return;
        const aba = alvo.closest("[data-aba]");
        if (aba) { _tcs.aba = aba.dataset.aba; _tcsPintar(); return; }
        const ver = alvo.closest("[data-ver]");
        if (ver) { _tcsAbrirJanela(ver.dataset.ver, ver.dataset.valor); return; }
        if (alvo.closest("[data-copiar]")) _tcsCopiar(_tcsListaDaAba(), res);
    });
    res.addEventListener("input", e => {
        if (!e.target.classList || !e.target.classList.contains("tcs-busca")) return;
        _tcs.busca = e.target.value;
        _tcsDesenharConteudo();
    });
}

// ── "Visualizar": card por cima com os pacotes do entregador ou do grupo ──
function _tcsAbrirJanela(tipo, valor) {
    _tcsFecharJanela();
    _tcs.janela = { tipo, valor, chip: tipo === "grupo" ? valor : "todos", busca: "" };
    const fundo = document.createElement("div");
    fundo.className = "tcs-fundo tcs";
    fundo.id = "tcs-fundo";
    fundo.addEventListener("click", e => {
        const alvo = e.target;
        if (alvo === fundo || (alvo.closest && alvo.closest("[data-fechar]"))) { _tcsFecharJanela(); return; }
        const chip = alvo.closest && alvo.closest("[data-chip]");
        if (chip) { _tcs.janela.chip = chip.dataset.chip; _tcsDesenharJanela(); return; }
        if (alvo.closest && alvo.closest("[data-copiar]")) _tcsCopiar(_tcsFiltradosDaJanela().lista, fundo);
    });
    fundo.addEventListener("input", e => {
        if (!e.target.classList.contains("tcs-busca")) return;
        _tcs.janela.busca = e.target.value;
        _tcsDesenharJanela();
    });
    document.body.appendChild(fundo);
    document.addEventListener("keydown", _tcsTeclou);
    _tcsDesenharJanela();
}

function _tcsTeclou(e) { if (e.key === "Escape") _tcsFecharJanela(); }

function _tcsFecharJanela() {
    const f = document.getElementById("tcs-fundo");
    if (f) f.remove();
    _tcs.janela = null;
    document.removeEventListener("keydown", _tcsTeclou);
}

function _tcsFiltradosDaJanela() {
    const j = _tcs.janela;
    const pacotes = (_tcs.dados && _tcs.dados.pacotes) || [];
    const todos = j.tipo === "entregador" ? _tcsFiltrar(pacotes, { entregador: j.valor }) : pacotes;
    return { todos, lista: _tcsFiltrar(todos, { grupo: j.chip, busca: j.busca }) };
}

function _tcsDesenharJanela() {
    const j = _tcs.janela;
    const fundo = document.getElementById("tcs-fundo");
    if (!j || !fundo) return;
    const d = _tcs.dados || {};
    const { todos, lista } = _tcsFiltradosDaJanela();
    const c = _tcsContar(todos);
    const chips = [["todos", "Todos", c.todos], ..._TCS_ORDEM.filter(g => c[g]).map(g => [g, _TCS_GRUPOS[g].aba, c[g]])];
    if (!chips.some(([g]) => g === j.chip)) j.chip = "todos";
    const titulo = j.tipo === "entregador" ? j.valor : (_TCS_GRUPOS[j.valor] || {}).nome || "Pacotes";
    const sub = j.tipo === "entregador"
        ? `${_tcsNum(todos.length)} conferido(s) · ${_tcsNum(c.sem_movimento)} sem movimentação · ${_tcsNum(c.em_rota)} em rota`
        : `${_tcsNum(todos.length)} pacote(s) conferido(s) em ${_tcsDiaBr(d.dia)}`;
    const foco = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("tcs-busca") && fundo.contains(document.activeElement);
    fundo.innerHTML = `<div class="tcs-janela" role="dialog" aria-modal="true">
        <div class="tcs-janela-topo"><h3>${_tcsEsc(titulo)}</h3><span>${_tcsEsc(sub)}</span>
            <button type="button" class="tcs-fechar" data-fechar title="Fechar (Esc)">×</button></div>
        <div class="tcs-abas">${chips.map(([g, t, n]) => `<button type="button" class="tcs-aba${j.chip === g ? " tcs-sel" : ""}" data-chip="${g}">${_tcsEsc(t)}<em>${_tcsNum(n)}</em></button>`).join("")}
            <span class="tcs-ferramentas"><input class="tcs-busca" type="search" placeholder="Buscar..." value="${_tcsEsc(j.busca)}">
            <button type="button" class="tcs-link" data-copiar="janela">Copiar códigos</button><span class="tcs-copiado" data-copiado></span></span></div>
        ${_tcsTabelaPacotes(lista, d, j.tipo !== "entregador")}
    </div>`;
    if (foco) { const b = fundo.querySelector(".tcs-busca"); b.focus(); b.setSelectionRange(b.value.length, b.value.length); }
}

function _tcsCopiar(lista, onde) {
    const aviso = onde.querySelector("[data-copiado]");
    const avisar = t => { if (aviso) { aviso.textContent = t; setTimeout(() => { if (aviso.isConnected) aviso.textContent = ""; }, 2500); } };
    if (!lista.length) { avisar("Nada para copiar."); return; }
    Promise.resolve().then(() => gcCopiar(lista.map(p => p.codigo).join("\n")))
        .then(() => avisar(`${_tcsNum(lista.length)} copiado(s).`))
        .catch(() => avisar("Não deu para copiar."));
}

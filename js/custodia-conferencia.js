// ───── CUSTÓDIA › CONFERÊNCIA ─────
// O pessoal da custódia bipa o que está fisicamente na prateleira e a tela compara com o que
// o sistema diz que está guardado:
//   conferidos  bipado e em custódia
//   faltando    em custódia e ninguém bipou (sumiu, ou saiu sem registrar)
//   sobrando    bipado e fora da custódia (entrada esquecida, ou saída registrada à toa)
//
// Uma conferência aberta por vez, e várias pessoas bipam nela ao mesmo tempo, cada uma num
// corredor. Finalizar congela o resultado no histórico. É a última aba da tela da custódia
// (js/custodia.js), depois de Entrada, Saída e Em custódia.
//
// Em cima, o alternador Bipando | Por planilha: o outro tipo de conferência, que cruza uma
// planilha com o que está guardado, mora em js/custodia-planilha.js (área cup-area).

let _cucEstado = null;      // { aberta, comparacao, historico, em_custodia } do servidor
let _cucVendo  = null;      // conferência finalizada aberta pelo histórico
let _cucAba    = "faltando";
let _cucBusca  = "";
let _cucMontada = "";       // qual esqueleto está na tela: inicio | aberta | detalhe
let _cucSincTimer = null;
let _cucTipo = "bipe";      // bipe | planilha

const _CUC_ABAS = [
    { chave: "faltando",   rotulo: "Faltando" },
    { chave: "sobrando",   rotulo: "Sobrando" },
    { chave: "conferidos", rotulo: "Conferidos" },
];

function _cucAbrir() {
    _cucPintarTipo();
    if (_cucTipo === "planilha") { _cupAbrir(); return; }
    _cucVendo   = null;
    _cucAba     = "faltando";
    _cucBusca   = "";
    _cucMontada = "";
    const area = document.getElementById("cuc-area");
    area.innerHTML = `<div class="fechamento-empty"><div class="xm-carregando xm-carregando-p" role="status"><span>Carregando</span></div></div>`;
    _cucCarregar();
}

function _cucTrocarTipo(tipo) {
    if (tipo === _cucTipo) return;
    _cucTipo = tipo === "planilha" ? "planilha" : "bipe";
    _cucAbrir();
}

function _cucPintarTipo() {
    document.querySelectorAll("#cuc-tipos .quinzena-btn").forEach(b => {
        const ativo = b.dataset.tipo === _cucTipo;
        b.classList.toggle("active", ativo);
        b.setAttribute("aria-selected", ativo ? "true" : "false");
    });
    document.getElementById("cuc-area").style.display = _cucTipo === "bipe" ? "" : "none";
    document.getElementById("cup-area").style.display = _cucTipo === "planilha" ? "" : "none";
}

function _cucCarregar() {
    return fetch(`${API}/custodia/conferencia`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(d => {
        if (d && d.error) { _cucErroGeral(d.error); _cusPedirPoloSe(d); return; }
        _cucEstado = d;
        _cucRender();
    })
    .catch(() => _cucErroGeral("Erro ao conectar com o servidor."));
}

function _cucErroGeral(msg) {
    _cucMontada = "";
    document.getElementById("cuc-area").innerHTML = `<div class="fechamento-empty">${_cusEsc(msg)}</div>`;
}

// Porcentagem com duas casas, cortada e não arredondada: 99,99% nunca vira 100%.
function _cucPct(parte, total) {
    if (!total) return "";
    return (Math.floor(parte * 10000 / total) / 100).toFixed(2).replace(".", ",") + "%";
}

// ── Qual tela mostrar ──
function _cucRender() {
    if (_cucVendo) return _cucRenderLista("detalhe");
    if (_cucEstado && _cucEstado.aberta) return _cucRenderLista("aberta");
    _cucRenderInicio();
}

function _cucRenderInicio() {
    _cucMontada = "inicio";
    const e = _cucEstado || {};
    const qtd = Number(e.em_custodia) || 0;
    const hist = e.historico || [];
    const linhas = hist.map(h => `
        <tr>
            ${_cusTdTexto("Finalizada em", h.fechada_em_brasilia, "cus-quando")}
            ${_cusTdTexto("Aberta por", h.aberta_por)}
            ${_cusTdTexto("Finalizada por", h.fechada_por)}
            <td data-label="Esperados" class="cuc-num">${h.esperados || 0}</td>
            <td data-label="Conferidos" class="cuc-num">${h.conferidos || 0}</td>
            <td data-label="Faltando" class="cuc-num${h.faltando ? " falta" : ""}">${h.faltando || 0}</td>
            <td data-label="Sobrando" class="cuc-num${h.sobrando ? " ruim" : ""}">${h.sobrando || 0}</td>
            <td data-label="" class="cuc-acao-td"><button type="button" class="pv-acao" onclick="_cucVer(${Number(h.id)})">Ver</button></td>
        </tr>`).join("");

    document.getElementById("cuc-area").innerHTML = `
        <div class="cuc-inicio">
            <div class="pv-titulo">Conferência da prateleira</div>
            <p class="cuc-texto">Bipe cada pacote que está guardado. O sistema compara com ${
                qtd === 1 ? "o <b>1</b> pacote que deveria estar" : `os <b>${qtd}</b> pacotes que deveriam estar`
            } em custódia e mostra o que falta e o que sobra. Várias pessoas podem bipar na mesma conferência, cada uma num corredor.</p>
            <button type="button" class="pv-acao cuc-comecar" onclick="_cucComecar()">Começar conferência</button>
        </div>
        <div class="cuc-sec">Conferências anteriores</div>
        ${hist.length ? `
        <table class="ant-hist-table cus-tabela">
            <thead><tr><th>Finalizada em</th><th>Aberta por</th><th>Finalizada por</th>
                <th class="cuc-num">Esperados</th><th class="cuc-num">Conferidos</th><th class="cuc-num">Faltando</th><th class="cuc-num">Sobrando</th><th></th></tr></thead>
            <tbody>${linhas}</tbody>
        </table>` : `<div class="cuc-nenhuma">Nenhuma conferência finalizada ainda.</div>`}`;
}

// ── Conferência aberta, ou uma finalizada vista pelo histórico ──
// O esqueleto (campo de bipe, abas, tabela) só é montado quando muda de tela. Depois de cada
// bipe só os números e a tabela são repintados: refazer o campo tiraria o foco dele, e o
// leitor de código mandaria o próximo pacote pra lugar nenhum.
function _cucRenderLista(modo) {
    const area = document.getElementById("cuc-area");
    if (_cucMontada !== modo) {
        _cucMontada = modo;
        const aberta = modo === "aberta";
        area.innerHTML = `
            <div class="cuc-cab">
                <div class="cuc-cab-txt" id="cuc-cab-txt"></div>
                <div class="cuc-acoes">${aberta ? `
                    <button type="button" class="pv-acao" onclick="_cucCarregar()">Atualizar</button>
                    <button type="button" class="pv-acao" onclick="_cucFinalizar()">Finalizar</button>
                    <button type="button" class="pv-acao cuc-perigo" onclick="_cucDescartar()">Descartar</button>` : `
                    <button type="button" class="pv-acao" onclick="_cucVoltar()">Voltar</button>`}
                </div>
            </div>
            ${aberta ? `
            <div class="cus-campo" id="cuc-campo">
                <svg class="cus-campo-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 6v12M7 6v12M10.5 6v12M13 6v12M16.5 6v12M20 6v12"/></svg>
                <input type="text" id="cuc-codigo" placeholder="Bipe cada pacote que está na prateleira"
                       onkeydown="_cucCodigoEnter(event)" autocomplete="off" autocorrect="off" spellcheck="false">
                <button type="button" class="cus-camera" onclick="_cucScan()" title="Ler com a câmera" aria-label="Ler com a câmera">
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/></svg>
                </button>
            </div>
            <div class="cus-msg" id="cuc-msg" aria-live="polite"></div>` : ""}
            <div class="pv-kpis cus-kpis" id="cuc-kpis"></div>
            <div class="cus-barra">
                <div class="filtro-tabs" id="cuc-abas"></div>
                <div class="cus-barra-dir">
                    <input type="text" id="cuc-busca" class="cus-busca" placeholder="Buscar código"
                           oninput="_cucFiltrar(this.value)" autocomplete="off" spellcheck="false">
                    <button type="button" class="pv-acao" onclick="_cucExportar()">Exportar XLSX</button>
                </div>
            </div>
            <table class="ant-hist-table cus-tabela">
                <thead id="cuc-thead"></thead>
                <tbody id="cuc-tbody"></tbody>
            </table>`;
        document.getElementById("cuc-busca").value = _cucBusca;
        const campo = document.getElementById("cuc-codigo");
        if (campo) campo.focus();
    }
    _cucPintar();
}

// Listas e números da tela atual: os da aberta (comparação de agora) ou os congelados.
function _cucDados() {
    if (_cucVendo) {
        const r = _cucVendo.resultado || {};
        return {
            conferidos: r.conferidos || [], faltando: r.faltando || [], sobrando: r.sobrando || [],
            totais: {
                esperados: _cucVendo.esperados || 0, conferidos: _cucVendo.conferidos || 0,
                faltando: _cucVendo.faltando || 0, sobrando: _cucVendo.sobrando || 0,
            },
        };
    }
    const c = (_cucEstado && _cucEstado.comparacao) || {};
    return {
        conferidos: c.conferidos || [], faltando: c.faltando || [], sobrando: c.sobrando || [],
        totais: c.totais || { esperados: 0, conferidos: 0, faltando: 0, sobrando: 0 },
    };
}

function _cucPintar() {
    const d = _cucDados();
    const t = d.totais;

    const cab = document.getElementById("cuc-cab-txt");
    if (_cucVendo) {
        cab.innerHTML = `Conferência finalizada em <b>${_cusEsc(_cucVendo.fechada_em_brasilia || "—")}</b> por <b>${
            _cusEsc(_cucVendo.fechada_por || "—")}</b> · aberta em ${_cusEsc(_cucVendo.aberta_em_brasilia || "—")} por ${_cusEsc(_cucVendo.aberta_por || "—")}`;
    } else {
        const a = _cucEstado.aberta;
        cab.innerHTML = `Conferência aberta em <b>${_cusEsc(a.aberta_em_brasilia || "—")}</b> por <b>${_cusEsc(a.aberta_por || "—")}</b>`;
    }

    // Faltando em âmbar e sobrando em vermelho só quando há: zero é o que se quer ver.
    const pct = _cucPct(t.conferidos, t.esperados);
    const largura = t.esperados ? Math.min(100, (t.conferidos / t.esperados) * 100) : 0;
    document.getElementById("cuc-kpis").innerHTML = `
        <div class="pv-kpi">
            <span class="pv-kpi-rot">Conferidos</span>
            <span class="pv-kpi-val">${t.conferidos} <span class="cuc-de">de ${t.esperados}</span>${pct ? `<span class="cuc-pct">${pct}</span>` : ""}</span>
            <span class="pv-cob-barra"><i style="width:${largura.toFixed(2)}%"></i></span>
        </div>
        <div class="pv-kpi">
            <span class="pv-kpi-rot">Faltando</span>
            <span class="pv-kpi-val${t.faltando ? " pv-warn" : ""}">${t.faltando}</span>
        </div>
        <div class="pv-kpi">
            <span class="pv-kpi-rot">Sobrando</span>
            <span class="pv-kpi-val${t.sobrando ? " cus-ruim" : ""}">${t.sobrando}</span>
        </div>`;

    document.getElementById("cuc-abas").innerHTML = _CUC_ABAS.map(a =>
        `<button type="button" class="filtro-tab${_cucAba === a.chave ? " active" : ""}" onclick="_cucTrocarAba('${a.chave}')">${
            a.rotulo}<span class="cus-conta">${d[a.chave].length}</span></button>`).join("");

    _cucPintarTabela(d);
}

// "excluido": tiraram da lista pelo Excluir, e o pacote estava na prateleira.
function _cucSituacao(l) {
    if (l.situacao === "saiu" || l.situacao === "excluido") {
        return `${l.situacao === "saiu" ? "Saiu" : "Excluído"} em ${l.saiu_em || "—"}${l.saiu_por ? " · " + l.saiu_por : ""}`;
    }
    return "Nunca deu entrada";
}

function _cucPintarTabela(d) {
    const aberta = !_cucVendo;
    const bruto = d[_cucAba] || [];
    const lista = _cucBusca ? bruto.filter(l => String(l.codigo || "").includes(_cucBusca)) : bruto;

    const cab = {
        faltando:   `<tr><th>Código</th><th>Observação</th><th>Guardado por</th><th>Entrou em</th></tr>`,
        sobrando:   `<tr><th>Código</th><th>Situação</th><th>Bipado por</th><th>Bipado em</th>${aberta ? "<th></th>" : ""}</tr>`,
        conferidos: `<tr><th>Código</th><th>Observação</th><th>Bipado por</th><th>Bipado em</th></tr>`,
    };
    document.getElementById("cuc-thead").innerHTML = cab[_cucAba];
    const colunas = _cucAba === "sobrando" && aberta ? 5 : 4;

    if (!lista.length) {
        const vazio = _cucBusca ? "Nenhum código com essa busca." : {
            faltando:   aberta ? "Nada faltando: todo pacote em custódia já foi bipado." : "Nada faltou nessa conferência.",
            sobrando:   aberta ? "Nada sobrando até agora." : "Nada sobrou nessa conferência.",
            conferidos: aberta ? "Nenhum pacote bipado ainda." : "Nenhum pacote foi conferido.",
        }[_cucAba];
        document.getElementById("cuc-tbody").innerHTML = `<tr><td colspan="${colunas}" class="cus-vazio">${vazio}</td></tr>`;
        return;
    }

    const mostrar = lista.slice(0, 300);
    const linha = (l) => {
        if (_cucAba === "faltando") return `
            ${_cusTdCodigo(l.codigo)}
            ${_cusTdTexto("Observação", l.observacao)}
            ${_cusTdTexto("Guardado por", l.guardado_por)}
            ${_cusTdTexto("Entrou em", l.entrou_em, "cus-quando")}`;
        if (_cucAba === "sobrando") return `
            ${_cusTdCodigo(l.codigo)}
            ${_cusTdTexto("Situação", _cucSituacao(l))}
            ${_cusTdTexto("Bipado por", l.bipado_por)}
            ${_cusTdTexto("Bipado em", l.bipado_em, "cus-quando")}
            ${aberta ? `<td data-label="" class="cuc-acao-td"><button type="button" class="pv-acao" onclick="_cucDarEntrada(${bruto.indexOf(l)})">Dar entrada</button></td>` : ""}`;
        return `
            ${_cusTdCodigo(l.codigo)}
            ${_cusTdTexto("Observação", l.observacao)}
            ${_cusTdTexto("Bipado por", l.bipado_por)}
            ${_cusTdTexto("Bipado em", l.bipado_em, "cus-quando")}`;
    };
    document.getElementById("cuc-tbody").innerHTML = mostrar.map(l => `<tr>${linha(l)}</tr>`).join("") +
        (lista.length > mostrar.length
            ? `<tr><td colspan="${colunas}" class="cus-vazio">+ ${lista.length - mostrar.length} não mostrados — use a exportação para ver tudo</td></tr>`
            : "");
}

function _cucTrocarAba(aba) {
    _cucAba = aba;
    _cucPintar();
    const campo = document.getElementById("cuc-codigo");
    if (campo) campo.focus();
}

function _cucFiltrar(valor) {
    _cucBusca = String(valor || "").trim().toUpperCase();
    _cucPintarTabela(_cucDados());
}

// ── Começar, finalizar, descartar ──
function _cucComecar() {
    fetch(`${API}/custodia/conferencia`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) { if (!_cusPedirPoloSe(d)) gcAlert(d.error || "Não foi possível começar a conferência."); return; }
        _cucEstado = d;
        _cucAba = "faltando";
        _cucRender();
    })
    .catch(() => gcAlert("Erro ao conectar com o servidor."));
}

function _cucFinalizar() {
    const t = _cucDados().totais;
    const pend = [];
    if (t.faltando) pend.push(`<b>${t.faltando}</b> ${t.faltando === 1 ? "pacote faltando" : "pacotes faltando"}`);
    if (t.sobrando) pend.push(`<b>${t.sobrando}</b> sobrando`);
    const msg = pend.length
        ? `A conferência vai fechar com ${pend.join(" e ")}. O resultado fica guardado no histórico.`
        : "Tudo conferido. O resultado fica guardado no histórico.";
    gcConfirm(msg, () => {
        fetch(`${API}/custodia/conferencia/finalizar`, {
            method: "POST",
            headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        }).then(r => r.json().then(d => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
            if (!ok) { gcAlert(d.error || "Não foi possível finalizar."); _cucCarregar(); return; }
            // Mostra o resultado congelado na hora; o histórico atualiza por trás.
            _cucVendo = d.conferencia;
            _cucAba = "faltando";
            _cucBusca = "";
            _cucCarregar();
        })
        .catch(() => gcAlert("Erro ao conectar com o servidor."));
    }, "Finalizar conferência", "Finalizar");
}

function _cucDescartar() {
    const n = _cucDados().totais.conferidos + _cucDados().totais.sobrando;
    gcConfirm(`Os ${n} ${n === 1 ? "pacote bipado some" : "pacotes bipados somem"} e a conferência não entra no histórico.`, () => {
        fetch(`${API}/custodia/conferencia/descartar`, {
            method: "POST",
            headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        }).then(r => r.json().then(d => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
            if (!ok) gcAlert(d.error || "Não foi possível descartar.");
            _cucCarregar();
        })
        .catch(() => gcAlert("Erro ao conectar com o servidor."));
    }, "Descartar conferência", "Descartar");
}

function _cucVer(id) {
    fetch(`${API}/custodia/conferencias/${encodeURIComponent(id)}`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) { gcAlert(d.error || "Não foi possível abrir a conferência."); return; }
        _cucVendo = d;
        _cucAba = "faltando";
        _cucBusca = "";
        _cucRender();
    })
    .catch(() => gcAlert("Erro ao conectar com o servidor."));
}

function _cucVoltar() {
    _cucVendo = null;
    _cucBusca = "";
    _cucRender();
}

// ── Bipagem ──
function _cucCodigoEnter(e) {
    if (e.key === "Enter") { e.preventDefault(); _cucRegistrar(); }
}

function _cucScan() {
    _bteAbrirScanner(codigo => _cucRegistrar(codigo), { continuo: true, areaCheia: true, titulo: "Conferência da custódia" });
}

function _cucRegistrar(codigoLido) {
    const campo = document.getElementById("cuc-codigo");
    const codigo = String(codigoLido != null ? codigoLido : (campo ? campo.value : "")).trim().toUpperCase();
    if (codigoLido == null && campo) { campo.value = ""; campo.focus(); }
    if (!codigo) return;
    const responder = (msg, tipo) => _cusResposta(msg, tipo, codigo, "cuc-campo", "cuc-msg");

    fetch(`${API}/custodia/conferencia/bipe`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ codigo })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) {
            responder(d.error || "Não foi possível registrar.", "erro");
            // Outra pessoa finalizou ou descartou no meio: a tela volta pro começo.
            if (d.sem_conferencia) _cucCarregar();
            _cusPedirPoloSe(d);
            return;
        }
        _cucAplicarBipe(d);
        if (d.resultado === "conferido") {
            responder(`${codigo} conferido${d.observacao ? " · " + d.observacao : ""}`, "ok");
        } else if (d.resultado === "repetido") {
            const b = d.bipe || {};
            responder(`${codigo} já tinha sido bipado${b.usuario_nome ? " por " + b.usuario_nome : ""}${b.data_hora_brasilia ? " às " + String(b.data_hora_brasilia).slice(-8) : ""}`, "aviso");
        } else {
            const quando = `em ${d.saiu_em || "—"}${d.saiu_por ? " (" + d.saiu_por + ")" : ""}`;
            responder(`${codigo} não está na custódia: ${
                d.situacao === "saiu" ? "saiu " + quando
                : d.situacao === "excluido" ? "foi excluído " + quando
                : "nunca deu entrada"}`, "erro");
        }
        _cucSincronizarDepois();
    })
    .catch(() => responder("Erro ao conectar com o servidor.", "erro"));
}

// O bipe já entra na lista na hora, sem esperar o servidor recontar tudo: quem bipa em
// rajada quer ver o número subir a cada pacote.
function _cucAplicarBipe(d) {
    const c = _cucEstado && _cucEstado.comparacao;
    if (!c || d.resultado === "repetido") return;
    const quem = { bipado_por: (d.bipe && d.bipe.usuario_nome) || null, bipado_em: (d.bipe && d.bipe.data_hora_brasilia) || null };
    if (d.resultado === "conferido") {
        const i = c.faltando.findIndex(l => l.codigo === d.codigo);
        if (i >= 0) { c.faltando.splice(i, 1); c.totais.faltando--; } else { c.totais.esperados++; }
        c.conferidos.unshift({ codigo: d.codigo, observacao: d.observacao || null, ...quem });
        c.totais.conferidos++;
    } else {
        c.sobrando.unshift({ codigo: d.codigo, situacao: d.situacao, saiu_em: d.saiu_em || null, saiu_por: d.saiu_por || null, ...quem });
        c.totais.sobrando++;
    }
    if (!_cucVendo && _cucMontada === "aberta") _cucPintar();
}

// Recontagem no servidor pouco depois do último bipe: traz o que os colegas biparam nos
// outros corredores. Um pouco depois, e não a cada bipe, pra rajada de leitor não virar
// rajada de consulta.
function _cucSincronizarDepois() {
    clearTimeout(_cucSincTimer);
    _cucSincTimer = setTimeout(() => {
        if (_cusTipo === "conferencia" && !_cucVendo) _cucCarregar();
    }, 4000);
}

// Pacote que sobrou porque a entrada foi esquecida no balcão: dá a entrada daqui mesmo, e ele
// passa pra conferidos (está bipado e agora em custódia). Abre a lista de motivos antes: a
// entrada feita na conferência precisa dizer por que o pacote está guardado, igual à do balcão.
// Vai pelo índice da linha, não pelo código dentro do onclick: código com aspas quebraria o HTML.
let _cucEntrada = null;     // { codigo, motivo } da janela "Dar entrada"

function _cucDarEntrada(i) {
    const l = _cucDados().sobrando[i];
    if (!l) return;
    _cucEntrada = { codigo: l.codigo, motivo: "" };
    document.getElementById("cuc-entrada-cod").textContent = l.codigo;
    document.getElementById("cuc-entrada-erro").textContent = "";
    document.getElementById("cuc-entrada-ok").disabled = false;
    _cucPintarMotivos();
    _abrirModal("modal-cuc-entrada");
    // Quem abriu a conferência direto pode ainda não ter a lista.
    if (!_cusObsDe("entrada").length) _cusCarregarObs().then(_cucPintarMotivos);
}

function _cucPintarMotivos() {
    const el = document.getElementById("cuc-entrada-chips");
    if (!el || !_cucEntrada) return;
    // Pacote sobrando que fica na prateleira é uma entrada: os motivos são os da lista de entrada.
    const lista = _cusObsDe("entrada");
    el.innerHTML = lista.length
        ? lista.map((o, i) =>
            `<button type="button" class="cus-chip${_cucEntrada.motivo === o.texto ? " ativo" : ""}" onclick="_cucEscolherMotivo(${i})">${_cusEsc(o.texto)}</button>`).join("")
        : `<span class="cuc-sem-motivo">Nenhum motivo cadastrado. Peça ao diretor para cadastrar.</span>`;
}

function _cucEscolherMotivo(i) {
    const o = _cusObsDe("entrada")[i];
    if (!o || !_cucEntrada) return;
    _cucEntrada.motivo = o.texto;
    document.getElementById("cuc-entrada-erro").textContent = "";
    _cucPintarMotivos();
}

function _cucConfirmarEntrada() {
    if (!_cucEntrada) return;
    const { codigo, motivo } = _cucEntrada;
    const erro = document.getElementById("cuc-entrada-erro");
    // Sem motivo o servidor recusa (toda entrada tem observação), então nem tenta.
    if (!motivo) {
        erro.textContent = _cusObsDe("entrada").length ? "Escolha o motivo da entrada." : "Nenhum motivo cadastrado. Peça ao diretor para cadastrar.";
        return;
    }
    const botao = document.getElementById("cuc-entrada-ok");
    botao.disabled = true;   // clique duplo daria "já está em custódia" no segundo
    fetch(`${API}/custodia/movimento`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, tipo: "entrada", observacao: motivo })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        botao.disabled = false;
        // Recusa (pedido que está voltando, por exemplo) fica na janela: a pessoa lê e decide.
        if (!ok) { erro.textContent = d.error || "Não foi possível dar entrada."; return; }
        _fecharModal("modal-cuc-entrada");
        _cucEntrada = null;
        _cusResposta(`${codigo} entrou na custódia (${motivo}) e foi conferido`, "ok", codigo, "cuc-campo", "cuc-msg");
        _cucCarregar();
    })
    .catch(() => { botao.disabled = false; erro.textContent = "Erro ao conectar com o servidor."; });
}

// ── Exportar: as três listas, uma aba cada ──
function _cucLinhasExportar(d) {
    return {
        Faltando: d.faltando.map(l => ({
            "Código": l.codigo || "", "Observação": l.observacao || "",
            "Guardado por": l.guardado_por || "", "Entrou em": l.entrou_em || "",
        })),
        Sobrando: d.sobrando.map(l => ({
            "Código": l.codigo || "", "Situação": _cucSituacao(l),
            "Bipado por": l.bipado_por || "", "Bipado em": l.bipado_em || "",
        })),
        Conferidos: d.conferidos.map(l => ({
            "Código": l.codigo || "", "Observação": l.observacao || "",
            "Bipado por": l.bipado_por || "", "Bipado em": l.bipado_em || "",
        })),
    };
}

const _CUC_COLUNAS = {
    Faltando:   ["Código", "Observação", "Guardado por", "Entrou em"],
    Sobrando:   ["Código", "Situação", "Bipado por", "Bipado em"],
    Conferidos: ["Código", "Observação", "Bipado por", "Bipado em"],
};

function _cucExportar() {
    const abas = _cucLinhasExportar(_cucDados());
    const wb = XLSX.utils.book_new();
    for (const nome of Object.keys(abas)) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(abas[nome], { header: _CUC_COLUNAS[nome] }), nome);
    }
    const quando = _cucVendo ? (_cucVendo.fechada_em_brasilia || "") : (_cucEstado.aberta.aberta_em_brasilia || "");
    const m = String(quando).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    const dia = m ? `${m[3]}-${m[2]}-${m[1]}` : new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Custodia_Conferencia_${dia}${_cucVendo ? "" : "_parcial"}.xlsx`);
}

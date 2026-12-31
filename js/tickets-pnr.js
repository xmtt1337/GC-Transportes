// ───── TICKETS DE PNR ─────
// Reclamação de "produto não recebido" que a transportadora abre. A mesma rota
// (tickets_pnr/pendentes) é o link da mensagem do WhatsApp: pra equipe mostra os tickets do
// polo por tempo restante; pro entregador, só os dele, com a mensagem e as instruções da
// transportadora. Servidor: modules/tickets-pnr. Configuração: js/tickets-pnr-config.js.
// Não tem ligação com a planilha de extravios.

const _TPN_ABAS = ["pendentes", "resolvidos", "extraviados"];

// Colunas de Pendentes, da mais folgada pra mais apertada: `ate` em horas.
const _TPN_COLUNAS = [
    { nome: "Mais de 12h", ate: Infinity },
    { nome: "Até 12h", ate: 12 },
    { nome: "Até 6h", ate: 6 },
    { nome: "Até 2h", ate: 2 },
    { nome: "Até 1h", ate: 1 },
];

let _tpnAba = "pendentes";
let _tpnTickets = [];
let _tpnPodeDecidir = false;
let _tpnCarga = 0;      // só a última resposta pinta a tela
let _tpnRelogio = null;
let _tpnOpcoes = null;  // motoristas e transportadoras do registro
let _tpnMotorista = null;
let _tpnAberto = null;  // ticket no modal

const _tpnEhEntregador = () => !!(window._gcUser && window._gcUser.role === "entregador");

async function _tpnApi(caminho, metodo, corpo) {
    const op = { method: metodo || "GET", headers: { Authorization: "Bearer " + token } };
    if (corpo) { op.headers["Content-Type"] = "application/json"; op.body = JSON.stringify(corpo); }
    const r = await fetch(API + "/tickets-pnr" + caminho, op);
    const d = await r.json().catch(() => ({}));
    if (r.ok) return d;
    const e = new Error(d.error || "Não foi possível falar com o servidor.");
    e.dados = d;
    throw e;
}

// Sem polo no cadastro: a escolha do polo, e a tela recarrega depois.
function _tpnSemPolo(err, refazer) {
    if (!err.dados || !err.dados.sem_polo || typeof gcPoloPerguntar !== "function") return false;
    gcPoloPerguntar(refazer);
    return true;
}

// ── Tempo ──

/** "5h20", "45min" ou "Encerrado". */
function _tpnTempo(seg) {
    if (seg <= 0) return "Encerrado";
    const min = Math.ceil(seg / 60), h = Math.floor(min / 60);
    if (!h) return min + "min";
    return min % 60 ? `${h}h${String(min % 60).padStart(2, "0")}` : h + "h";
}

/** Em qual coluna de Pendentes cai um ticket com esses segundos. */
function _tpnColuna(seg) {
    let i = 0;
    _TPN_COLUNAS.forEach((c, n) => { if (seg <= c.ate * 3600) i = n; });
    return i;
}

function _tpnData(iso) {
    if (!iso) return "";
    return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// O servidor manda quantos segundos faltam; o relógio do aparelho pode estar errado, então a
// contagem parte daí e não da data.
function _tpnGuardar(t) {
    const agora = Date.now();
    return {
        ...t,
        _fim: agora + Number(t.restante_seg || 0) * 1000,
        _fimMotorista: agora + Number(t.restante_entregador_seg || 0) * 1000,
    };
}
const _tpnFalta = t => Math.round((t._fim - Date.now()) / 1000);

// ── Lista ──

function abrirTicketsPnr(event, aba) {
    if (event) event.preventDefault();
    _tpnAba = _TPN_ABAS.includes(aba) ? aba : "pendentes";
    const busca = document.getElementById("tpn-busca");
    if (busca) busca.value = "";
    mostrarTela("tela-tickets-pnr", "tickets_pnr/" + _tpnAba);
    document.querySelectorAll("#tpn-abas .quinzena-btn").forEach(b => b.classList.toggle("active", b.dataset.aba === _tpnAba));
    const terceira = document.getElementById("tpn-aba-extraviados");
    if (terceira) terceira.textContent = _tpnEhEntregador() ? "Extravios" : "Extraviados";
    if (!_tpnRelogio) _tpnRelogio = setInterval(_tpnMinuto, 60000);
    _tpnCarregar();
}

function _tpnMinuto() {
    const tela = document.getElementById("tela-tickets-pnr");
    if (_tpnAba === "pendentes" && tela && tela.classList.contains("active-view")) _tpnPintar();
}

async function _tpnCarregar() {
    const corpo = document.getElementById("tpn-corpo");
    const carga = ++_tpnCarga;
    _tpnTickets = [];
    corpo.innerHTML = `<div class="fechamento-empty">${skLogo()}</div>`;
    try {
        const d = await _tpnApi(`${_tpnEhEntregador() ? "/meus" : ""}?aba=${_tpnAba}`);
        if (carga !== _tpnCarga) return;
        _tpnTickets = (d.tickets || []).map(_tpnGuardar);
        _tpnPodeDecidir = !!d.pode_decidir;
        _tpnPintar();
        if (d.truncado) corpo.insertAdjacentHTML("beforeend", `<div class="tpn-nota">Mostrando os ${_tpnTickets.length} mais recentes.</div>`);
    } catch (err) {
        if (carga !== _tpnCarga) return;
        corpo.innerHTML = `<div class="fechamento-empty">${_gcEsc(err.message)}</div>`;
        _tpnSemPolo(err, _tpnCarregar);
    }
}

function _tpnFiltrados() {
    const campo = document.getElementById("tpn-busca");
    const termo = (campo && campo.value || "").trim().toLowerCase();
    // O que venceu com a tela aberta já não é pendente.
    const vivos = _tpnAba === "pendentes" ? _tpnTickets.filter(t => _tpnFalta(t) > 0) : _tpnTickets;
    if (!termo) return vivos;
    return vivos.filter(t => [t.ticket, t.codigo, t.entregador_nome, t.destinatario_nome, t.transportadora_nome]
        .some(v => String(v || "").toLowerCase().includes(termo)));
}

function _tpnPintar() {
    const corpo = document.getElementById("tpn-corpo");
    const lista = _tpnFiltrados();
    if (_tpnEhEntregador()) { corpo.innerHTML = _tpnListaEntregador(lista); return; }
    corpo.innerHTML = _tpnAba === "pendentes" ? _tpnQuadro(lista) : _tpnTabela(lista);
}

function _tpnVazio() {
    const nome = _tpnAba === "pendentes" ? "pendente" : _tpnAba === "resolvidos" ? "resolvido" : "extraviado";
    return `<div class="fechamento-empty">Nenhum ticket ${nome}.</div>`;
}

function _tpnQuadro(lista) {
    const colunas = _TPN_COLUNAS.map(() => []);
    lista.forEach(t => colunas[_tpnColuna(_tpnFalta(t))].push(t));
    return `<div class="tpn-quadro">${_TPN_COLUNAS.map((c, i) => `
        <section class="tpn-coluna${colunas[i].length ? "" : " tpn-coluna-vazia"}">
            <header class="tpn-coluna-topo"><span>${c.nome}</span><span>${colunas[i].length}</span></header>
            ${colunas[i].map(_tpnCartao).join("")}
        </section>`).join("")}</div>`;
}

function _tpnCartao(t) {
    const motoristaPerdeu = t._fimMotorista <= Date.now();
    return `<button type="button" class="tpn-cartao" onclick="_tpnAbrir(${Number(t.id)})">
        <span class="tpn-cartao-topo"><b>${_gcEsc(t.ticket)}</b><span class="tpn-tempo">${_tpnTempo(_tpnFalta(t))}</span></span>
        <span>${_gcEsc(t.entregador_nome || "")}</span>
        <span class="tpn-fraco">${_gcEsc(t.transportadora_nome)} · ${_gcEsc(t.codigo)}</span>
        ${motoristaPerdeu ? `<span class="tpn-alerta">Prazo do motorista encerrado</span>` : ""}
    </button>`;
}

/** Como o ticket saiu de pendente. */
function _tpnDesfecho(t) {
    if (t.status === "aceito") return "Aceito" + (t.decidido_por_nome ? " por " + t.decidido_por_nome : "");
    if (t.status === "recusado") return "Recusado" + (t.decidido_por_nome ? " por " + t.decidido_por_nome : "");
    return "Prazo encerrado";
}

function _tpnTabela(lista) {
    if (!lista.length) return _tpnVazio();
    return `<div class="tpn-tabela-wrap"><table class="tpn-tabela">
        <thead><tr><th>Ticket</th><th>Motorista</th><th>Transportadora</th><th>Código</th><th>Destinatário</th><th>Situação</th><th>Data</th></tr></thead>
        <tbody>${lista.map(t => `<tr onclick="_tpnAbrir(${Number(t.id)})">
            <td data-rot="Ticket"><button type="button" class="pv-acao tpn-numero">${_gcEsc(t.ticket)}</button></td>
            <td data-rot="Motorista">${_gcEsc(t.entregador_nome || "")}</td>
            <td data-rot="Transportadora">${_gcEsc(t.transportadora_nome)}</td>
            <td data-rot="Código">${_gcEsc(t.codigo)}</td>
            <td data-rot="Destinatário">${_gcEsc(t.destinatario_nome || "")}</td>
            <td data-rot="Situação">${_gcEsc(_tpnDesfecho(t))}</td>
            <td data-rot="Data">${_tpnData(t.decidido_em || t.vence_em)}</td>
        </tr>`).join("")}</tbody></table></div>`;
}

function _tpnListaEntregador(lista) {
    if (!lista.length) return _tpnVazio();
    const situacao = t => _tpnAba === "pendentes" ? _tpnTempo(_tpnFalta(t))
        : t.status === "aceito" ? "Aceito" : t.status === "recusado" ? "Recusado" : "Prazo encerrado";
    return `<div class="tpn-lista">${lista.map(t => `
        <button type="button" class="tpn-cartao" onclick="_tpnAbrir(${Number(t.id)})">
            <span class="tpn-cartao-topo"><b>${_gcEsc(t.ticket)}</b><span class="tpn-tempo">${situacao(t)}</span></span>
            <span>${_gcEsc(t.destinatario_nome || "")}</span>
            <span class="tpn-fraco">${_gcEsc(t.transportadora_nome)} · ${_gcEsc(t.codigo)}</span>
        </button>`).join("")}</div>`;
}

// ── Detalhe ──

const _tpnLinha = (rotulo, valor) => valor ? `<div class="tpn-linha"><span>${rotulo}</span><b>${_gcEsc(valor)}</b></div>` : "";

function _tpnAbrir(id) {
    const t = _tpnTickets.find(x => x.id === id);
    if (!t) return;
    _tpnAberto = t;
    document.getElementById("tpn-modal-titulo").textContent = t.ticket;
    document.getElementById("tpn-modal-erro").textContent = "";
    const corpo = document.getElementById("tpn-modal-corpo");
    const botoes = document.getElementById("tpn-modal-decisao");
    botoes.innerHTML = "";
    if (_tpnEhEntregador()) corpo.innerHTML = _tpnDetalheEntregador(t);
    else { corpo.innerHTML = _tpnDetalheEquipe(t, null); _tpnCarregarDetalhe(id); }
    _abrirModal("modal-tpn");
}

function _tpnDetalheEntregador(t) {
    const pendente = t.status === "pendente" && _tpnFalta(t) > 0;
    const texto = (titulo, v) => v ? `<div class="tpn-secao">${titulo}</div><div class="tpn-texto">${_gcEsc(v)}</div>` : "";
    return `${_tpnLinha("Transportadora", t.transportadora_nome)}
        ${_tpnLinha("Código", t.codigo)}
        ${_tpnLinha("Destinatário", t.destinatario_nome)}
        ${_tpnLinha("Endereço", t.endereco)}
        ${_tpnLinha("Prazo", _tpnData(t.vence_entregador_em))}
        ${_tpnLinha(pendente ? "Tempo restante" : "Situação", pendente ? _tpnTempo(_tpnFalta(t)) : t.status === "aceito" ? "Aceito" : t.status === "recusado" ? "Recusado" : "Prazo encerrado")}
        ${_tpnLinha("Motivo", t.decisao_motivo)}
        ${texto("Mensagem", t.mensagem_padrao)}
        ${texto("O que fazer", t.instrucoes)}`;
}

const _TPN_EVENTOS = {
    aberto: "Ticket aberto", abertura: "Mensagem", lembrete: "Lembrete", reenvio: "Reenvio",
    aceito: "Aceito", recusado: "Recusado",
};

function _tpnEvento(e) {
    const envio = !!e.alvo;
    const para = e.alvo === "entregador" ? " ao motorista" : e.alvo === "destinatario" ? " ao destinatário" : "";
    const nome = (_TPN_EVENTOS[e.tipo] || e.tipo) + para + (envio ? (e.sucesso ? " enviado" : " não enviado").replace(/o$/, e.tipo === "abertura" ? "a" : "o") : "");
    return `<li><span class="tpn-fraco">${_tpnData(e.criado_em)}</span>
        <span${envio && !e.sucesso ? ` class="tpn-alerta"` : ""}>${_gcEsc(nome)}${e.quem_nome ? ` · ${_gcEsc(e.quem_nome)}` : ""}</span>
        ${e.detalhe ? `<span class="tpn-fraco">${_gcEsc(e.detalhe)}</span>` : ""}</li>`;
}

function _tpnDetalheEquipe(t, eventos) {
    const pendente = t.status === "pendente" && _tpnFalta(t) > 0;
    const motorista = t._fimMotorista > Date.now();
    return `${_tpnLinha("Motorista", t.entregador_nome)}
        ${_tpnLinha("Transportadora", t.transportadora_nome)}
        ${_tpnLinha("Código", t.codigo)}
        ${_tpnLinha("Destinatário", t.destinatario_nome)}
        ${_tpnLinha("Telefone", _waFormatarTelefone(t.destinatario_telefone))}
        ${_tpnLinha("Endereço", t.endereco)}
        ${_tpnLinha("Prazo da transportadora", _tpnData(t.vence_em))}
        ${_tpnLinha("Prazo do motorista", _tpnData(t.vence_entregador_em))}
        ${_tpnLinha("Situação", pendente ? "Pendente, faltam " + _tpnTempo(_tpnFalta(t)) : _tpnDesfecho(t))}
        ${_tpnLinha("Motivo", t.decisao_motivo)}
        ${pendente ? `<div class="tpn-reenviar">
            ${motorista ? `<button type="button" class="pv-acao" onclick="_tpnReenviar('entregador', this)">Reenviar ao motorista</button>` : ""}
            <button type="button" class="pv-acao" onclick="_tpnReenviar('destinatario', this)">Reenviar ao destinatário</button>
        </div>` : ""}
        <div class="tpn-secao">Histórico</div>
        ${eventos ? `<ul class="tpn-historico">${eventos.map(_tpnEvento).join("")}</ul>` : `<div class="tpn-fraco">Carregando</div>`}`;
}

async function _tpnCarregarDetalhe(id) {
    const ehEste = () => _tpnAberto && _tpnAberto.id === id;
    try {
        const d = await _tpnApi("/" + id);
        if (!ehEste()) return;
        _tpnAberto = _tpnGuardar(d.ticket);
        document.getElementById("tpn-modal-corpo").innerHTML = _tpnDetalheEquipe(_tpnAberto, d.eventos || []);
        document.getElementById("tpn-modal-decisao").innerHTML = d.pode_decidir ? _tpnBotoesDecisao(_tpnAberto) : "";
    } catch (err) {
        if (ehEste()) document.getElementById("tpn-modal-erro").textContent = err.message;
    }
}

function _tpnBotoesDecisao(t) {
    return `<input class="usr-modal-input" id="tpn-motivo" type="text" maxlength="500" placeholder="Motivo (opcional)" aria-label="Motivo" autocomplete="off">
        <div class="tpn-decisao-botoes">
            ${t.status !== "aceito" ? `<button type="button" class="pv-acao" onclick="_tpnDecidir('aceito', this)">Aceitar</button>` : ""}
            ${t.status !== "recusado" ? `<button type="button" class="pv-acao tpn-perigo" onclick="_tpnDecidir('recusado', this)">Recusar</button>` : ""}
        </div>`;
}

async function _tpnDecidir(resultado, botao) {
    const erro = document.getElementById("tpn-modal-erro");
    erro.textContent = "";
    botao.disabled = true;
    try {
        await _tpnApi(`/${_tpnAberto.id}/decidir`, "POST", { resultado, motivo: document.getElementById("tpn-motivo").value });
        _fecharModal("modal-tpn");
        _tpnCarregar();
    } catch (err) {
        erro.textContent = err.message;
        botao.disabled = false;
    }
}

async function _tpnReenviar(alvo, botao) {
    const erro = document.getElementById("tpn-modal-erro");
    const id = _tpnAberto.id;
    erro.textContent = "";
    botao.disabled = true;
    try {
        await _tpnApi(`/${id}/reenviar`, "POST", { alvo });
    } catch (err) {
        if (_tpnAberto && _tpnAberto.id === id) erro.textContent = err.message;
    }
    _tpnCarregarDetalhe(id); // o histórico mostra o que houve, tenha ido ou não
}

// ── Registrar ──

async function abrirTicketPnrRegistrar(event) {
    if (event) event.preventDefault();
    mostrarTela("tela-tickets-pnr-registrar", "tickets_pnr/registrar");
    _tpnLimparRegistro();
    document.getElementById("tpn-reg-resultado").innerHTML = "";
    const aviso = document.getElementById("tpn-reg-erro");
    const form = document.getElementById("tpn-reg-form");
    aviso.textContent = "";
    form.style.display = "none";
    try {
        _tpnOpcoes = await _tpnApi("/opcoes");
        const sel = document.getElementById("tpn-reg-transportadora");
        sel.innerHTML = `<option value="">Escolher</option>` + _tpnOpcoes.transportadoras.map(t =>
            `<option value="${_gcEsc(t.chave)}">${_gcEsc(t.nome)}</option>`).join("");
        form.style.display = "";
        _tpnMostrarPrazo();
    } catch (err) {
        aviso.textContent = err.message;
        _tpnSemPolo(err, () => abrirTicketPnrRegistrar());
    }
}

function _tpnLimparRegistro() {
    _tpnMotorista = null;
    ["motorista", "destinatario", "telefone", "codigo", "endereco", "transportadora"].forEach(c => {
        document.getElementById("tpn-reg-" + c).value = "";
    });
    document.getElementById("tpn-reg-contato").textContent = "";
    document.getElementById("tpn-reg-sugestoes").innerHTML = "";
}

const _tpnSemAcento = v => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function _tpnBuscarMotorista() {
    _tpnMotorista = null;
    document.getElementById("tpn-reg-contato").textContent = "";
    const termo = _tpnSemAcento(document.getElementById("tpn-reg-motorista").value);
    const achados = (_tpnOpcoes ? _tpnOpcoes.entregadores : []).filter(e => _tpnSemAcento(e.nome).includes(termo));
    document.getElementById("tpn-reg-sugestoes").innerHTML = achados.length
        ? achados.slice(0, 50).map(e => `<button type="button" onmousedown="event.preventDefault()" onclick="_tpnEscolherMotorista(${Number(e.id)})">${_gcEsc(e.nome)}</button>`).join("")
        : `<div class="tpn-fraco">Nenhum motorista com esse nome</div>`;
}

function _tpnEscolherMotorista(id) {
    _tpnMotorista = _tpnOpcoes.entregadores.find(e => e.id === id) || null;
    document.getElementById("tpn-reg-sugestoes").innerHTML = "";
    if (!_tpnMotorista) return;
    document.getElementById("tpn-reg-motorista").value = _tpnMotorista.nome;
    const contato = document.getElementById("tpn-reg-contato");
    contato.textContent = _tpnMotorista.telefone ? _waFormatarTelefone(_tpnMotorista.telefone)
        : "Sem telefone nos Dados entregadores: a mensagem não será enviada a ele";
    contato.className = _tpnMotorista.telefone ? "tpn-fraco" : "tpn-alerta";
}

function _tpnFecharSugestoes() {
    document.getElementById("tpn-reg-sugestoes").innerHTML = "";
}

function _tpnMostrarPrazo() {
    const chave = document.getElementById("tpn-reg-transportadora").value;
    const t = _tpnOpcoes && _tpnOpcoes.transportadoras.find(x => x.chave === chave);
    const el = document.getElementById("tpn-reg-prazo");
    if (!t) { el.innerHTML = ""; return; }
    if (t.prazo_horas) {
        el.innerHTML = `<span class="tpn-fraco">Prazo: ${t.prazo_horas}h${t.prazo_entregador_horas !== t.prazo_horas ? ` · Motorista: ${t.prazo_entregador_horas}h` : ""}</span>`;
        return;
    }
    el.innerHTML = `<span class="tpn-alerta">Prazo ainda não configurado</span>${_tpnOpcoes.pode_configurar
        ? ` <button type="button" class="pv-acao" onclick="abrirTicketsPnrConfig(null, '${_gcEsc(t.chave)}')">Configurar</button>` : ""}`;
}

async function _tpnRegistrar(event) {
    if (event) event.preventDefault();
    const erro = document.getElementById("tpn-reg-erro");
    const botao = document.getElementById("tpn-reg-enviar");
    const valor = c => document.getElementById("tpn-reg-" + c).value;
    erro.textContent = "";
    if (!_tpnMotorista) { erro.textContent = "Escolha o motorista na lista."; return; }
    botao.disabled = true;
    try {
        const d = await _tpnApi("", "POST", {
            entregador_id: _tpnMotorista.id, destinatario_nome: valor("destinatario"), destinatario_telefone: valor("telefone"),
            codigo: valor("codigo"), endereco: valor("endereco"), transportadora: valor("transportadora"),
        });
        const envio = (nome, r) => `<div class="tpn-linha"><span>${nome}</span><b${r.sucesso ? "" : ` class="tpn-alerta"`}>${r.sucesso ? "Mensagem enviada" : _gcEsc(r.erro)}</b></div>`;
        document.getElementById("tpn-reg-resultado").innerHTML = `<div class="tpn-secao">${_gcEsc(d.ticket.ticket)} registrado</div>
            ${envio("Motorista", d.envios.entregador)}${envio("Destinatário", d.envios.destinatario)}`;
        _tpnLimparRegistro();
        _tpnMostrarPrazo();
    } catch (err) {
        erro.textContent = err.message;
        _tpnSemPolo(err, () => _tpnRegistrar());
    } finally {
        botao.disabled = false;
    }
}

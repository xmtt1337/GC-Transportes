// ───── TICKETS DE PNR: CONFIGURAR ─────
// Uma ficha por transportadora: prazos, lembrete, o que o entregador lê no ticket e os modelos
// de WhatsApp. Dev e diretor salvam direto; o que o SAC muda vai pra Central de Atendimento e só
// vale quando o dev aprova (modules/tickets-pnr/pedidos.js). O modelo não vale ao salvar: vai pra Central de Atendimento,
// o dev cadastra na Meta e aprova (modules/tickets-pnr/modelos.js).

let _tpcDados = null;
let _tpcChave = "";
let _tpcAlvo = "entregador";
let _tpcMexido = false;

async function abrirTicketsPnrConfig(event) {
    if (event) event.preventDefault();
    mostrarTela("tela-tickets-pnr-config", "tickets_pnr/configurar");
    _tpcMexido = false;
    await _tpcCarregar();
}

async function _tpcCarregar() {
    const corpo = document.getElementById("tpc-corpo");
    corpo.innerHTML = `<div class="fechamento-empty">${skLogo()}</div>`;
    try {
        _tpcDados = await _tpnApi("/config");
        if (!_tpcAtual()) _tpcChave = _tpcDados.transportadoras.length ? _tpcDados.transportadoras[0].chave : "";
        _tpcPintar();
    } catch (err) {
        corpo.innerHTML = `<div class="fechamento-empty">${_gcEsc(err.message)}</div>`;
    }
}

// O que o formulário mostra. Pro SAC, o pedido que espera: o próximo troca esse, e partir da ficha
// antiga perderia o que ele já tinha pedido.
function _tpcFicha(t) {
    if (!_tpcDados.salva_direto && t.pedido && t.pedido.status === "solicitado") return t.pedido.config;
    return t.config || {};
}

const _tpcAtual = () => _tpcDados && _tpcDados.transportadoras.find(t => t.chave === _tpcChave);

// Trocar com coisa escrita e não salva perderia o texto sem avisar.
function _tpcTrocar(fazer, desfazer) {
    if (!_tpcMexido) { fazer(); return; }
    if (desfazer) desfazer();
    gcConfirm("O que você mudou e não salvou será perdido.", () => { _tpcMexido = false; fazer(); }, "Sair sem salvar?", "Sair");
}

function _tpcEscolher(select) {
    const nova = select.value;
    _tpcTrocar(() => { _tpcChave = nova; _tpcPintar(); }, () => { select.value = _tpcChave; });
}

function _tpcEscolherAlvo(alvo) {
    _tpcTrocar(() => { _tpcAlvo = alvo; _tpcPintar(); });
}

function _tpcPintar() {
    const t = _tpcAtual();
    const corpo = document.getElementById("tpc-corpo");
    if (!t) { corpo.innerHTML = `<div class="fechamento-empty">Nenhuma transportadora em uso.</div>`; return; }
    const c = _tpcFicha(t);
    const horas = (id, rotulo, v) => `<label class="tpn-campo"><span>${rotulo}</span>
        <input class="usr-modal-input" id="${id}" type="number" inputmode="numeric" min="1" max="720" step="1" value="${v == null ? "" : Number(v)}" oninput="_tpcMexeu()"></label>`;
    corpo.innerHTML = `
        <label class="tpn-campo"><span>Transportadora</span>
            <select class="usr-modal-input" id="tpc-transportadora" onchange="_tpcEscolher(this)">
                ${_tpcDados.transportadoras.map(x => `<option value="${_gcEsc(x.chave)}"${x.chave === t.chave ? " selected" : ""}>${_gcEsc(x.nome)}${x.config ? "" : " (sem prazo)"}</option>`).join("")}
            </select></label>

        ${_tpcPedidoHtml(t)}
        <div class="tpn-secao">Prazos, em horas</div>
        <div class="tpn-tres">
            ${horas("tpc-prazo", "Transportadora", c.prazo_horas)}
            ${horas("tpc-prazo-ent", "Entregador (vazio: o mesmo)", c.prazo_entregador_horas)}
            ${horas("tpc-lembrete", "Lembrete faltando (vazio: não enviar)", c.lembrete_horas)}
        </div>

        <div class="tpn-secao">O que o entregador lê no ticket</div>
        <label class="tpn-campo"><span>Mensagem padrão</span>
            <textarea class="usr-modal-input" id="tpc-mensagem" rows="4" maxlength="3000" oninput="_tpcMexeu()">${_gcEsc(c.mensagem_padrao || "")}</textarea></label>
        <label class="tpn-campo"><span>Instruções</span>
            <textarea class="usr-modal-input" id="tpc-instrucoes" rows="5" maxlength="3000" oninput="_tpcMexeu()">${_gcEsc(c.instrucoes || "")}</textarea></label>
        <div class="usr-modal-error" id="tpc-erro"></div>
        <button type="button" class="pv-acao" onclick="_tpcSalvar(this)">${_tpcDados.salva_direto ? "Salvar" : "Enviar para aprovação"}</button>

        <div class="tpn-secao">Mensagem do WhatsApp</div>
        <div class="quinzena-toggle tpn-abas">
            <button type="button" class="quinzena-btn${_tpcAlvo === "entregador" ? " active" : ""}" onclick="_tpcEscolherAlvo('entregador')">Entregador</button>
            <button type="button" class="quinzena-btn${_tpcAlvo === "destinatario" ? " active" : ""}" onclick="_tpcEscolherAlvo('destinatario')">Destinatário</button>
        </div>
        ${_tpcModeloHtml(t)}`;
}

function _tpcPedidoHtml(t) {
    const p = t.pedido;
    if (!p) return "";
    const espera = p.status === "solicitado";
    return `
        <div class="tpn-secao">${espera ? "Mudança aguardando aprovação" : "Última mudança pedida: recusada"}</div>
        ${p.solicitado_por ? `<div class="tpn-linha"><span>Pedida por</span><b>${_gcEsc(p.solicitado_por)}</b></div>` : ""}
        ${p.mudancas.map(m => `<div class="tpn-linha"><span>${_gcEsc(m.rotulo)}</span><b class="tpn-texto">${_gcEsc(m.texto ? m.para : espera ? `${m.de} → ${m.para}` : m.para)}</b></div>`).join("")}
        ${espera && _tpcDados.decide_modelo ? `
            <button type="button" class="pv-acao" onclick="_tpcDecidirPedido(${Number(p.id)}, true, this)">Aprovar</button>
            <button type="button" class="pv-acao tpn-perigo" onclick="_tpcDecidirPedido(${Number(p.id)}, false, this)">Recusar</button>
            <div class="usr-modal-error" id="tpc-erro-pedido"></div>` : ""}`;
}

function _tpcModeloHtml(t) {
    const m = t.modelos[_tpcAlvo];
    const emUso = m.aprovado ? m.aprovado.texto : _tpcAlvo === "entregador" ? _tpcDados.padrao_entregador : "";
    const pedido = m.pedido;
    return `
        <div class="tpn-linha"><span>Em uso</span><b class="tpn-texto${emUso ? "" : " tpn-alerta"}">${_gcEsc(emUso || "Nenhuma: o destinatário não recebe mensagem")}</b></div>
        ${pedido ? `<div class="tpn-linha"><span>${pedido.status === "recusado" ? "Recusada" : "Aguardando aprovação"}</span><b class="tpn-texto">${_gcEsc(pedido.texto)}</b></div>` : ""}
        ${pedido && pedido.status === "solicitado" && _tpcDados.decide_modelo ? `
            <div class="tpn-linha"><span>Nome na Meta</span><b class="tpn-texto">${_gcEsc(pedido.nome)}</b></div>
            <button type="button" class="pv-acao" onclick="_tpcDecidirModelo(${Number(pedido.id)}, true, this)">Aprovar</button>
            <button type="button" class="pv-acao tpn-perigo" onclick="_tpcDecidirModelo(${Number(pedido.id)}, false, this)">Recusar</button>` : ""}
        <label class="tpn-campo"><span>Nova mensagem</span>
            <textarea class="usr-modal-input" id="tpc-modelo" rows="7" maxlength="1200" oninput="_tpcMexeu()">${_gcEsc(pedido ? pedido.texto : emUso)}</textarea></label>
        <div class="tpn-campos">${_tpcDados.campos[_tpcAlvo].map(c =>
            `<button type="button" class="pv-acao" onclick="_tpcInserir('${_gcEsc(c.chave)}')">${_gcEsc(c.rotulo)}</button>`).join("")}</div>
        <div class="usr-modal-error" id="tpc-erro-modelo"></div>
        <button type="button" class="pv-acao" onclick="_tpcPedirModelo(this)">Enviar para aprovação</button>`;
}

function _tpcMexeu() { _tpcMexido = true; }

function _tpcInserir(chave) {
    const el = document.getElementById("tpc-modelo");
    const ini = el.selectionStart, fim = el.selectionEnd, campo = `{${chave}}`;
    el.value = el.value.slice(0, ini) + campo + el.value.slice(fim);
    el.focus();
    el.setSelectionRange(ini + campo.length, ini + campo.length);
    _tpcMexeu();
}

// Salvar uma parte recarrega só os dados dela: o que está escrito na outra fica na tela.
async function _tpcSalvar(botao) {
    const erro = document.getElementById("tpc-erro");
    const v = id => document.getElementById(id).value;
    erro.textContent = "";
    botao.disabled = true;
    try {
        const d = await _tpnApi("/config/" + _tpcChave, "PUT", {
            prazo_horas: v("tpc-prazo"), prazo_entregador_horas: v("tpc-prazo-ent"), lembrete_horas: v("tpc-lembrete"),
            mensagem_padrao: v("tpc-mensagem"), instrucoes: v("tpc-instrucoes"),
        });
        const modelo = v("tpc-modelo");
        if (d.pedido) _tpcDados = await _tpnApi("/config");
        else _tpcAtual().config = d.config;
        _tpcPintar();
        const campo = document.getElementById("tpc-modelo");
        _tpcMexido = campo.value !== modelo;
        campo.value = modelo;
        gcAlert(d.pedido ? "Mudança enviada para aprovação. Até lá continua valendo a configuração atual."
            : "Configuração salva. Vale para os próximos tickets.");
    } catch (err) {
        erro.textContent = err.message;
        botao.disabled = false;
    }
}

async function _tpcComRecarga(botao, acao, aviso, idErro = "tpc-erro-modelo") {
    const erro = document.getElementById(idErro);
    erro.textContent = "";
    botao.disabled = true;
    try {
        await acao();
        _tpcMexido = false;
        await _tpcCarregar();
        gcAlert(aviso);
    } catch (err) {
        erro.textContent = err.message;
        botao.disabled = false;
    }
}

function _tpcPedirModelo(botao) {
    // Recarrega a ficha inteira: prazo ou texto ainda não salvo se perderia aqui.
    const c = _tpcFicha(_tpcAtual());
    const v = id => document.getElementById(id).value;
    const igual = (id, atual) => v(id).trim() === String(atual == null ? "" : atual);
    if (!igual("tpc-prazo", c.prazo_horas) || !igual("tpc-prazo-ent", c.prazo_entregador_horas) || !igual("tpc-lembrete", c.lembrete_horas)
        || !igual("tpc-mensagem", c.mensagem_padrao) || !igual("tpc-instrucoes", c.instrucoes)) {
        document.getElementById("tpc-erro-modelo").textContent = `${_tpcDados.salva_direto ? "Salve" : "Envie"} os prazos e textos acima antes de enviar a mensagem.`;
        return;
    }
    _tpcComRecarga(botao, () => _tpnApi("/modelos", "POST", { transportadora: _tpcChave, alvo: _tpcAlvo, texto: v("tpc-modelo") }),
        "Mensagem enviada para aprovação. Até lá continua valendo a que está em uso.");
}

function _tpcDecidirModelo(id, aprovar, botao) {
    _tpcTrocar(() => _tpcComRecarga(botao, () => _tpnApi(`/modelos/${id}/decidir`, "POST", { aprovar }),
        aprovar ? "Modelo aprovado. Já vale para os próximos envios." : "Modelo recusado."));
}

function _tpcDecidirPedido(id, aprovar, botao) {
    _tpcTrocar(() => _tpcComRecarga(botao, () => _tpnApi(`/config-pedidos/${id}/decidir`, "POST", { aprovar }),
        aprovar ? "Mudança aprovada. Já vale para os próximos tickets." : "Mudança recusada.", "tpc-erro-pedido"));
}

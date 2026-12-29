// ───── CUSTÓDIA ─────
// Pacote que fica guardado no galpão até alguém vir buscar. Bipa-se a entrada quando chega
// e a saída quando é retirado — o estoque é o que entrou e ainda não saiu.
//
// Quatro abas, cada uma com uma coisa só: Entrada e Saída são só o registro (campo de bipe e
// observação); Em custódia é a lista do que está guardado e dos movimentos; Conferência é a
// contagem da prateleira (js/custodia-conferencia.js). A lista morava embaixo do campo de
// entrada e confundia quem estava bipando: parecia que o pacote tinha que aparecer ali.

let _cusDados = { estoque: [], movimentos: [], resumo: {} };
let _cusCarregou = false;  // a lista já veio uma vez (as próximas idas à aba não piscam)
let _cusObs   = [];        // observações rápidas cadastradas
let _cusObsSel = "";       // a que está marcada agora
let _cusTipo  = "entrada"; // entrada | saida | estoque | conferencia
let _cusAba   = "estoque";
let _cusBusca = "";
let _cusMsgTimer = null;

const _CUS_TIPOS = ["entrada", "saida", "estoque", "conferencia"];

function _cusEsc(t) {
    return String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Observação nova é do topo da empresa (diretor, e o dev): a lista é o motivo que sai no
// relatório, e cada um criando a sua versão espalhava o mesmo motivo em vários nomes.
// O servidor recusa igual; aqui só some o botão.
function _cusPodeCriarObs() {
    return !!(window._gcUser && ["dev", "diretor"].includes(window._gcUser.role));
}

function abrirCustodia(event, modo) {
    if (event) event.preventDefault();
    _cusAba    = "estoque";
    _cusBusca  = "";
    _cusObsSel = "";
    _cusCarregou = false;
    const busca = document.getElementById("cus-busca");
    if (busca) busca.value = "";
    mostrarTela("tela-custodia");
    _cusPintarAbas();
    _cusCarregarObs();
    _cusTrocarTipo(_CUS_TIPOS.includes(modo) ? modo : "entrada");
}

// ── Qual aba ──
// A lista só é pedida ao servidor na aba Em custódia, e de novo a cada ida até ela (o que foi
// bipado nas outras abas já aparece). Entrada e saída não precisam dela.
function _cusTrocarTipo(tipo) {
    _cusTipo = tipo;
    _cusPintarTipo();
    const areas = { "cus-area-mov": tipo === "entrada" || tipo === "saida", "cus-area-est": tipo === "estoque", "cus-area-conf": tipo === "conferencia" };
    for (const id in areas) document.getElementById(id).style.display = areas[id] ? "" : "none";
    if (tipo === "conferencia") { _cucAbrir(); return; }
    if (tipo === "estoque") { _cusCarregar(_cusCarregou); return; }
    _cusLimparMsg();
    const campo = document.getElementById("cus-codigo");
    campo.value = "";
    campo.focus();
}

function _cusPintarTipo() {
    document.querySelectorAll("#cus-modos .cus-modo").forEach(b => {
        const ativo = b.dataset.tipo === _cusTipo;
        b.classList.toggle("ativa", ativo);
        b.setAttribute("aria-selected", ativo ? "true" : "false");
    });
    // O texto do campo acompanha a aba. A cor do botão sozinha não segura a atenção de quem
    // está olhando pro pacote, não pro monitor.
    if (_cusTipo === "entrada" || _cusTipo === "saida") {
        document.getElementById("cus-codigo").placeholder = _cusTipo === "entrada"
            ? "Bipe o pacote que está ENTRANDO na custódia"
            : "Bipe o pacote que está SAINDO da custódia";
    }
}

// ── Observações rápidas ──
// O motivo de guardar um pacote se repete o dia inteiro. Digitar à mão toda vez é trabalho
// jogado fora, então os atalhos são o caminho normal e a lista mora no banco: quem cadastrar
// "Avaria" hoje resolve pros outros também.
// Devolve a promessa: a janela de motivo da conferência espera a lista chegar.
function _cusCarregarObs() {
    return fetch(`${API}/custodia/observacoes`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(d => { _cusObs = Array.isArray(d) ? d : []; _cusPintarChips(); })
    .catch(() => { _cusObs = []; _cusPintarChips(); });
}

function _cusPintarChips() {
    const el = document.getElementById("cus-chips");
    if (!el) return;
    // O texto vai pelo índice, não dentro do onclick: observação com aspas quebraria o HTML.
    el.innerHTML = _cusObs.map((o, i) =>
        `<button type="button" class="cus-chip${_cusObsSel === o.texto ? " ativo" : ""}" onclick="_cusEscolherObs(${i})">${_cusEsc(o.texto)}</button>`
    ).join("") + (_cusPodeCriarObs()
        ? `<button type="button" class="pv-acao cus-obs-nova" onclick="_cusAbrirNovaObs()">Nova observação</button>`
        : "");
}

// Clicar de novo na mesma desmarca: é comum o pacote seguinte não ter observação nenhuma, e
// sem como desmarcar a pessoa carregaria o motivo do anterior sem perceber.
function _cusEscolherObs(i) {
    const o = _cusObs[i];
    if (!o) return;
    _cusObsSel = (_cusObsSel === o.texto) ? "" : o.texto;
    _cusPintarChips();
    const campo = document.getElementById("cus-codigo");
    if (campo) campo.focus();
}

function _cusAbrirNovaObs() {
    if (!_cusPodeCriarObs()) return;
    document.getElementById("cus-obs-nova").value = "";
    document.getElementById("cus-obs-erro").textContent = "";
    _abrirModal("modal-cus-obs");
    setTimeout(() => document.getElementById("cus-obs-nova").focus(), 60);
}

function _cusSalvarObs() {
    const texto = document.getElementById("cus-obs-nova").value.trim();
    const erro  = document.getElementById("cus-obs-erro");
    erro.textContent = "";
    if (!texto) { erro.textContent = "Escreva a observação."; return; }

    fetch(`${API}/custodia/observacoes`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ texto })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) { erro.textContent = d.error || "Não foi possível salvar."; return; }
        _fecharModal("modal-cus-obs");
        // Já deixa marcada: quem acabou de cadastrar é porque vai usar agora.
        _cusObsSel = (d.observacao && d.observacao.texto) || texto;
        _cusCarregarObs();
        const campo = document.getElementById("cus-codigo");
        if (campo) campo.focus();
    })
    .catch(() => { erro.textContent = "Erro ao conectar com o servidor."; });
}

// ── Bipagem ──
function _cusCodigoEnter(e) {
    if (e.key === "Enter") { e.preventDefault(); _cusRegistrar(); }
}

function _cusScan() {
    _bteAbrirScanner(codigo => _cusRegistrar(codigo), {
        continuo: true,
        areaCheia: true,
        titulo: _cusTipo === "entrada" ? "Entrada na custódia" : "Saída da custódia",
    });
}

function _cusRegistrar(codigoLido) {
    const campo = document.getElementById("cus-codigo");
    const codigo = String(codigoLido != null ? codigoLido : campo.value).trim().toUpperCase();
    // Com a câmera aberta o campo fica atrás do overlay: focar ali subiria o teclado do
    // celular por cima da imagem.
    if (codigoLido == null) { campo.value = ""; campo.focus(); }
    if (!codigo) return;
    const tipo = _cusTipo;
    const obs  = _cusObsSel;

    fetch(`${API}/custodia/movimento`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, tipo, observacao: obs })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) return _cusResposta(d.error || "Não foi possível registrar.", "erro");
        const m = d.movimento || {};
        _cusResposta(`${codigo} ${m.tipo === "entrada" ? "entrou na" : "saiu da"} custódia${obs ? " · " + obs : ""}`, "ok", codigo);
        // A observação NÃO se limpa: quem está recebendo uma leva de devolução bipa vinte
        // seguidos com o mesmo motivo, e reescolher a cada pacote seria o oposto de atalho.
    })
    .catch(() => _cusResposta("Erro ao conectar com o servidor.", "erro"));
}

// Som e cor no bipe: quem está com o pacote na mão não olha a tela a cada leitura, e é pelo
// apito que percebe que alguma coisa saiu errada. Compartilhado com a conferência: `campoId`
// e `msgId` dizem em qual campo piscar e onde escrever. `codigo` sai em destaque na frase.
function _cusResposta(msg, tipo, codigo, campoId, msgId) {
    // Aviso (bipe repetido na conferência) toca como sucesso: o pacote está contado.
    if (tipo === "erro") { _gcBeepErro(); } else { _gcBeepSucesso(); }
    const wrap = document.getElementById(campoId || "cus-campo");
    if (wrap) {
        wrap.classList.remove("flash-ok", "flash-err", "flash-aviso");
        void wrap.offsetWidth;   // reinicia a animação em bipes seguidos
        wrap.classList.add(tipo === "ok" ? "flash-ok" : tipo === "aviso" ? "flash-aviso" : "flash-err");
        setTimeout(() => wrap.classList.remove("flash-ok", "flash-err", "flash-aviso"), 900);
    }
    const el = document.getElementById(msgId || "cus-msg");
    if (el) {
        let html = _cusEsc(msg);
        if (codigo) {
            const c = _cusEsc(codigo);
            html = html.replace(c, `<span class="cus-msg-cod">${c}</span>`);
        }
        el.className = "cus-msg " + (tipo === "ok" ? "ok" : tipo === "aviso" ? "aviso" : "erro");
        el.innerHTML = html;
        clearTimeout(_cusMsgTimer);
        _cusMsgTimer = setTimeout(() => { el.className = "cus-msg"; el.innerHTML = ""; }, 8000);
    }
    // Com a câmera em tela cheia esta mensagem fica atrás do overlay.
    if (document.getElementById("bte-scan-overlay")) _bteScanStatus(msg, tipo);
}

function _cusLimparMsg() {
    clearTimeout(_cusMsgTimer);
    const el = document.getElementById("cus-msg");
    if (el) { el.className = "cus-msg"; el.innerHTML = ""; }
}

// ── Carregar ──
function _cusCarregar(silencioso) {
    const empty = document.getElementById("cus-empty");
    if (!silencioso) {
        skMostrar(empty, "tabela");
        empty.style.display = "";
        document.getElementById("cus-resultado").style.display = "none";
    }
    fetch(`${API}/custodia`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(d => {
        if (d && d.error) { skFim(empty, d.error); return; }
        _cusDados = d;
        _cusCarregou = true;
        empty.style.display = "none";
        document.getElementById("cus-resultado").style.display = "";
        _cusRenderResumo();
        _cusRenderLista();
    })
    .catch(() => skFim(empty, "Erro ao conectar com o servidor."));
}

// Números numa faixa sem caixa, o mesmo desenho do Planejamento (.pv-kpis).
function _cusRenderResumo() {
    const r = _cusDados.resumo || {};
    const kpi = (rotulo, valor) =>
        `<div class="pv-kpi"><span class="pv-kpi-rot">${rotulo}</span><span class="pv-kpi-val">${valor}</span></div>`;
    document.getElementById("cus-resumo").innerHTML =
        kpi("Em custódia", r.em_custodia || 0) +
        kpi("Entradas hoje", r.entradas_hoje || 0) +
        kpi("Saídas hoje", r.saidas_hoje || 0);
}

// ── Abas e lista ──
function _cusTrocarAba(aba) {
    _cusAba = aba;
    _cusPintarAbas();
    _cusRenderLista();
}

function _cusPintarAbas() {
    document.querySelectorAll("#cus-abas .filtro-tab").forEach(b =>
        b.classList.toggle("active", b.dataset.aba === _cusAba));
}

function _cusFiltrar(valor) {
    _cusBusca = String(valor || "").trim().toUpperCase();
    _cusRenderLista();
}

// Células que a lista da custódia e a da conferência dividem.
function _cusTdCodigo(c) {
    return `<td data-label="Código" class="cus-cod">${_cusEsc(c)}</td>`;
}
function _cusTdTexto(rotulo, v, classe) {
    return `<td data-label="${rotulo}"${classe ? ` class="${classe}"` : ""}>${v ? _cusEsc(v) : `<span class="cus-nada">—</span>`}</td>`;
}

function _cusRenderLista() {
    const estoque = _cusAba === "estoque";
    const bruto = estoque ? (_cusDados.estoque || []) : (_cusDados.movimentos || []);
    const lista = _cusBusca
        ? bruto.filter(l => String(l.codigo || "").toUpperCase().includes(_cusBusca))
        : bruto;

    document.getElementById("cus-thead").innerHTML = estoque
        ? `<tr><th>Código</th><th>Observação</th><th>Guardado por</th><th>Entrou em</th></tr>`
        : `<tr><th>Código</th><th>Movimento</th><th>Observação</th><th>Usuário</th><th>Data/Hora</th></tr>`;

    const colunas = estoque ? 4 : 5;
    if (!lista.length) {
        document.getElementById("cus-tbody").innerHTML =
            `<tr><td colspan="${colunas}" class="cus-vazio">${
                _cusBusca ? "Nenhum código com essa busca."
                    : estoque ? "Nenhum pacote em custódia." : "Nenhum movimento registrado."}</td></tr>`;
        return;
    }

    // A tela mostra o começo da lista; o arquivo inteiro sai pela exportação. Despejar
    // milhares de linhas aqui trava o navegador e não ajuda ninguém a achar nada.
    const mostrar = lista.slice(0, 300);
    document.getElementById("cus-tbody").innerHTML = mostrar.map(l => estoque ? `
        <tr>
            ${_cusTdCodigo(l.codigo)}
            ${_cusTdTexto("Observação", l.observacao)}
            ${_cusTdTexto("Guardado por", l.usuario_nome)}
            ${_cusTdTexto("Entrou em", l.data_hora_brasilia, "cus-quando")}
        </tr>` : `
        <tr>
            ${_cusTdCodigo(l.codigo)}
            <td data-label="Movimento"><span class="cus-tipo ${l.tipo === "entrada" ? "entrada" : "saida"}">${
                l.tipo === "entrada" ? "Entrada" : "Saída"}</span></td>
            ${_cusTdTexto("Observação", l.observacao)}
            ${_cusTdTexto("Usuário", l.usuario_nome)}
            ${_cusTdTexto("Data/Hora", l.data_hora_brasilia, "cus-quando")}
        </tr>`).join("") + (lista.length > mostrar.length
        ? `<tr><td colspan="${colunas}" class="cus-vazio">
             + ${lista.length - mostrar.length} não mostrados — use a exportação para ver tudo</td></tr>`
        : "");
}

// ───── EXPORTAÇÃO ─────
// Um botão só. Antes eram dois — "estoque" e "movimentos" — e ninguém adivinha a diferença
// olhando pro rótulo; agora a escolha é a primeira pergunta dentro do modal.
//
// O filtro roda aqui no navegador sobre o que já foi carregado, igual ao de Pacotes
// Faltantes: mexer no seletor não custa uma ida ao servidor a cada ajuste.

function _cusDataISO(dataHoraBrasilia) {
    const m = String(dataHoraBrasilia || "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function _cusAbrirExportar() {
    const movs = _cusDados.movimentos || [];
    const usuarios = [...new Set(movs.map(r => r.usuario_nome).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    // As observações do filtro saem do que foi usado de fato, não da lista cadastrada: o que
    // interessa é filtrar o que existe no histórico.
    const obsUsadas = [...new Set(movs.map(r => r.observacao).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

    document.getElementById("cus-exp-usuario").innerHTML =
        `<option value="">Todos os usuários</option>` + usuarios.map(u => `<option value="${_cusEsc(u)}">${_cusEsc(u)}</option>`).join("");
    document.getElementById("cus-exp-obs").innerHTML =
        `<option value="">Todas as observações</option>` + obsUsadas.map(o => `<option value="${_cusEsc(o)}">${_cusEsc(o)}</option>`).join("");
    // Abre sempre no histórico. Herdar a aba parecia esperto, mas quem abre o modal pelo
    // botão espera ver o calendário — e ele sumia sem explicação quando a aba era estoque.
    document.getElementById("cus-exp-fonte").value = "movimentos";
    document.getElementById("cus-exp-tipo").value = "";
    document.getElementById("cus-exp-de").value  = "";
    document.getElementById("cus-exp-ate").value = "";
    document.getElementById("cus-exp-erro").textContent = "";
    document.getElementById("cus-drp-label").innerText = "Todo o período";
    document.getElementById("cus-drp-panel").style.display = "none";
    _cusDrpMesRef = new Date();
    _cusDrpInicio = null;
    _cusDrpFim    = null;
    _cusExpTrocarFonte();
    _abrirModal("modal-cus-exportar");
}

// Estoque é uma foto de agora: período, tipo de movimento e usuário não querem dizer nada
// ali, e deixar os campos à mostra sugeriria um filtro que não existe.
function _cusExpTrocarFonte() {
    const estoque = document.getElementById("cus-exp-fonte").value === "estoque";
    document.getElementById("cus-exp-filtros").style.display = estoque ? "none" : "";
    // Some com os filtros mas diz por quê: campo que desaparece sem explicação faz a pessoa
    // achar que a tela quebrou, que foi exatamente o que aconteceu com o calendário.
    document.getElementById("cus-exp-nota").style.display = estoque ? "" : "none";
}

function _cusExportar() {
    const erroEl = document.getElementById("cus-exp-erro");
    erroEl.textContent = "";

    if (document.getElementById("cus-exp-fonte").value === "estoque") {
        const lista = _cusDados.estoque || [];
        if (!lista.length) { erroEl.textContent = "Não há pacotes em custódia para exportar."; return; }
        const linhas = lista.map(r => ({
            "Código":       r.codigo || "",
            "Observação":   r.observacao || "",
            "Guardado por": r.usuario_nome || "",
            "Entrou em":    r.data_hora_brasilia || "",
        }));
        _cusBaixar(linhas, "Em custódia", ["Custodia_Estoque", new Date().toISOString().slice(0, 10)]);
        return;
    }

    const de   = document.getElementById("cus-exp-de").value;
    const ate  = document.getElementById("cus-exp-ate").value;
    const tipo = document.getElementById("cus-exp-tipo").value;
    const usr  = document.getElementById("cus-exp-usuario").value;
    const obs  = document.getElementById("cus-exp-obs").value;

    const filtrados = (_cusDados.movimentos || []).filter(r => {
        if (tipo && r.tipo !== tipo) return false;
        if (usr && r.usuario_nome !== usr) return false;
        if (obs && (r.observacao || "") !== obs) return false;
        if (de || ate) {
            const iso = _cusDataISO(r.data_hora_brasilia);
            if (!iso) return false;
            if (de && iso < de) return false;
            if (ate && iso > ate) return false;
        }
        return true;
    });

    if (!filtrados.length) { erroEl.textContent = "Nenhum movimento encontrado com esses filtros."; return; }

    // Ordem cronológica no arquivo: a tela mostra o mais recente primeiro, mas planilha de
    // movimentação se lê do começo pro fim.
    const linhas = filtrados.slice().reverse().map(r => ({
        "Código":     r.codigo || "",
        "Movimento":  r.tipo === "entrada" ? "Entrada" : "Saída",
        "Observação": r.observacao || "",
        "Usuário":    r.usuario_nome || "",
        "Data/Hora":  r.data_hora_brasilia || "",
    }));

    const nome = ["Custodia_Movimentos"];
    if (tipo) nome.push(tipo === "entrada" ? "Entradas" : "Saidas");
    if (usr)  nome.push(usr);
    if (obs)  nome.push(obs);
    if (de || ate) nome.push(`${de || "inicio"}_a_${ate || "fim"}`);
    _cusBaixar(linhas, "Custódia", nome);
}

function _cusBaixar(linhas, aba, partesNome) {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), aba);
    const nome = partesNome.map(p => String(p).replace(/[\\/:*?"<>|]/g, "")).join("_");
    XLSX.writeFile(wb, nome + ".xlsx");
    _fecharModal("modal-cus-exportar");
}

// ── Seletor de intervalo de datas (mesmo componente visual das outras telas) ──
let _cusDrpMesRef = new Date();
let _cusDrpInicio = null;
let _cusDrpFim    = null;

function _cusDrpDiaChave(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function _cusDrpFormatarBR(d) {
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function _cusDrpToggle() {
    const painel = document.getElementById("cus-drp-panel");
    const vaiAbrir = painel.style.display === "none";
    painel.style.display = vaiAbrir ? "" : "none";
    if (vaiAbrir) _cusDrpRenderGrid();
}

function _cusDrpMudarMes(delta) {
    _cusDrpMesRef.setMonth(_cusDrpMesRef.getMonth() + delta);
    _cusDrpRenderGrid();
}

function _cusDrpClicarDia(chave) {
    const [y, m, d] = chave.split("-").map(Number);
    const dia = new Date(y, m - 1, d);
    if (!_cusDrpInicio || _cusDrpFim) {
        _cusDrpInicio = dia; _cusDrpFim = null;
    } else if (dia < _cusDrpInicio) {
        _cusDrpFim = _cusDrpInicio; _cusDrpInicio = dia;
    } else {
        _cusDrpFim = dia;
    }
    _cusDrpRenderGrid();
}

function _cusDrpRenderGrid() {
    const ref = _cusDrpMesRef;
    const ano = ref.getFullYear(), mes = ref.getMonth();
    const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
    document.getElementById("cus-drp-mes-label").innerText = `${MESES[mes]} ${ano}`;

    const inicioGrid = new Date(ano, mes, 1);
    inicioGrid.setDate(inicioGrid.getDate() - inicioGrid.getDay());

    const hojeChave   = _cusDrpDiaChave(new Date());
    const inicioChave = _cusDrpInicio ? _cusDrpDiaChave(_cusDrpInicio) : null;
    const fimChave    = _cusDrpFim    ? _cusDrpDiaChave(_cusDrpFim)    : null;

    let html = "";
    const cursor = new Date(inicioGrid);
    for (let i = 0; i < 42; i++) {
        const chave     = _cusDrpDiaChave(cursor);
        const dow       = cursor.getDay();
        const foraDoMes = cursor.getMonth() !== mes;
        const emRange   = inicioChave && fimChave && chave >= inicioChave && chave <= fimChave;
        const ehInicio  = chave === inicioChave;
        const ehFim     = chave === fimChave;
        const unico     = inicioChave && !fimChave && ehInicio;

        let classes = "drp-day";
        if (foraDoMes) classes += " fora-mes";
        if (chave === hojeChave) classes += " hoje";
        if (emRange) classes += " in-range";
        if (emRange && (dow === 0 || ehInicio)) classes += " range-l";
        if (emRange && (dow === 6 || ehFim))    classes += " range-r";
        if (ehInicio || ehFim || unico) classes += " selecionado";

        html += `<button type="button" class="${classes}" onclick="_cusDrpClicarDia('${chave}')">${cursor.getDate()}</button>`;
        cursor.setDate(cursor.getDate() + 1);
    }
    document.getElementById("cus-drp-grid").innerHTML = html;
}

function _cusDrpLimpar() {
    _cusDrpInicio = null; _cusDrpFim = null;
    document.getElementById("cus-exp-de").value  = "";
    document.getElementById("cus-exp-ate").value = "";
    document.getElementById("cus-drp-label").innerText = "Todo o período";
    document.getElementById("cus-drp-panel").style.display = "none";
}

function _cusDrpAplicar() {
    const inicio = _cusDrpInicio;
    const fim    = _cusDrpFim || _cusDrpInicio;
    document.getElementById("cus-exp-de").value  = inicio ? _cusDrpDiaChave(inicio) : "";
    document.getElementById("cus-exp-ate").value = fim    ? _cusDrpDiaChave(fim)    : "";
    document.getElementById("cus-drp-label").innerText = !inicio
        ? "Todo o período"
        : (_cusDrpDiaChave(inicio) === _cusDrpDiaChave(fim)
            ? _cusDrpFormatarBR(inicio)
            : `${_cusDrpFormatarBR(inicio)} – ${_cusDrpFormatarBR(fim)}`);
    document.getElementById("cus-drp-panel").style.display = "none";
}

// Fecha o painel no clique fora. composedPath() e não contains(): a grade é reconstruída via
// innerHTML no clique, então o nó clicado já não existe quando o evento chega aqui.
document.addEventListener("click", e => {
    const wrap = document.getElementById("cus-drp-wrap");
    if (!wrap) return;
    const dentro = e.composedPath ? e.composedPath().includes(wrap) : wrap.contains(e.target);
    if (dentro) return;
    const painel = document.getElementById("cus-drp-panel");
    if (painel) painel.style.display = "none";
});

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
let _cusObs   = [];        // observações rápidas cadastradas (as duas listas: entrada e saída)
let _cusObsSel = { entrada: "", saida: "" };  // a marcada em cada aba
let _cusTipo  = "entrada"; // entrada | saida | estoque | conferencia
let _cusAba   = "estoque";
let _cusBusca = "";
let _cusMsgTimer = null;
let _cusVisiveis = [];     // linhas na tela agora (o Excluir aponta pelo índice)
let _cusExcluindo = null;  // código na janela de exclusão
let _cusRegra = [];        // textos que o código precisa ter pra entrar (regra da empresa)
let _cusRegraEdit = [];    // cópia de trabalho da janela da regra

const _CUS_TIPOS = ["entrada", "saida", "estoque", "conferencia"];

function _cusEsc(t) {
    return String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Observação nova é do topo da empresa (diretor, e o dev): a lista é o motivo que sai no
// relatório, e cada um criando a sua versão espalhava o mesmo motivo em vários nomes.
// O servidor recusa igual; aqui só some o botão.
function _cusEhTopo() {
    return !!(window._gcUser && ["dev", "diretor"].includes(window._gcUser.role));
}
function _cusPodeCriarObs() { return _cusEhTopo(); }

// Cada polo tem a sua custódia. Na empresa que divide por polo, quem não tem polo escolhe antes
// de usar: o que ele bipasse ficaria num "sem polo" que nenhum colega vê. O servidor recusa com
// sem_polo (e /custodia/regras avisa com precisa_polo); aqui abre a mesma escolha das telas da
// Shopee (js/shopee-polo.js), que fica no cadastro. Escolhido, a tela abre de novo, já no polo.
function _cusPedirPoloSe(d) {
    if (!d || !(d.sem_polo || d.precisa_polo)) return false;
    if (typeof gcPoloPerguntar !== "function") return false;
    if (typeof gcPoloInvalidar === "function") gcPoloInvalidar();
    gcPoloPerguntar(() => abrirCustodia(null, _cusTipo));
    return true;
}

function abrirCustodia(event, modo) {
    if (event) event.preventDefault();
    _cusAba    = "estoque";
    _cusBusca  = "";
    _cusObsSel = { entrada: "", saida: "" };
    _cusCarregou = false;
    _cusFiltros = { estoque: _cusFiltroVazio(), movimentos: _cusFiltroVazio() };
    const busca = document.getElementById("cus-busca");
    if (busca) busca.value = "";
    mostrarTela("tela-custodia");
    _cusPintarAbas();
    _cusCarregarObs();
    _cusCarregarRegra();
    _cusTrocarTipo(_CUS_TIPOS.includes(modo) ? modo : "entrada");
}

// ── Qual aba ──
// A lista só é pedida ao servidor na aba Em custódia, e de novo a cada ida até ela (o que foi
// bipado nas outras abas já aparece). Entrada e saída não precisam dela.
function _cusTrocarTipo(tipo) {
    _cusTipo = tipo;
    _cusPintarTipo();
    _cusPintarRegra();
    _cusPintarChips();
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
// Entrada e saída têm listas separadas: o motivo de guardar (devolução, avaria) não é o de
// tirar (retirado pelo cliente, voltou pra rota). Cada aba mostra só a sua e lembra a sua
// marcada. Observação antiga, de antes da divisão, é de entrada.
// Devolve a promessa: a janela de motivo da conferência espera a lista chegar.
function _cusCarregarObs() {
    return fetch(`${API}/custodia/observacoes`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(d => { _cusObs = Array.isArray(d) ? d : []; _cusPintarChips(); })
    .catch(() => { _cusObs = []; _cusPintarChips(); });
}

function _cusObsDe(tipo) {
    return _cusObs.filter(o => (o.tipo === "saida" ? "saida" : "entrada") === tipo);
}

// Só Entrada e Saída têm observação; nas outras abas fica a da entrada (os chips nem aparecem).
function _cusTipoObs() { return _cusTipo === "saida" ? "saida" : "entrada"; }

function _cusPintarChips() {
    const el = document.getElementById("cus-chips");
    if (!el) return;
    const tipo = _cusTipoObs();
    const sel = _cusObsSel[tipo];
    const lista = _cusObsDe(tipo);
    // O texto vai pelo índice, não dentro do onclick: observação com aspas quebraria o HTML.
    el.innerHTML = lista.map((o, i) =>
        `<button type="button" class="cus-chip${sel === o.texto ? " ativo" : ""}" onclick="_cusEscolherObs(${i})">${_cusEsc(o.texto)}</button>`
    ).join("") + (_cusPodeCriarObs()
        ? `<button type="button" class="pv-acao cus-obs-nova" onclick="_cusAbrirNovaObs()">Nova observação</button>`
        : (lista.length ? "" : `<span class="cus-obs-vazia">Nenhuma observação de ${tipo === "saida" ? "saída" : "entrada"} cadastrada.</span>`));
}

// Clicar de novo na mesma desmarca: é comum o pacote seguinte não ter observação nenhuma, e
// sem como desmarcar a pessoa carregaria o motivo do anterior sem perceber.
function _cusEscolherObs(i) {
    const tipo = _cusTipoObs();
    const o = _cusObsDe(tipo)[i];
    if (!o) return;
    _cusObsSel[tipo] = (_cusObsSel[tipo] === o.texto) ? "" : o.texto;
    _cusPintarChips();
    const campo = document.getElementById("cus-codigo");
    if (campo) campo.focus();
}

function _cusAbrirNovaObs() {
    if (!_cusPodeCriarObs()) return;
    document.getElementById("cus-obs-nova").value = "";
    document.getElementById("cus-obs-erro").textContent = "";
    const titulo = document.getElementById("cus-obs-titulo");
    if (titulo) titulo.textContent = _cusTipoObs() === "saida" ? "Nova observação de saída" : "Nova observação de entrada";
    _abrirModal("modal-cus-obs");
    setTimeout(() => document.getElementById("cus-obs-nova").focus(), 60);
}

function _cusSalvarObs() {
    const texto = document.getElementById("cus-obs-nova").value.trim();
    const erro  = document.getElementById("cus-obs-erro");
    erro.textContent = "";
    if (!texto) { erro.textContent = "Escreva a observação."; return; }
    // Vai pra lista da aba aberta (a janela não muda de aba, então o tipo é o de quando abriu).
    const tipo = _cusTipoObs();

    fetch(`${API}/custodia/observacoes`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ texto, tipo })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) { erro.textContent = d.error || "Não foi possível salvar."; return; }
        _fecharModal("modal-cus-obs");
        // Já deixa marcada: quem acabou de cadastrar é porque vai usar agora.
        _cusObsSel[tipo] = (d.observacao && d.observacao.texto) || texto;
        _cusCarregarObs();
        const campo = document.getElementById("cus-codigo");
        if (campo) campo.focus();
    })
    .catch(() => { erro.textContent = "Erro ao conectar com o servidor."; });
}

// ── Códigos aceitos na entrada ──
// Regra da empresa (custodia.entrada_contem): o código tem que ter um destes textos pra entrar
// (a GC exige "TX"). Quem recusa é o servidor, com o apito de erro de sempre; aqui o diretor vê
// a regra na aba Entrada e muda. Os outros não veem a linha: a recusa já diz o que falta.
function _cusCarregarRegra() {
    if (!_cusEhTopo()) return;
    fetch(`${API}/custodia/regras`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(d => { _cusRegra = Array.isArray(d && d.entrada_contem) ? d.entrada_contem : []; _cusPintarRegra(); _cusPedirPoloSe(d); })
    .catch(() => {});
}

function _cusTextoRegra(lista) {
    return lista.length ? "código com " + lista.map(t => `"${_cusEsc(t)}"`).join(" ou ") : "qualquer código";
}

function _cusPintarRegra() {
    const el = document.getElementById("cus-regra");
    if (!el) return;
    const mostra = _cusEhTopo() && _cusTipo === "entrada";
    el.style.display = mostra ? "" : "none";
    if (!mostra) return;
    el.innerHTML = `<span class="cus-obs-rot">Aceita</span><span class="cus-regra-val">${_cusTextoRegra(_cusRegra)}</span>` +
        `<button type="button" class="pv-acao" onclick="_cusAbrirRegra()">Alterar</button>`;
}

const _CUS_REGRA_MAX = 10;

function _cusAbrirRegra() {
    if (!_cusEhTopo()) return;
    _cusRegraEdit = _cusRegra.length ? _cusRegra.slice() : [""];
    document.getElementById("cus-regra-erro").textContent = "";
    _cusRegraDesenhar();
    _abrirModal("modal-cus-regra");
}

function _cusRegraDesenhar() {
    const el = document.getElementById("cus-regra-lista");
    if (!el) return;
    el.innerHTML = _cusRegraEdit.map((t, i) => `
        <div class="cus-regra-item">
            <input type="text" class="usr-modal-input" value="${_cusEsc(t)}" maxlength="30" placeholder="Ex.: TX"
                   aria-label="Texto ${i + 1}" autocomplete="off" spellcheck="false" oninput="_cusRegraEdit[${i}] = this.value">
            <button type="button" class="mac-remover" onclick="_cusRegraTirar(${i})">Remover</button>
        </div>`).join("");
    document.getElementById("cus-regra-mais").style.display = _cusRegraEdit.length >= _CUS_REGRA_MAX ? "none" : "";
}

function _cusRegraAdicionar() {
    if (_cusRegraEdit.length >= _CUS_REGRA_MAX) return;
    _cusRegraEdit.push("");
    _cusRegraDesenhar();
}

function _cusRegraTirar(i) {
    _cusRegraEdit.splice(i, 1);
    if (!_cusRegraEdit.length) _cusRegraEdit.push("");
    _cusRegraDesenhar();
}

function _cusSalvarRegra() {
    const erro = document.getElementById("cus-regra-erro");
    const botao = document.getElementById("cus-regra-salvar");
    erro.textContent = "";
    const valor = _cusRegraEdit.map(t => String(t || "").trim()).filter(Boolean);
    botao.disabled = true;
    fetch(`${API}/admin/empresa/config/custodia.entrada_contem`, {
        method: "PUT",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ valor })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        botao.disabled = false;
        if (!ok) { erro.textContent = d.error || "Não foi possível salvar."; return; }
        _cusRegra = Array.isArray(d.valor) ? d.valor : valor;
        _cusPintarRegra();
        _fecharModal("modal-cus-regra");
        const campo = document.getElementById("cus-codigo");
        if (campo) campo.focus();
    })
    .catch(() => { botao.disabled = false; erro.textContent = "Erro ao conectar com o servidor."; });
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
    const obs  = _cusObsSel[_cusTipoObs()];
    // Sem observação marcada o pacote não é registrado (o servidor recusa igual). O campo já
    // foi limpo: com leitor de código, o próximo bipe colaria no texto que ficou.
    if (!obs) {
        return _cusResposta(_cusObsDe(_cusTipoObs()).length
            ? `${codigo} não foi registrado: escolha a observação antes de bipar.`
            : `${codigo} não foi registrado: nenhuma observação de ${tipo === "saida" ? "saída" : "entrada"} cadastrada. Peça ao diretor para cadastrar.`, "erro", codigo);
    }

    fetch(`${API}/custodia/movimento`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, tipo, observacao: obs })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) { _cusPedirPoloSe(d); return _cusResposta(d.error || "Não foi possível registrar.", "erro", codigo); }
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
        if (d && d.error) { skFim(empty, d.error); _cusPedirPoloSe(d); return; }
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

// ── Filtros das listas ──
// Funil no cabeçalho, o mesmo do Backlog da Shopee (js/col-filtro.js): marcar valores e
// ordenar. Na coluna de data o funil abre o período, com dia e hora. Guardados e Movimentos
// guardam cada um os seus filtros; tudo roda aqui, sobre o que já veio do servidor.
const _CUS_COLUNAS = {
    estoque: [
        { chave: "codigo",     rotulo: "Código" },
        { chave: "observacao", rotulo: "Observação",   filtro: "valores" },
        { chave: "usuario",    rotulo: "Guardado por", filtro: "valores" },
        { chave: "quando",     rotulo: "Entrou em",    filtro: "periodo" },
    ],
    movimentos: [
        { chave: "codigo",     rotulo: "Código" },
        { chave: "tipo",       rotulo: "Movimento",  filtro: "valores" },
        { chave: "observacao", rotulo: "Observação", filtro: "valores" },
        { chave: "usuario",    rotulo: "Usuário",    filtro: "valores" },
        { chave: "quando",     rotulo: "Data/Hora",  filtro: "periodo" },
    ],
};
const _CUS_ROTULO_TIPO = { entrada: "Entrada", saida: "Saída", exclusao: "Excluído" };
const _CUS_FUNIL = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`;

let _cusFiltros = { estoque: _cusFiltroVazio(), movimentos: _cusFiltroVazio() };
// valores: { coluna: Set dos valores que ficam (sem a chave = todos) }; ordem: { chave, dir }.
function _cusFiltroVazio() { return { valores: {}, periodo: null, ordem: null }; }

function _cusValor(l, chave) {
    if (chave === "tipo") return _CUS_ROTULO_TIPO[l.tipo] || l.tipo || "";
    if (chave === "observacao") return l.observacao || "";
    if (chave === "usuario") return l.usuario_nome || "";
    if (chave === "codigo") return l.codigo || "";
    return l.data_hora_brasilia || "";
}

// "29/12/2026, 14:15:04" → "2026-12-29 14:15:04": ordena e compara como texto.
function _cusChaveQuando(dataHora) {
    const m = String(dataHora || "").match(/^(\d{2})\/(\d{2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4].padStart(2, "0")}:${m[5]}:${m[6] || "00"}` : "";
}

function _cusTemFiltro(f) {
    return !!(f.periodo || f.ordem || Object.values(f.valores).some(Boolean));
}

// Linhas que passam pela busca e pelos filtros. `exceto`: a coluna cujo funil está abrindo
// não se filtra a si mesma, senão o que foi desmarcado sumiria da lista pra marcar de novo
// (é o que a planilha faz).
function _cusLinhas(exceto) {
    const f = _cusFiltros[_cusAba];
    const bruto = _cusAba === "estoque" ? (_cusDados.estoque || []) : (_cusDados.movimentos || []);
    const lim = f.periodo && exceto !== "quando" ? colfPeriodoLimites(f.periodo) : null;
    return bruto.filter(l => {
        if (_cusBusca && !String(l.codigo || "").toUpperCase().includes(_cusBusca)) return false;
        for (const chave in f.valores) {
            const sel = f.valores[chave];
            if (!sel || chave === exceto) continue;
            if (!sel.has(String(_cusValor(l, chave)).trim())) return false;
        }
        if (lim) {
            const q = _cusChaveQuando(l.data_hora_brasilia);
            if (!q || q < lim.ini || q > lim.fim) return false;
        }
        return true;
    });
}

function _cusListaVisivel() {
    const lista = _cusLinhas(null);
    const o = _cusFiltros[_cusAba].ordem;
    if (!o) return lista;
    if (o.chave === "quando") {
        const sinal = o.dir === "desc" ? -1 : 1;
        return lista.slice().sort((a, b) => {
            const x = _cusChaveQuando(a.data_hora_brasilia), y = _cusChaveQuando(b.data_hora_brasilia);
            return (x < y ? -1 : x > y ? 1 : 0) * sinal;
        });
    }
    return lista.slice().sort((a, b) => colfCompara(_cusValor(a, o.chave), _cusValor(b, o.chave), o.dir));
}

function _cusAbrirFiltro(btn, chave) {
    const f = _cusFiltros[_cusAba];
    const atual = f.ordem && f.ordem.chave === chave ? f.ordem.dir : null;
    // Uma ordem por vez: ordenar por outra coluna troca; desligar aqui só desliga se era esta.
    const ordenar = dir => {
        if (dir) f.ordem = { chave, dir };
        else if (f.ordem && f.ordem.chave === chave) f.ordem = null;
    };
    if (chave === "quando") {
        colfAbrirPeriodo(btn, {
            periodo: f.periodo,
            ordenar: { atual },
            aoAplicar: (periodo, dir) => { f.periodo = periodo; ordenar(dir); _cusRenderLista(); },
        });
        return;
    }
    colfAbrir(btn, {
        valores: _cusLinhas(chave).map(l => _cusValor(l, chave)),
        selecionados: f.valores[chave] || null,
        ordenar: { atual },
        aoAplicar: (sel, dir) => { f.valores[chave] = sel; ordenar(dir); _cusRenderLista(); },
    });
}

function _cusLimparFiltros() {
    _cusFiltros[_cusAba] = _cusFiltroVazio();
    _cusRenderLista();
}

function _cusTh(col) {
    if (!col.filtro) return `<th>${col.rotulo}</th>`;
    const f = _cusFiltros[_cusAba];
    const filtrado = col.filtro === "periodo" ? !!f.periodo : !!f.valores[col.chave];
    const ativo = filtrado || (f.ordem && f.ordem.chave === col.chave);
    const dica = col.filtro === "periodo" && f.periodo ? colfPeriodoTexto(f.periodo) : "Filtrar / ordenar";
    return `<th><span class="colf-th">${col.rotulo}<button type="button" class="colf-btn${ativo ? " ativo" : ""}" data-col="${col.chave}" onclick="_cusAbrirFiltro(this,'${col.chave}')" title="${_cusEsc(dica)}" aria-label="Filtrar ${col.rotulo}">${_CUS_FUNIL}</button></span></th>`;
}

function _cusRenderLista() {
    const estoque = _cusAba === "estoque";
    const f = _cusFiltros[_cusAba];
    const total = (estoque ? _cusDados.estoque : _cusDados.movimentos) || [];
    const lista = _cusListaVisivel();
    const comFiltro = _cusTemFiltro(f);

    // Guardados ganha a coluna do Excluir, sem título.
    document.getElementById("cus-thead").innerHTML =
        `<tr>${_CUS_COLUNAS[_cusAba].map(_cusTh).join("")}${estoque ? "<th></th>" : ""}</tr>`;

    // Com filtro ligado a barra diz quantos sobraram e oferece limpar; o período escrito,
    // porque o funil azul sozinho não diz qual é.
    const conta = document.getElementById("cus-filtro-conta");
    const limpar = document.getElementById("cus-limpar-filtros");
    if (conta) conta.textContent = (comFiltro || _cusBusca)
        ? `${lista.length} de ${total.length}${f.periodo ? " · " + colfPeriodoTexto(f.periodo) : ""}` : "";
    if (limpar) limpar.style.display = comFiltro ? "" : "none";

    const colunas = 5;   // Guardados: 4 + Excluir; Movimentos: 5
    if (!lista.length) {
        _cusVisiveis = [];
        document.getElementById("cus-tbody").innerHTML =
            `<tr><td colspan="${colunas}" class="cus-vazio">${
                comFiltro ? "Nenhum pacote com esses filtros."
                : _cusBusca ? "Nenhum código com essa busca."
                : estoque ? "Nenhum pacote em custódia." : "Nenhum movimento registrado."}</td></tr>`;
        return;
    }

    // A tela mostra o começo da lista; o arquivo inteiro sai pela exportação. Despejar
    // milhares de linhas aqui trava o navegador e não ajuda ninguém a achar nada.
    const mostrar = lista.slice(0, 300);
    _cusVisiveis = mostrar;
    document.getElementById("cus-tbody").innerHTML = mostrar.map((l, i) => estoque ? `
        <tr>
            ${_cusTdCodigo(l.codigo)}
            ${_cusTdTexto("Observação", l.observacao)}
            ${_cusTdTexto("Guardado por", l.usuario_nome)}
            ${_cusTdTexto("Entrou em", l.data_hora_brasilia, "cus-quando")}
            <td data-label="" class="cuc-acao-td"><button type="button" class="pv-acao cuc-perigo" onclick="_cusAbrirExcluir(${i})">Excluir</button></td>
        </tr>` : `
        <tr>
            ${_cusTdCodigo(l.codigo)}
            <td data-label="Movimento"><span class="cus-tipo ${_CUS_ROTULO_TIPO[l.tipo] ? l.tipo : ""}">${_cusEsc(_cusValor(l, "tipo"))}</span></td>
            ${_cusTdTexto("Observação", l.observacao)}
            ${_cusTdTexto("Usuário", l.usuario_nome)}
            ${_cusTdTexto("Data/Hora", l.data_hora_brasilia, "cus-quando")}
        </tr>`).join("") + (lista.length > mostrar.length
        ? `<tr><td colspan="${colunas}" class="cus-vazio">
             + ${lista.length - mostrar.length} não mostrados — use a exportação para ver tudo</td></tr>`
        : "");
}

// ── Excluir um pacote guardado ──
// Tira da lista sem contar como saída (bipe por engano, pacote que nunca esteve ali). O motivo
// é obrigatório e vai pra Movimentos, junto com quem excluiu e quando.
function _cusAbrirExcluir(i) {
    const l = _cusVisiveis[i];
    if (!l) return;
    _cusExcluindo = l.codigo;
    document.getElementById("cus-excluir-cod").textContent = l.codigo;
    document.getElementById("cus-excluir-motivo").value = "";
    document.getElementById("cus-excluir-erro").textContent = "";
    document.getElementById("cus-excluir-ok").disabled = true;
    _abrirModal("modal-cus-excluir");
    setTimeout(() => document.getElementById("cus-excluir-motivo").focus(), 60);
}

// O botão só acende com motivo de verdade (3 letras ou mais), a mesma regra do servidor.
function _cusMotivoExcluir() {
    const motivo = document.getElementById("cus-excluir-motivo").value.trim();
    document.getElementById("cus-excluir-ok").disabled = motivo.length < 3;
    document.getElementById("cus-excluir-erro").textContent = "";
    return motivo;
}

function _cusConfirmarExcluir() {
    if (!_cusExcluindo) return;
    const codigo = _cusExcluindo;
    const motivo = document.getElementById("cus-excluir-motivo").value.trim();
    const erro = document.getElementById("cus-excluir-erro");
    if (motivo.length < 3) { erro.textContent = "Escreva o motivo da exclusão."; return; }
    const botao = document.getElementById("cus-excluir-ok");
    botao.disabled = true;   // clique duplo daria "já foi excluído" no segundo
    fetch(`${API}/custodia/exclusao`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, motivo })
    }).then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok) { botao.disabled = false; erro.textContent = d.error || "Não foi possível excluir."; _cusPedirPoloSe(d); return; }
        _fecharModal("modal-cus-excluir");
        _cusExcluindo = null;
        _cusCarregar(true);
    })
    .catch(() => { botao.disabled = false; erro.textContent = "Erro ao conectar com o servidor."; });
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
        "Movimento":  _cusValor(r, "tipo"),
        "Observação": r.observacao || "",
        "Usuário":    r.usuario_nome || "",
        "Data/Hora":  r.data_hora_brasilia || "",
    }));

    const nome = ["Custodia_Movimentos"];
    if (tipo) nome.push({ entrada: "Entradas", saida: "Saidas", exclusao: "Exclusoes" }[tipo] || tipo);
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

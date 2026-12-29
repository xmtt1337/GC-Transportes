// ───── FILTRO DE COLUNA (estilo planilha) ─────
//
// Popover reaproveitável entre telas: ordenar A→Z/Z→A, buscar e marcar/
// desmarcar valores distintos de uma coluna — igual o filtro de coluna do
// Google Sheets, no visual do sistema. Cada tela chama colfAbrir() a partir
// do botão de funil no cabeçalho; quem decide o que filtrar/ordenar é a
// própria tela (esta função só monta a UI e devolve a escolha).
//
// `selecionados` que chega em `aoAplicar` é `null` quando tudo ficou marcado
// (equivale a "sem filtro"), ou um Set com os valores BRUTOS (não o rótulo)
// que devem continuar visíveis.

let _colfAberto = null; // { anchor, el, onDocClick, onScroll }

function _colfEsc(t) {
    return String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function colfCompara(a, b, dir) {
    const r = String(a || "").localeCompare(String(b || ""), "pt-BR", { sensitivity: "base" });
    return dir === "desc" ? -r : r;
}

/**
 * Onde o popover nasce. Ele é fixo na janela (e fecha quando a página rola), então
 * TEM que caber na tela: abre embaixo do funil se couber; senão em cima; se não couber
 * em nenhum dos dois (tabela no meio de tela baixa), fica do lado com mais espaço e ganha
 * rolagem própria (maxHeight). Antes só limitava o topo e o resto ficava pra fora da tela,
 * sem jeito de alcançar o OK.
 *
 * @param {{top:number, bottom:number, left:number}} r retângulo do funil
 * @param {number} altura altura natural do popover
 * @param {number} largura
 * @param {{w:number, h:number}} janela
 * @return {{top:number, left:number, maxHeight:?number}}
 */
function colfPosicao(r, altura, largura, janela) {
    const MARGEM = 8, VAO = 6;
    const left = Math.max(MARGEM, Math.min(r.left, janela.w - largura - MARGEM));
    const abaixo = janela.h - r.bottom - VAO - MARGEM;
    const acima = r.top - VAO - MARGEM;
    if (altura <= abaixo) return { top: r.bottom + VAO, left, maxHeight: null };
    if (altura <= acima) return { top: r.top - VAO - altura, left, maxHeight: null };
    return abaixo >= acima
        ? { top: r.bottom + VAO, left, maxHeight: Math.max(120, abaixo) }
        : { top: MARGEM, left, maxHeight: Math.max(120, acima) };
}

function _colfFechar() {
    if (!_colfAberto) return;
    _colfAberto.el.remove();
    document.removeEventListener("click", _colfAberto.onDocClick);
    window.removeEventListener("scroll", _colfAberto.onScroll, true);
    _colfAberto = null;
}

/**
 * @param {HTMLElement} anchorEl O botão de funil que abriu o popover.
 * @param {Object} opts
 * @param {Array<string>} opts.valores Valor bruto de CADA linha (com repetição — a
 *   contagem por valor é calculada aqui).
 * @param {Array<{valor: string, qtd: number}>=} opts.contagem Alternativa a `valores`
 *   pra tabela paginada no servidor: a contagem já vem pronta do lote inteiro, e na
 *   ordem certa (número e data pelo valor, não alfabética) — essa ordem é mantida.
 * @param {?Set<string>} opts.selecionados Valores atualmente incluídos, ou null pra "todos".
 * @param {{atual: ?string}=} opts.ordenar Presente pra mostrar os botões de ordenar;
 *   `atual` é "asc"/"desc"/null.
 * @param {Function} opts.aoAplicar (novoSelecionadosOuNull, novaOrdem) => void.
 */
function colfAbrir(anchorEl, opts) {
    // Clicar no mesmo funil que já está aberto só fecha (toggle). O clique que
    // abriu o outro já rodou até aqui antes do listener de "fora" existir (ele
    // só é ligado no próximo tick, mais abaixo), então _colfAberto ainda é o
    // popover anterior nesse instante — dá pra comparar com segurança.
    if (_colfAlternar(anchorEl)) return;

    const contagem = new Map();
    (opts.contagem || []).forEach(({ valor, qtd }) => {
        const chave = String(valor ?? "").trim();
        contagem.set(chave, (contagem.get(chave) || 0) + (qtd || 0));
    });
    (opts.valores || []).forEach(v => {
        const chave = String(v ?? "").trim();
        contagem.set(chave, (contagem.get(chave) || 0) + 1);
    });
    const todasChaves = opts.contagem
        ? [...contagem.keys()]
        : [...contagem.keys()].sort((a, b) => colfCompara(a, b, "asc"));
    const selecionadas = opts.selecionados ? new Set(opts.selecionados) : new Set(todasChaves);
    let ordemEscolhida = opts.ordenar ? opts.ordenar.atual || null : null;

    const el = document.createElement("div");
    el.className = "colf-pop";
    el.innerHTML = `
        ${opts.ordenar ? `
        <div class="colf-ordenar">
            <button type="button" class="colf-ord-btn${ordemEscolhida === "asc" ? " active" : ""}" data-dir="asc">A → Z</button>
            <button type="button" class="colf-ord-btn${ordemEscolhida === "desc" ? " active" : ""}" data-dir="desc">Z → A</button>
        </div>` : ""}
        <div class="colf-busca"><input type="text" placeholder="Buscar valor..." autocomplete="off"></div>
        <div class="colf-acoes">
            <button type="button" class="colf-link" data-acao="tudo">Selecionar tudo</button>
            <button type="button" class="colf-link" data-acao="limpar">Limpar</button>
        </div>
        <div class="colf-lista"></div>
        <div class="colf-rodape">
            <button type="button" class="colf-cancelar">Cancelar</button>
            <button type="button" class="colf-ok">OK</button>
        </div>`;
    document.body.appendChild(el);

    const listaEl = el.querySelector(".colf-lista");
    const buscaEl = el.querySelector(".colf-busca input");

    function pintarLista() {
        const t = buscaEl.value.trim().toLowerCase();
        const chaves = todasChaves.filter(c => !t || (c || "(vazio)").toLowerCase().includes(t));
        listaEl.innerHTML = chaves.length ? chaves.map(c => `
            <label class="colf-item">
                <input type="checkbox" value="${_colfEsc(c)}"${selecionadas.has(c) ? " checked" : ""}>
                <span>${_colfEsc(c) || "(vazio)"}</span>
                <span class="colf-qtd">${contagem.get(c)}</span>
            </label>`).join("") : `<div class="colf-vazio">Nenhum valor encontrado.</div>`;
    }
    pintarLista();

    listaEl.addEventListener("change", e => {
        const cb = e.target.closest("input[type=checkbox]");
        if (!cb) return;
        if (cb.checked) selecionadas.add(cb.value); else selecionadas.delete(cb.value);
    });
    buscaEl.addEventListener("input", pintarLista);

    el.querySelectorAll(".colf-link").forEach(btn => btn.onclick = () => {
        if (btn.dataset.acao === "tudo") todasChaves.forEach(c => selecionadas.add(c));
        else selecionadas.clear();
        pintarLista();
    });

    el.querySelectorAll(".colf-ord-btn").forEach(btn => btn.onclick = () => {
        // Clicar na ordem já ativa desliga (volta a não ordenar por aqui).
        ordemEscolhida = ordemEscolhida === btn.dataset.dir ? null : btn.dataset.dir;
        el.querySelectorAll(".colf-ord-btn").forEach(b => b.classList.toggle("active", b.dataset.dir === ordemEscolhida));
    });

    el.querySelector(".colf-cancelar").onclick = _colfFechar;
    el.querySelector(".colf-ok").onclick = () => {
        const todasMarcadas = selecionadas.size >= todasChaves.length;
        opts.aoAplicar(todasMarcadas ? null : selecionadas, ordemEscolhida);
        _colfFechar();
    };

    _colfPrender(anchorEl, el, 240);
}

/** Fecha o popover aberto. Devolve true quando o clique foi no mesmo funil (só fechar). */
function _colfAlternar(anchorEl) {
    const mesma = _colfAberto && _colfAberto.anchor === anchorEl;
    _colfFechar();
    return !!mesma;
}

/** Põe o popover ao lado do funil e liga o fechar por clique fora e por rolagem. */
function _colfPrender(anchorEl, el, largura) {
    // Fixo (não absoluto) porque o gatilho pode estar em qualquer coluna da
    // tabela — sem isso o popover nasceria sempre colado no canto errado.
    // Posição: ver colfPosicao (nunca nasce cortado fora da tela).
    const r = anchorEl.getBoundingClientRect();
    const pos = colfPosicao(r, el.offsetHeight, largura, { w: window.innerWidth, h: window.innerHeight });
    el.style.top  = pos.top + "px";
    el.style.left = pos.left + "px";
    if (pos.maxHeight) { el.style.maxHeight = pos.maxHeight + "px"; el.style.overflowY = "auto"; }

    const onDocClick = e => {
        const dentro = e.composedPath ? e.composedPath().includes(el) : el.contains(e.target);
        if (!dentro) _colfFechar();
    };
    // window com capture=true pega até o scroll da lista interna (.colf-lista
    // tem overflow-y próprio) — sem o filtro por alvo, rolar os valores fechava
    // o próprio popover no meio do uso.
    const onScroll = e => { if (!el.contains(e.target)) _colfFechar(); };
    // Registrado só no próximo tick: senão o MESMO clique que abriu o popover,
    // ainda borbulhando até o document, já dispararia o fechamento na hora.
    setTimeout(() => {
        document.addEventListener("click", onDocClick);
        window.addEventListener("scroll", onScroll, true);
    }, 0);

    _colfAberto = { anchor: anchorEl, el, onDocClick, onScroll };
}

// ───── FILTRO DE PERÍODO (coluna de data e hora) ─────
//
// O irmão do filtro acima pra coluna de data: em vez da lista de valores, um calendário de
// intervalo e as horas. É um período corrido, igual ao da exportação da Trampay: "das 14:00
// do primeiro dia até as 10:30 do último". Um dia só vale clicando nele uma vez.
//
// O período que chega em `aoAplicar` é { de, ate, horaDe, horaAte } ("AAAA-MM-DD" e "HH:MM")
// ou null (sem filtro). Quem filtra é a tela, com colfPeriodoLimites.

const _COLF_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho",
                     "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function _colfDia(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function _colfDiaBR(chave) {
    const [a, m, d] = String(chave).split("-");
    return `${d}/${m}/${a}`;
}
function _colfHora(v, padrao) {
    return /^\d{2}:\d{2}$/.test(String(v || "")) ? v : padrao;
}

/**
 * Pontas do período pra comparar com "AAAA-MM-DD HH:MM:SS" (texto ordena igual a data).
 * @param {{de: string, ate: string, horaDe: string, horaAte: string}} p
 * @return {{ini: string, fim: string}}
 */
function colfPeriodoLimites(p) {
    return {
        ini: `${p.de} ${_colfHora(p.horaDe, "00:00")}:00`,
        fim: `${p.ate || p.de} ${_colfHora(p.horaAte, "23:59")}:59`,
    };
}

/** "28/12/2026 14:00 – 29/12/2026 10:30"; dia inteiro sai sem hora. */
function colfPeriodoTexto(p) {
    if (!p || !p.de) return "";
    const ate = p.ate || p.de;
    const hDe = _colfHora(p.horaDe, "00:00"), hAte = _colfHora(p.horaAte, "23:59");
    if (hDe === "00:00" && hAte === "23:59") {
        return ate === p.de ? _colfDiaBR(p.de) : `${_colfDiaBR(p.de)} – ${_colfDiaBR(ate)}`;
    }
    return `${_colfDiaBR(p.de)} ${hDe} – ${_colfDiaBR(ate)} ${hAte}`;
}

/**
 * @param {HTMLElement} anchorEl O funil que abriu.
 * @param {Object} opts
 * @param {?Object} opts.periodo O período de agora, ou null.
 * @param {{atual: ?string}=} opts.ordenar Mostra "Mais recentes" (desc) e "Mais antigos" (asc).
 * @param {Function} opts.aoAplicar (periodoOuNull, novaOrdem) => void.
 */
function colfAbrirPeriodo(anchorEl, opts) {
    if (_colfAlternar(anchorEl)) return;

    const atual = opts.periodo || null;
    let ini = atual ? atual.de : null;
    let fim = atual ? (atual.ate || atual.de) : null;
    let ordem = opts.ordenar ? opts.ordenar.atual || null : null;
    const mes = ini ? new Date(Number(ini.slice(0, 4)), Number(ini.slice(5, 7)) - 1, 1) : new Date();
    mes.setDate(1);

    const el = document.createElement("div");
    el.className = "colf-pop colf-periodo";
    el.innerHTML = `
        ${opts.ordenar ? `
        <div class="colf-ordenar">
            <button type="button" class="colf-ord-btn${ordem === "desc" ? " active" : ""}" data-dir="desc">Mais recentes</button>
            <button type="button" class="colf-ord-btn${ordem === "asc" ? " active" : ""}" data-dir="asc">Mais antigos</button>
        </div>` : ""}
        <div class="drp-panel-head">
            <button type="button" class="drp-nav" data-passo="-1" aria-label="Mês anterior">‹</button>
            <span class="colf-mes"></span>
            <button type="button" class="drp-nav" data-passo="1" aria-label="Próximo mês">›</button>
        </div>
        <div class="drp-grid-dow"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div>
        <div class="drp-grid"></div>
        <div class="colf-horas">
            <label>Das <input type="time" class="colf-hora" data-ponta="de" value="${_colfHora(atual && atual.horaDe, "00:00")}"></label>
            <label>Até <input type="time" class="colf-hora" data-ponta="ate" value="${_colfHora(atual && atual.horaAte, "23:59")}"></label>
        </div>
        <div class="colf-periodo-txt"></div>
        <div class="colf-periodo-erro"></div>
        <div class="colf-rodape">
            <button type="button" class="colf-link colf-limpar">Limpar</button>
            <button type="button" class="colf-cancelar">Cancelar</button>
            <button type="button" class="colf-ok">OK</button>
        </div>`;
    document.body.appendChild(el);

    const grade = el.querySelector(".drp-grid");
    const horaDe = el.querySelector('.colf-hora[data-ponta="de"]');
    const horaAte = el.querySelector('.colf-hora[data-ponta="ate"]');
    const txt = el.querySelector(".colf-periodo-txt");
    const erro = el.querySelector(".colf-periodo-erro");

    function periodo() {
        return ini ? { de: ini, ate: fim || ini, horaDe: _colfHora(horaDe.value, "00:00"), horaAte: _colfHora(horaAte.value, "23:59") } : null;
    }

    function pintar() {
        el.querySelector(".colf-mes").textContent = `${_COLF_MESES[mes.getMonth()]} ${mes.getFullYear()}`;
        const hoje = _colfDia(new Date());
        const cursor = new Date(mes.getFullYear(), mes.getMonth(), 1);
        cursor.setDate(1 - cursor.getDay());
        let html = "";
        for (let i = 0; i < 42; i++) {
            const chave = _colfDia(cursor);
            const dow = cursor.getDay();
            const ate = fim || ini;
            const dentro = ini && chave >= ini && chave <= ate;
            let cls = "drp-day";
            if (cursor.getMonth() !== mes.getMonth()) cls += " fora-mes";
            if (chave === hoje) cls += " hoje";
            if (dentro && ini !== ate) {
                cls += " in-range";
                if (dow === 0 || chave === ini) cls += " range-l";
                if (dow === 6 || chave === ate) cls += " range-r";
            }
            if (chave === ini || chave === ate) cls += " selecionado";
            html += `<button type="button" class="${cls}" data-dia="${chave}">${cursor.getDate()}</button>`;
            cursor.setDate(cursor.getDate() + 1);
        }
        grade.innerHTML = html;
        const p = periodo();
        txt.textContent = !p ? "Escolha o primeiro e o último dia" : colfPeriodoTexto(p);
    }
    pintar();

    grade.addEventListener("click", e => {
        const b = e.target.closest("[data-dia]");
        if (!b) return;
        const d = b.dataset.dia;
        // Intervalo fechado começa um novo; clique antes do início inverte as pontas.
        if (!ini || fim) { ini = d; fim = null; }
        else if (d < ini) { fim = ini; ini = d; }
        else { fim = d; }
        erro.textContent = "";
        pintar();
    });
    el.querySelectorAll(".drp-nav").forEach(b => b.onclick = () => {
        mes.setMonth(mes.getMonth() + Number(b.dataset.passo));
        pintar();
    });
    [horaDe, horaAte].forEach(h => h.addEventListener("change", () => { erro.textContent = ""; pintar(); }));
    el.querySelectorAll(".colf-ord-btn").forEach(btn => btn.onclick = () => {
        ordem = ordem === btn.dataset.dir ? null : btn.dataset.dir;
        el.querySelectorAll(".colf-ord-btn").forEach(b => b.classList.toggle("active", b.dataset.dir === ordem));
    });

    el.querySelector(".colf-limpar").onclick = () => {
        ini = null; fim = null;
        horaDe.value = "00:00"; horaAte.value = "23:59";
        erro.textContent = "";
        pintar();
    };
    el.querySelector(".colf-cancelar").onclick = _colfFechar;
    el.querySelector(".colf-ok").onclick = () => {
        const p = periodo();
        if (!p && (horaDe.value !== "00:00" || horaAte.value !== "23:59")) {
            erro.textContent = "Escolha o dia no calendário.";
            return;
        }
        if (p) {
            const lim = colfPeriodoLimites(p);
            if (lim.ini > lim.fim) { erro.textContent = "A hora final é antes da inicial."; return; }
        }
        opts.aoAplicar(p, ordem);
        _colfFechar();
    };

    _colfPrender(anchorEl, el, 272);
}

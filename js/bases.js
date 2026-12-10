// ───── SELETOR DE BASES (barra de cima) ─────
// A base de agora (empresa · cidade) fica no alto da tela. Quem pode trocar vê a setinha e a
// lista: o dev troca entre as cidades da empresa dele; a conta "de todas as bases" troca
// também de empresa. Quem não troca vê só o logo, a empresa e a cidade.
// Quem decide a lista é o servidor (GET /bases); aqui só se desenha e se pede a troca.

let _xmBases = null; // { atual, bases, todas_bases } de GET /bases

// Logo por empresa enquanto a tela Empresas não tem envio de logo: as outras mostram a sigla.
const _XM_BASE_LOGOS = { gc: "img/branca%20completa.png" };
// Com poucas bases a busca só ocupa espaço.
const _XM_BASE_BUSCA_A_PARTIR = 7;

const _XM_BASE_SETA = `<svg class="xm-base-seta" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
const _XM_BASE_OK = `<svg class="xm-base-ok" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

function _xmBaseEsc(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function _xmBaseSemAcento(t) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** "GC Transportes · Caçador", ou só a empresa quando ela não tem cidade. */
function xmBaseRotulo(b) {
    return b.cidade_label ? `${b.nome} · ${b.cidade_label}` : b.nome;
}

/** Busca pela empresa, cidade ou sigla, sem acento e sem maiúscula. */
function xmBaseFiltrar(bases, termo) {
    const t = _xmBaseSemAcento(termo).trim();
    if (!t) return bases;
    return bases.filter(b => _xmBaseSemAcento(`${xmBaseRotulo(b)} ${b.sigla || ""}`).includes(t));
}

function xmBaseEhAtual(b, atual) {
    return !!atual && b.empresa === atual.empresa && (b.cidade || null) === (atual.cidade || null);
}

function xmBaseTroca(dados) {
    return !!dados && Array.isArray(dados.bases) && dados.bases.length > 1;
}

function _xmBaseSelo(b) {
    const logo = _XM_BASE_LOGOS[b.empresa];
    if (logo) return `<span class="xm-base-selo"><img src="${logo}" alt=""></span>`;
    const sigla = String(b.sigla || b.nome || "?").slice(0, 3).toUpperCase();
    return `<span class="xm-base-selo">${_xmBaseEsc(sigla)}</span>`;
}

/** O botão da barra de cima. */
function xmBaseBotaoHtml(dados) {
    const a = dados.atual;
    const troca = xmBaseTroca(dados);
    const cidade = a.cidade_label ? `<span class="xm-base-cidade">${_xmBaseEsc(a.cidade_label)}</span>` : "";
    return `<button type="button" class="xm-base-botao" id="xm-base-botao" title="${_xmBaseEsc(xmBaseRotulo(a))}"
                ${troca ? `onclick="xmBaseAlternar(event)" aria-haspopup="listbox" aria-expanded="false"` : "disabled"}>
            ${_xmBaseSelo(a)}<span class="xm-base-nome">${_xmBaseEsc(a.nome)}</span>${cidade}${troca ? _XM_BASE_SETA : ""}
        </button>`;
}

/** As linhas da lista; o índice é o da lista completa, pra o clique achar a base certa. */
function xmBaseItensHtml(dados, termo) {
    const lista = xmBaseFiltrar(dados.bases, termo);
    if (!lista.length) return `<div class="xm-base-msg">Nenhuma base encontrada.</div>`;
    return lista.map(b => {
        const atual = xmBaseEhAtual(b, dados.atual);
        return `<button type="button" class="xm-base-item${atual ? " atual" : ""}" role="option" aria-selected="${atual}"
                    onclick="xmBaseEscolher(${dados.bases.indexOf(b)})">
                ${_xmBaseSelo(b)}<span class="xm-base-item-nome">${_xmBaseEsc(xmBaseRotulo(b))}</span>${atual ? _XM_BASE_OK : ""}
            </button>`;
    }).join("");
}

function xmBasesCarregar() {
    const tok = localStorage.getItem("token");
    if (!tok) return Promise.resolve();
    return fetch(API + "/bases", { headers: { "Authorization": "Bearer " + tok } })
        .then(r => (r.ok ? r.json() : null))
        .then(dados => {
            if (!dados || !dados.atual) return;
            _xmBases = dados;
            const el = document.getElementById("xm-base");
            if (!el) return;
            el.innerHTML = xmBaseBotaoHtml(dados);
            el.hidden = false;
        })
        .catch(() => { /* sem o seletor a tela segue igual */ });
}

// A lista vai pro <body>, como o card do perfil: dentro da barra de cima ela ficaria presa
// atrás do conteúdo da tela.
function _xmBaseLista() {
    let lista = document.getElementById("xm-base-lista");
    if (!lista) {
        lista = document.createElement("div");
        lista.id = "xm-base-lista";
        lista.className = "xm-base-lista";
        lista.hidden = true;
        lista.onclick = ev => ev.stopPropagation();
        document.body.appendChild(lista);
    }
    return lista;
}

function xmBaseAlternar(ev) {
    if (ev) ev.stopPropagation();
    const lista = _xmBaseLista();
    if (lista.hidden) _xmBaseAbrir(); else xmBaseFechar();
}

function _xmBaseAbrir() {
    if (!xmBaseTroca(_xmBases)) return;
    const lista = _xmBaseLista();
    const botao = document.getElementById("xm-base-botao");
    const comBusca = _xmBases.bases.length >= _XM_BASE_BUSCA_A_PARTIR;
    lista.innerHTML = `
        ${comBusca ? `<input type="text" class="xm-base-busca" id="xm-base-busca" placeholder="Buscar base…" autocomplete="off" oninput="_xmBaseListar(this.value)">` : ""}
        <div class="xm-base-itens" id="xm-base-itens" role="listbox">${xmBaseItensHtml(_xmBases, "")}</div>`;
    if (botao) {
        const r = botao.getBoundingClientRect();
        lista.style.top = (r.bottom + 8) + "px";
        lista.style.left = Math.max(8, r.left) + "px";
        botao.setAttribute("aria-expanded", "true");
    }
    lista.hidden = false;
    document.getElementById("xm-base")?.classList.add("aberta");
    document.addEventListener("click", xmBaseFechar);
    document.addEventListener("keydown", _xmBaseTecla);
    if (comBusca) document.getElementById("xm-base-busca")?.focus();
}

function xmBaseFechar() {
    const lista = document.getElementById("xm-base-lista");
    if (lista) lista.hidden = true;
    document.getElementById("xm-base")?.classList.remove("aberta");
    document.getElementById("xm-base-botao")?.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", xmBaseFechar);
    document.removeEventListener("keydown", _xmBaseTecla);
}

function _xmBaseTecla(ev) {
    if (ev.key === "Escape") xmBaseFechar();
}

function _xmBaseListar(termo) {
    const itens = document.getElementById("xm-base-itens");
    if (itens && _xmBases) itens.innerHTML = xmBaseItensHtml(_xmBases, termo);
}

// Troca de base: mesma empresa grava a cidade e recarrega; outra empresa devolve um token
// novo, que fica no lugar do de agora antes de recarregar.
function xmBaseEscolher(indice) {
    const b = _xmBases && _xmBases.bases[indice];
    if (!b) return;
    if (xmBaseEhAtual(b, _xmBases.atual)) { xmBaseFechar(); return; }
    const itens = document.getElementById("xm-base-itens");
    if (itens) itens.innerHTML = `<div class="xm-base-msg">Abrindo ${_xmBaseEsc(xmBaseRotulo(b))}…</div>`;
    fetch(API + "/bases/entrar", {
        method: "POST",
        headers: { "Authorization": "Bearer " + localStorage.getItem("token"), "Content-Type": "application/json" },
        body: JSON.stringify({ empresa: b.empresa, cidade: b.cidade }),
    })
    .then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok || !d.success) throw new Error(d.error || "Não consegui trocar de base.");
        if (d.token) localStorage.setItem("token", d.token);
        location.reload();
    })
    .catch(err => {
        if (itens) itens.innerHTML = `<div class="xm-base-msg erro">${_xmBaseEsc(err.message || "Não consegui trocar de base.")}</div>`;
    });
}

if (typeof document !== "undefined" && document.getElementById && document.getElementById("xm-base")) xmBasesCarregar();

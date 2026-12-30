// ───── SELETOR DE BASES (alto da barra lateral) ─────
// A base de agora (logo da empresa, empresa e cidade) fica no lugar do logo, no alto da barra
// lateral. O logo segue levando pro Início, como o logo fixo fazia. Quem pode trocar clica no
// nome (com a setinha) e abre a lista: o diretor troca entre as cidades da empresa dele; o dev
// troca também de empresa. Com a barra recolhida, só o logo. Até o GET /bases responder (ou
// se ele falhar) fica o selo da XMTT do index.html, que também leva pro Início.
// Quem decide a lista é o servidor (GET /bases); aqui só se desenha e se pede a troca.

let _xmBases = null; // { atual, bases, todas_bases } de GET /bases

// Logo de cada empresa: a enviada pela tela Sistema › Empresas (logo_em diz quando mudou) ou,
// sem ela, a fixa daqui; sem nenhuma, a sigla.
const _XM_BASE_LOGOS = { gc: "img/branca%20completa.png" };
// "empresa|logo_em" -> endereço da imagem baixada (string), a promessa da descida, ou false (falhou).
const _xmLogoCache = {};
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

function _xmLogoChave(empresa, logoEm) {
    return logoEm ? `${empresa}|${logoEm}` : null;
}

/**
 * O selo da empresa (logo ou sigla) com a classe pedida. A logo enviada só sai com login
 * (GET /empresas/:slug/logo), então é baixada à parte: enquanto chega, fica a fixa ou a sigla,
 * e a imagem entra no lugar quando terminar (_xmLogoBaixar).
 */
function xmLogoSeloHtml(classe, empresa, logoEm, sigla) {
    const chave = _xmLogoChave(empresa, logoEm);
    const pronta = chave ? _xmLogoCache[chave] : null;
    if (typeof pronta === "string") return `<span class="${classe}"><img src="${pronta}" alt=""></span>`;
    if (chave && pronta !== false) _xmLogoBaixar(empresa, logoEm);
    const espera = chave && pronta !== false ? ` data-xm-logo="${_xmBaseEsc(chave)}"` : "";
    const fixa = _XM_BASE_LOGOS[empresa];
    if (fixa) return `<span class="${classe}"${espera}><img src="${fixa}" alt=""></span>`;
    const texto = String(sigla || "?").slice(0, 3).toUpperCase();
    return `<span class="${classe}"${espera}>${_xmBaseEsc(texto)}</span>`;
}

function _xmLogoBaixar(empresa, logoEm) {
    const chave = _xmLogoChave(empresa, logoEm);
    if (!chave || chave in _xmLogoCache) return;
    const tok = localStorage.getItem("token");
    _xmLogoCache[chave] = fetch(`${API}/empresas/${encodeURIComponent(empresa)}/logo?v=${encodeURIComponent(logoEm)}`,
        { headers: { "Authorization": "Bearer " + tok } })
        .then(r => (r.ok ? r.blob() : null))
        .then(blob => {
            if (!blob) { _xmLogoCache[chave] = false; return; }
            const url = URL.createObjectURL(blob);
            _xmLogoCache[chave] = url;
            document.querySelectorAll("[data-xm-logo]").forEach(el => {
                if (el.getAttribute("data-xm-logo") !== chave) return;
                el.innerHTML = `<img src="${url}" alt="">`;
                el.removeAttribute("data-xm-logo");
            });
        })
        .catch(() => { _xmLogoCache[chave] = false; });
}

function _xmBaseSelo(b) {
    return xmLogoSeloHtml("xm-base-selo", b.empresa, b.logo_em, b.sigla || b.nome);
}

/**
 * O alto da barra lateral: o logo, a empresa em cima e a cidade embaixo. Quem não troca tem
 * um botão só, que volta pro Início. Quem troca tem dois: o logo (Início) e o nome com a
 * setinha (abre a lista).
 */
function xmBaseBotaoHtml(dados) {
    const a = dados.atual;
    const rotulo = _xmBaseEsc(xmBaseRotulo(a));
    const cidade = a.cidade_label ? `<span class="xm-base-cidade">${_xmBaseEsc(a.cidade_label)}</span>` : "";
    const texto = `<span class="xm-base-texto"><span class="xm-base-nome">${_xmBaseEsc(a.nome)}</span>${cidade}</span>`;
    if (!xmBaseTroca(dados)) {
        return `<button type="button" class="xm-base-botao" onclick="irParaHome()" title="${rotulo} · Início">${_xmBaseSelo(a)}${texto}</button>`;
    }
    return `<button type="button" class="xm-base-logo" onclick="irParaHome()" title="Início" aria-label="Início">${_xmBaseSelo(a)}</button>`
        + `<button type="button" class="xm-base-botao xm-base-trocar" id="xm-base-botao" onclick="xmBaseAlternar(event)"
                title="Trocar de base (agora: ${rotulo})" aria-haspopup="listbox" aria-expanded="false">${texto}${_XM_BASE_SETA}</button>`;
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
            // Sistema › Empresas: só o dono do sistema (quem o servidor diz). Dev já vê o Sistema.
            if (dados.pode_administrar) {
                ["menu-sistema", "submenu-sistema", "menu-item-empresas"].forEach(id => {
                    const item = document.getElementById(id);
                    if (item) item.style.display = "";
                });
            }
            const el = document.getElementById("xm-base");
            if (!el) return;
            xmBaseFechar(); // a lista mora dentro do #xm-base: redesenhar sem fechar deixaria os ouvintes
            el.innerHTML = xmBaseBotaoHtml(dados);
            el.hidden = false;
        })
        .catch(() => { /* sem o seletor a tela segue igual */ });
}

// A lista fica dentro da barra lateral, logo abaixo do botão (style.css a põe por cima do
// menu). Fora dela, o mouse indo pra lista contaria como sair da barra, e a barra aberta só
// pelo clique se fecharia no meio da escolha.
function _xmBaseLista() {
    let lista = document.getElementById("xm-base-lista");
    if (!lista) {
        lista = document.createElement("div");
        lista.id = "xm-base-lista";
        lista.className = "xm-base-lista";
        lista.hidden = true;
        lista.onclick = ev => ev.stopPropagation();
        (document.getElementById("xm-base") || document.body).appendChild(lista);
    }
    return lista;
}

function xmBaseAlternar(ev) {
    if (ev) ev.stopPropagation();
    const lista = _xmBaseLista();
    if (lista.hidden) _xmBaseAbrir(); else xmBaseFechar();
}

// A barra se fechou com a lista aberta (o mouse saiu da barra aberta só pelo clique, a gaveta
// do celular fechou): a lista fecha junto. Sem isso ela ficava "aberta" escondida, com a
// setinha virada e os ouvintes ligados, e reaparecia sozinha na próxima vez que a barra abrisse.
function _xmBaseVigiarBarra() {
    const barra = document.getElementById("sidebar");
    if (!barra || typeof MutationObserver !== "function") return;
    new MutationObserver(() => {
        if (!barra.classList.contains("expanded")) xmBaseFechar();
    }).observe(barra, { attributes: true, attributeFilter: ["class"] });
}

function _xmBaseAbrir() {
    if (!xmBaseTroca(_xmBases)) return;
    const lista = _xmBaseLista();
    const botao = document.getElementById("xm-base-botao");
    const comBusca = _xmBases.bases.length >= _XM_BASE_BUSCA_A_PARTIR;
    lista.innerHTML = `
        ${comBusca ? `<input type="text" class="xm-base-busca" id="xm-base-busca" placeholder="Buscar base…" autocomplete="off" oninput="_xmBaseListar(this.value)">` : ""}
        <div class="xm-base-itens" id="xm-base-itens" role="listbox">${xmBaseItensHtml(_xmBases, "")}</div>`;
    if (botao) botao.setAttribute("aria-expanded", "true");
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

function _xmBaseToken() {
    const como = typeof gcTokenComo === "function" ? gcTokenComo() : null;
    return como || localStorage.getItem("token");
}

function _xmBaseListar(termo) {
    const itens = document.getElementById("xm-base-itens");
    if (itens && _xmBases) itens.innerHTML = xmBaseItensHtml(_xmBases, termo);
}

// Troca de cidade na mesma empresa: o polo fica no cadastro e vale na hora pra conta inteira, mas
// as OUTRAS abas abertas seguiriam mostrando o polo antigo e gravando no novo (a Custódia, a
// Shopee). O aviso no localStorage faz cada uma recarregar. Na conta de outra pessoa (entrar
// como, js/entrar-como.js) não avisa nem escuta: o polo daquela aba é o da pessoa, não o do dev.
const XM_BASE_AVISO = "xm_base_trocada";
const _xmBaseNaContaDeOutro = () => typeof gcEstaComo === "function" && gcEstaComo();

function xmBaseAvisarTroca() {
    if (_xmBaseNaContaDeOutro()) return;
    try { localStorage.setItem(XM_BASE_AVISO, String(Date.now())); } catch {}
}

function _xmBaseOutraAbaTrocou(e) {
    if (!e || e.key !== XM_BASE_AVISO || !e.newValue || _xmBaseNaContaDeOutro()) return;
    location.reload();
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("storage", _xmBaseOutraAbaTrocou);
}

// Troca de base: mesma empresa grava a cidade, avisa as outras abas e recarrega; outra empresa
// devolve um token novo, que fica no lugar do de agora antes de recarregar (as outras abas
// percebem o token novo sozinhas, js/core.js). Na conta de outra pessoa o pedido vai com o token
// dela: quem troca de cidade é ela.
function xmBaseEscolher(indice) {
    const b = _xmBases && _xmBases.bases[indice];
    if (!b) return;
    if (xmBaseEhAtual(b, _xmBases.atual)) { xmBaseFechar(); return; }
    const itens = document.getElementById("xm-base-itens");
    if (itens) itens.innerHTML = `<div class="xm-base-msg">Abrindo ${_xmBaseEsc(xmBaseRotulo(b))}…</div>`;
    fetch(API + "/bases/entrar", {
        method: "POST",
        headers: { "Authorization": "Bearer " + _xmBaseToken(), "Content-Type": "application/json" },
        body: JSON.stringify({ empresa: b.empresa, cidade: b.cidade }),
    })
    .then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
        if (!ok || !d.success) throw new Error(d.error || "Não consegui trocar de base.");
        if (d.token) {
            if (!_xmBaseNaContaDeOutro()) localStorage.setItem("token", d.token);
        } else {
            xmBaseAvisarTroca();
        }
        location.reload();
    })
    .catch(err => {
        if (itens) itens.innerHTML = `<div class="xm-base-msg erro">${_xmBaseEsc(err.message || "Não consegui trocar de base.")}</div>`;
    });
}

if (typeof document !== "undefined" && document.getElementById && document.getElementById("xm-base")) {
    _xmBaseVigiarBarra();
    xmBasesCarregar();
}

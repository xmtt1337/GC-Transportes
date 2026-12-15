// Entregas de cestas — a tela (cestas.html). Sem login: o código do link (?l=) é a chave, e o
// servidor diz se é o link do motorista ou o da gestão. Regras sem DOM em js/cestas-regras.js.
//
// Tempo real: a cada 3 s a página pergunta só a versão da lista (o servidor responde da
// memória, sem ir ao banco) e só baixa a lista de novo quando ela mudou.
//
// Sem internet: a última lista fica salva no aparelho (abre sem sinal; a página em si vem do
// cestas-sw.js) e a baixa confirmada sem sinal entra numa fila no aparelho, que vai sozinha
// quando a internet voltar — com a hora em que foi feita e um id que não deixa gravar duas vezes.

const CST_API = "https://sistema-backend-i4uh.onrender.com";
const CST_EMPRESA = "gc";
const CST_PULSO_MS = 3000;
const CST_PULSO_OCULTA_MS = 20000;
const CST_MAX_LINHAS = 1500;
const CST_LEAFLET = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";
const CST_XLSX = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
const CST_JSPDF = "https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js";
const CST_AUTOTABLE = "https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js";
const CST_CENTRO = [-26.775, -51.015]; // sem nenhum ponto ainda: Caçador
const CST_PRAZO_BAIXA_MS = 15000; // sinal fraco: depois disso a baixa vai pra fila do aparelho
const CST_RETRATO_MAX = 1500000;  // caracteres da lista salva no aparelho

const _cstCodigo = new URLSearchParams(location.search).get("l") || "";
let _cstCru = null;       // a lista como veio do servidor; _cst = ela + as baixas guardadas no aparelho
let _cstDoSalvo = false;  // aberta da lista salva no aparelho (sem internet na hora de abrir)
let _cstSalvoEm = 0;
let _cstEnviando = false;
let _cst = null;
let _cstPorId = {};
let _cstBaixaPorId = {};
let _cstEntregasDaBaixa = {};
let _cstGrupos = {};
let _cstSel = new Set();
let _cstFiltro = { busca: "", situacao: "pendentes", motorista: "", cidade: "" };
let _cstAba = "entregas";
let _cstPulsoTimer = null;
let _cstPulsando = false;
let _cstParado = false;
let _cstUltimaOk = null;
let _cstPainelFechar = null;
let _cstBaixaAberta = null; // ids da baixa em andamento no painel
let _cstMapaG = null, _cstCamadaG = null, _cstMapaGAjustado = false;
let _cstAvisoTimer = null;

const _cstEl = (id) => document.getElementById(id);

function _cstEsc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function _cstPlural(n, um, varios) {
    return `${n} ${n === 1 ? um : varios}`;
}

// ───── Servidor ─────

function _cstUrl(caminho) {
    return CST_API + caminho + (caminho.includes("?") ? "&" : "?") + "empresa=" + CST_EMPRESA;
}

// prazoMs: sinal fraco segura o pedido pendurado; passado o prazo conta como sem conexão.
async function _cstPedir(metodo, caminho, corpo, token, prazoMs) {
    const headers = {};
    if (corpo) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const ctrl = prazoMs && typeof AbortController !== "undefined" ? new AbortController() : null;
    const relogio = ctrl ? setTimeout(() => ctrl.abort(), prazoMs) : null;
    let r;
    let dados = null;
    try {
        try {
            r = await fetch(_cstUrl(caminho), { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined, cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        } catch {
            const e = new Error("Sem conexão. Confira a internet e tente de novo.");
            e.rede = true;
            throw e;
        }
        try { dados = await r.json(); } catch {}
    } finally {
        clearTimeout(relogio);
    }
    if (!r.ok) {
        const e = new Error((dados && dados.error) || `Erro ${r.status}. Tente de novo.`);
        e.status = r.status;
        e.dados = dados;
        throw e;
    }
    return dados;
}

const _cstLinkLista = (sufixo) => `/cestas/l/${encodeURIComponent(_cstCodigo)}${sufixo || ""}`;

// ───── Aparelho e baixas deste aparelho ─────

function _cstNovoId() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));
}

function _cstDispositivo() {
    let d = localStorage.getItem("cestas_dispositivo");
    if (!d) {
        d = _cstNovoId();
        localStorage.setItem("cestas_dispositivo", d);
    }
    return d;
}

function _cstMinhas() {
    try { return JSON.parse(localStorage.getItem("cestas_minhas") || "[]"); } catch { return []; }
}

function _cstGuardarMinha(id) {
    const lista = _cstMinhas().filter((x) => Date.now() - x.em < 24 * 3600 * 1000);
    lista.push({ id, em: Date.now() });
    localStorage.setItem("cestas_minhas", JSON.stringify(lista.slice(-300)));
}

// Só pra mostrar o "Desfazer": quem decide é o servidor (aparelho + janela). A feita sem
// internet conta a janela de quando chegou ao sistema.
function _cstPodeDesfazer(b) {
    if (!_cst || !b || b.guardada) return false;
    if (_cst.papel === "gestao") return true;
    if (!_cstMinhas().some((x) => x.id === b.id)) return false;
    return Date.now() - new Date(b.enviada_em || b.baixada_em).getTime() <= (_cst.janela_desfazer_min || 30) * 60000;
}

// ───── Sem internet: lista salva e baixas guardadas no aparelho ─────

const _cstChaveFila = () => "cestas_fila_" + _cstCodigo;
const _cstChaveRecusadas = () => "cestas_recusadas_" + _cstCodigo;
const _cstChaveRetrato = () => "cestas_retrato_" + _cstCodigo;

function _cstLer(chave, padrao) {
    try {
        const v = JSON.parse(localStorage.getItem(chave) || "null");
        return v === null ? padrao : v;
    } catch { return padrao; }
}

function _cstGravarLista(chave, lista) {
    try {
        if (lista.length) localStorage.setItem(chave, JSON.stringify(lista));
        else localStorage.removeItem(chave);
        return true;
    } catch { return false; }
}

function _cstFila() {
    const f = _cstCodigo ? _cstLer(_cstChaveFila(), []) : [];
    return Array.isArray(f) ? f : [];
}

function _cstRecusadas() {
    const f = _cstCodigo ? _cstLer(_cstChaveRecusadas(), []) : [];
    return Array.isArray(f) ? f : [];
}

// Aparelho sem espaço: a lista salva sai antes, a baixa guardada vale mais.
function _cstPorNaFila(item) {
    const nova = _cstFila().concat([item]);
    if (_cstGravarLista(_cstChaveFila(), nova)) return true;
    try { localStorage.removeItem(_cstChaveRetrato()); } catch {}
    return _cstGravarLista(_cstChaveFila(), nova);
}

function _cstTirarDaFila(clienteId) {
    _cstGravarLista(_cstChaveFila(), _cstFila().filter((i) => i.cliente_id !== clienteId));
}

// O sistema recusou (400): sai da fila e fica guardada pra mostrar em "Ver", pra ninguém
// perder o que o motorista anotou.
function _cstRecusar(item, erro) {
    _cstGravarLista(_cstChaveRecusadas(), _cstRecusadas().concat([{ item, erro, em: Date.now() }]).slice(-50));
    _cstTirarDaFila(item.cliente_id);
}

// A lista do último carregamento, pra abrir sem internet. Com limite: o espaço do aparelho é
// dividido com o sistema (o login fica lá também).
function _cstGuardarRetrato(d) {
    try {
        const s = JSON.stringify({ em: Date.now(), d });
        if (s.length < CST_RETRATO_MAX) localStorage.setItem(_cstChaveRetrato(), s);
        else localStorage.removeItem(_cstChaveRetrato());
    } catch {}
}

function _cstRetratoSalvo() {
    const r = _cstLer(_cstChaveRetrato(), null);
    return r && r.d && Array.isArray(r.d.entregas) && Array.isArray(r.d.baixas) ? r : null;
}

// A lista do servidor + as baixas guardadas no aparelho, na tela.
function _cstReaplicar() {
    if (_cstCru) _cstAplicar(cstComFila(_cstCru, _cstFila()));
}

// Manda as baixas guardadas, da mais velha pra mais nova. Só roda quando o servidor respondeu
// (pulso ou carregamento), então sem internet não fica tentando à toa.
async function _cstEnviarFila(manual = false) {
    if (_cstEnviando || _cstParado || !_cstCodigo || !_cstFila().length) return;
    _cstEnviando = true;
    _cstFaixaFila();
    const t = { enviadas: 0, entregas: 0, jaTinham: 0, recusadas: 0, parou: false };
    try {
        for (const item of _cstFila()) {
            let r;
            try {
                const corpo = Object.assign({}, item.corpo, { cliente_id: item.cliente_id, feita_em: item.feita_em, da_fila: true });
                r = await _cstPedir("POST", _cstLinkLista("/baixar"), corpo, null, CST_PRAZO_BAIXA_MS);
            } catch (e) {
                if (e.status === 400) { _cstRecusar(item, e.message); t.recusadas++; continue; }
                t.parou = true; // sem rede, servidor acordando ou fora: tenta de novo no próximo pulso
                break;
            }
            _cstTirarDaFila(item.cliente_id);
            if (r.baixa_id) _cstGuardarMinha(r.baixa_id);
            t.enviadas++;
            t.entregas += r.baixadas || 0;
            t.jaTinham += (r.ja_baixadas || []).length + (r.fora_da_lista || []).length;
        }
    } finally {
        _cstEnviando = false;
    }
    if (t.enviadas || t.recusadas) {
        let txt = t.enviadas ? `${_cstPlural(t.enviadas, "baixa guardada foi enviada", "baixas guardadas foram enviadas")} (${_cstPlural(t.entregas, "entrega", "entregas")}).` : "";
        if (t.jaTinham) txt += ` ${_cstPlural(t.jaTinham, "entrega já tinha sido baixada", "entregas já tinham sido baixadas")} por outra pessoa ou saiu da lista.`;
        if (t.recusadas) txt += ` ${_cstPlural(t.recusadas, "baixa não foi aceita", "baixas não foram aceitas")} pelo sistema: toque em Ver, no topo.`;
        _cstAviso(txt.trim(), { erro: t.recusadas > 0, ms: 12000 });
        await _cstCarregar();
    } else if (manual && t.parou) {
        _cstAviso("Ainda sem internet. As baixas continuam guardadas neste aparelho.", { erro: true });
    }
    _cstFaixaFila();
}

// Faixa no topo da lista: quantas baixas estão guardadas e as que o sistema recusou.
function _cstFaixaFila() {
    const el = _cstEl("cst-fila");
    if (!el || !_cstCodigo) return;
    const fila = _cstFila();
    const recusadas = _cstRecusadas();
    if (!fila.length && !recusadas.length) { el.hidden = true; el.innerHTML = ""; return; }
    let txt = "";
    if (fila.length) {
        const n = fila.reduce((s, i) => s + (((i.corpo || {}).ids) || []).length, 0);
        txt += `<b>${_cstPlural(fila.length, "baixa guardada", "baixas guardadas")} neste aparelho</b> (${_cstPlural(n, "entrega", "entregas")}). ` +
            (_cstEnviando ? "Enviando…" : "Vão para o sistema sozinhas quando a internet voltar, com esta página aberta.");
    }
    if (recusadas.length) {
        txt += `${fila.length ? " " : ""}<b>${_cstPlural(recusadas.length, "baixa guardada não foi aceita", "baixas guardadas não foram aceitas")} pelo sistema.</b>`;
    }
    el.className = "cst-fila" + (recusadas.length ? " erro" : "");
    el.innerHTML = `<span>${txt}</span><span class="cst-fila-acoes">` +
        (fila.length && !_cstEnviando ? '<button type="button" class="cst-link" data-fila="enviar">Enviar agora</button>' : "") +
        '<button type="button" class="cst-link" data-fila="ver">Ver</button></span>';
    el.hidden = false;
}

function _cstNomesDasEntregas(ids) {
    return (ids || []).map((id) => {
        const e = _cstPorId[id] || ((_cstCru && _cstCru.entregas) || []).find((x) => x.id === id);
        return e ? cstTexto((e.campos || {}).nome) || `Nº ${e.ordem}` : `entrega ${id}`;
    });
}

function _cstAbrirFila() {
    const fila = _cstFila();
    const recusadas = _cstRecusadas();
    const bloco = (item, extra) => {
        const c = item.corpo || {};
        const dh = cstDataHora(item.feita_em);
        const par = c.parentesco === "Outro" && c.parentesco_outro ? `Outro: ${c.parentesco_outro}` : c.parentesco;
        return `<div><b>${_cstNomesDasEntregas(c.ids).map(_cstEsc).join(", ")}</b>` +
            `<div class="cst-mut">Recebeu: ${_cstEsc(c.recebedor_nome)} (${_cstEsc(par)}) · doc. ${_cstEsc(c.recebedor_documento)}</div>` +
            `<div class="cst-mut">Feita em ${_cstEsc(dh.data)} às ${_cstEsc(dh.hora)} · ${c.lat != null ? "com localização" : "sem localização"}</div>${extra}</div>`;
    };
    _cstPainel({
        titulo: "Baixas guardadas neste aparelho",
        corpo: (fila.length
            ? `<div class="cst-secao">Esperando internet</div><p class="cst-texto">Vão para o sistema sozinhas quando a internet voltar, com esta página aberta. Não limpe os dados do navegador antes disso.</p><div class="cst-itens">${fila.map((i) => bloco(i, "")).join("")}</div>`
            : "") +
            (recusadas.length
                ? `<div class="cst-secao">Não aceitas pelo sistema</div><p class="cst-texto">Confira e dê baixa de novo nessas entregas.</p><div class="cst-itens">${recusadas.map((r, i) =>
                    bloco(r.item || {}, `<div class="cst-erro">${_cstEsc(r.erro)}</div><button type="button" class="cst-link" data-descartar="${i}">Descartar</button>`)).join("")}</div>`
                : "") ||
            '<p class="cst-texto">Nenhuma baixa guardada.</p>',
        pe: fila.length ? '<button type="button" class="cst-btn" id="cst-fl-enviar">Enviar agora</button>' : "",
    });
    const btn = _cstEl("cst-fl-enviar");
    if (btn) btn.onclick = async () => { _cstFecharPainel(); await _cstEnviarFila(true); };
    _cstEl("cst-painel-corpo").onclick = (ev) => {
        const b = ev.target.closest("button[data-descartar]");
        if (!b || !confirm("Descartar esta baixa? Ela não vai para o sistema.")) return;
        const lista = _cstRecusadas();
        lista.splice(Number(b.dataset.descartar), 1);
        _cstGravarLista(_cstChaveRecusadas(), lista);
        _cstFaixaFila();
        _cstAbrirFila();
    };
}

// Página sem internet: o cestas-sw.js guarda a página e o que ela usa (o mapa também, que é
// usado na baixa). Escopo /cestas: o resto do site não passa pelo service worker.
function _cstOffline() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register("cestas-sw.js", { scope: "./cestas" }).catch(() => {});
    navigator.serviceWorker.ready.then((reg) => {
        if (!reg.active) return;
        const usados = [...document.querySelectorAll('link[rel="stylesheet"][href], link[rel="icon"][href], script[src]')].map((el) => el.href || el.src);
        reg.active.postMessage({ tipo: "guardar", urls: [location.pathname].concat(usados, [CST_LEAFLET + "leaflet.css", CST_LEAFLET + "leaflet.js"]) });
    }).catch(() => {});
}

// ───── Bibliotecas sob demanda ─────

let _cstLeafletPromessa = null;
function _cstLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!_cstLeafletPromessa) {
        _cstLeafletPromessa = new Promise((ok, falha) => {
            const css = document.createElement("link");
            css.rel = "stylesheet";
            css.href = CST_LEAFLET + "leaflet.css";
            document.head.insertBefore(css, document.head.querySelector('link[href^="cestas.css"]'));
            const s = document.createElement("script");
            s.src = CST_LEAFLET + "leaflet.js";
            s.onload = () => ok(window.L);
            s.onerror = () => { _cstLeafletPromessa = null; falha(new Error("O mapa não carregou.")); };
            document.head.appendChild(s);
        });
    }
    return _cstLeafletPromessa;
}

let _cstXlsxPromessa = null;
function _cstXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!_cstXlsxPromessa) {
        _cstXlsxPromessa = new Promise((ok, falha) => {
            const s = document.createElement("script");
            s.src = CST_XLSX;
            s.onload = () => ok(window.XLSX);
            s.onerror = () => { _cstXlsxPromessa = null; falha(new Error("Não deu pra carregar o leitor de planilhas. Tente de novo.")); };
            document.head.appendChild(s);
        });
    }
    return _cstXlsxPromessa;
}

function _cstMapaBase(L, div, centro, zoom) {
    const mapa = L.map(div, { zoomControl: true, attributionControl: true }).setView(centro, zoom);
    mapa.attributionControl.setPrefix(false);
    // O OpenStreetMap recusa mapa pedido sem Referer ("Access blocked"), e a página inteira vai
    // com no-referrer (o código do link não pode sair daqui). Nos quadrinhos do mapa vai só a
    // origem (https://xmtt.com.br/), sem o ?l=.
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        referrerPolicy: "strict-origin",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(mapa);
    return mapa;
}

function _cstPonto(L, latlng) {
    return L.circleMarker(latlng, { radius: 7, color: "#ffffff", weight: 2, fillColor: "#15803d", fillOpacity: 1 });
}

// ───── Aviso de rodapé ─────

function _cstAviso(texto, { erro = false, acao = null, fn = null, ms = 6000 } = {}) {
    const el = _cstEl("cst-aviso");
    clearTimeout(_cstAvisoTimer);
    el.className = "cst-aviso" + (erro ? " erro" : "");
    el.innerHTML = `<span>${_cstEsc(texto)}</span>` + (acao ? `<button type="button" class="cst-link" id="cst-aviso-acao">${_cstEsc(acao)}</button>` : "");
    el.hidden = false;
    if (acao && fn) _cstEl("cst-aviso-acao").onclick = () => { el.hidden = true; fn(); };
    _cstAvisoTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// ───── Painel lateral ─────

function _cstPainel({ titulo, corpo, pe, largo = false, aoFechar = null }) {
    _cstFecharPainel();
    _cstEl("cst-painel-titulo").textContent = titulo;
    _cstEl("cst-painel-corpo").innerHTML = corpo;
    _cstEl("cst-painel-corpo").onclick = null; // o de um painel não vale no próximo
    _cstEl("cst-painel-pe").innerHTML = pe || "";
    _cstEl("cst-painel-pe").hidden = !pe;
    _cstEl("cst-painel").classList.toggle("largo", largo);
    _cstEl("cst-painel").hidden = false;
    _cstEl("cst-veu").hidden = false;
    _cstEl("cst-painel-corpo").scrollTop = 0;
    _cstPainelFechar = aoFechar;
}

function _cstFecharPainel() {
    const f = _cstPainelFechar;
    _cstPainelFechar = null;
    if (f) { try { f(); } catch {} }
    _cstBaixaAberta = null;
    _cstEl("cst-painel").hidden = true;
    _cstEl("cst-veu").hidden = true;
}

// ───── Tempo real ─────

function _cstVivo(ok) {
    const el = _cstEl("cst-vivo");
    if (ok) {
        _cstUltimaOk = new Date();
        el.className = "cst-vivo ok";
        // No celular sem os segundos: o topo é estreito.
        const estreito = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
        el.textContent = "Ao vivo · " + _cstUltimaOk.toLocaleTimeString("pt-BR", estreito ? { hour: "2-digit", minute: "2-digit" } : {});
    } else {
        el.className = "cst-vivo erro";
        el.textContent = _cstDoSalvo && _cstSalvoEm
            ? "Sem internet · lista de " + new Date(_cstSalvoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
            : "Sem internet · tentando de novo";
    }
    _cstFaixaFila();
}

function _cstAgendar() {
    clearTimeout(_cstPulsoTimer);
    if (_cstParado) return;
    _cstPulsoTimer = setTimeout(_cstPulso, document.hidden ? CST_PULSO_OCULTA_MS : CST_PULSO_MS);
}

function _cstLinkMorto(msg) {
    _cstParado = true;
    clearTimeout(_cstPulsoTimer);
    _cstEl("cst-lista").hidden = true;
    _cstEl("cst-carregando").hidden = true;
    _cstEl("cst-selbar").hidden = true;
    const el = _cstEl("cst-erro-geral");
    el.textContent = msg;
    el.hidden = false;
    _cstEl("cst-vivo").textContent = "";
}

async function _cstCarregar() {
    try {
        const d = await _cstPedir("GET", _cstLinkLista(), null, null, 30000);
        _cstCru = d;
        _cstDoSalvo = false;
        _cstGuardarRetrato(d);
        _cstReaplicar();
        _cstVivo(true);
        _cstEnviarFila();
    } catch (e) {
        if (e.status === 404) return _cstLinkMorto(e.message);
        if (!_cst) {
            // Sem internet ao abrir: a lista salva da última vez, com as baixas guardadas.
            const salvo = _cstRetratoSalvo();
            if (salvo) {
                _cstCru = salvo.d;
                _cstDoSalvo = true;
                _cstSalvoEm = salvo.em;
                _cstReaplicar();
            } else {
                _cstEl("cst-carregando").textContent = navigator.onLine === false
                    ? "Sem internet. Esta lista ainda não foi aberta neste aparelho: abra uma vez com internet e depois ela abre sem sinal."
                    : "Não deu pra abrir a lista agora. Tentando de novo…";
            }
        }
        _cstVivo(false);
    }
    _cstAgendar();
}

async function _cstPulso() {
    if (_cstPulsando || _cstParado) return;
    _cstPulsando = true;
    clearTimeout(_cstPulsoTimer);
    try {
        if (!_cst || _cstDoSalvo) { await _cstCarregar(); return; }
        const { versao } = await _cstPedir("GET", _cstLinkLista("/versao"), null, null, 10000);
        if (versao !== _cst.versao) { await _cstCarregar(); return; }
        _cstVivo(true);
        _cstEnviarFila();
        _cstAgendar();
    } catch (e) {
        if (e.status === 404) { _cstLinkMorto(e.message); return; }
        _cstVivo(false);
        _cstAgendar();
    } finally {
        _cstPulsando = false;
    }
}

// ───── Lista ─────

function _cstAplicar(d) {
    const primeira = !_cst;
    _cst = d;
    _cstPorId = {};
    for (const e of d.entregas) _cstPorId[e.id] = e;
    _cstBaixaPorId = {};
    for (const b of d.baixas) _cstBaixaPorId[b.id] = b;
    _cstEntregasDaBaixa = {};
    for (const e of d.entregas) if (e.baixa_id) (_cstEntregasDaBaixa[e.baixa_id] = _cstEntregasDaBaixa[e.baixa_id] || []).push(e);
    _cstGrupos = cstGruposEndereco(d.entregas);

    let perdidas = 0;
    for (const id of [..._cstSel]) {
        const e = _cstPorId[id];
        if (!e || e.baixa_id) { _cstSel.delete(id); perdidas++; }
    }
    if (perdidas && !primeira) {
        _cstAviso(`${_cstPlural(perdidas, "entrega selecionada foi baixada", "entregas selecionadas foram baixadas")} por outra pessoa e ${perdidas === 1 ? "saiu" : "saíram"} da seleção.`);
    }
    if (_cstBaixaAberta) {
        const ja = _cstBaixaAberta.filter((id) => !_cstPorId[id] || _cstPorId[id].baixa_id);
        if (ja.length) {
            const err = _cstEl("cst-b-erro");
            if (err) err.textContent = `${_cstPlural(ja.length, "entrega desta baixa já foi baixada", "entregas desta baixa já foram baixadas")} por outra pessoa. Feche e selecione de novo.`;
            const btn = _cstEl("cst-b-confirmar");
            if (btn) btn.disabled = true;
        }
    }

    const gestao = d.papel === "gestao";
    document.title = `GC Transportes · ${d.nome}`;
    _cstEl("cst-titulo").textContent = d.nome;
    _cstEl("cst-papel").textContent = gestao ? "Gestão" : "Motorista";
    _cstEl("cst-papel").hidden = false;
    _cstEl("cst-importar").hidden = !gestao;
    _cstEl("cst-renomear").hidden = !gestao;
    _cstEl("cst-copiar-motorista").hidden = !gestao || !d.codigo_motorista;
    _cstEl("cst-motorista-editar").hidden = !gestao;
    _cstMotoristaTopo();
    // Link da gestão aberto aqui: a lista passa a aparecer em "Listas deste aparelho".
    if (gestao && d.codigo_motorista) _cstLembrarLista({ nome: d.nome, codigo_gestao: _cstCodigo, codigo_motorista: d.codigo_motorista });
    _cstEl("cst-carregando").hidden = true;
    _cstEl("cst-lista").hidden = false;

    if (primeira) {
        _cstFiltro.motorista = localStorage.getItem("cestas_f_motorista") || "";
        _cstFiltro.cidade = localStorage.getItem(_cstChaveCidade()) || "";
        // Gestão acompanha tudo; motorista quer ver o que falta.
        _cstFiltro.situacao = gestao ? "todas" : "pendentes";
        _cstEl("cst-f-situacao").value = _cstFiltro.situacao;
        if (gestao && d.entregas.length === 0) _cstAbrirImportar();
    }
    _cstFiltros();
    _cstRender();
    _cstFaixaFila();
}

// Motorista só aparece quando a planilha tem mais de um, e só na aba Entregas. A cidade é
// escolhida nos botões do topo (_cstCidadesTopo).
function _cstFiltros() {
    _cstPreencherFiltro("cst-f-motorista", cstValores(_cst.entregas, "motorista"), "motorista", "Todos os motoristas");
    if (_cstAba !== "entregas") _cstEl("cst-f-motorista").hidden = true;
    // Celular: "Filtros (n)" diz quantos filtros estão ligados enquanto o bloco está fechado.
    const ligados = (_cstFiltro.situacao !== "todas" ? 1 : 0) + (_cstFiltro.motorista ? 1 : 0);
    const t = _cstEl("cst-t-filtros");
    t.textContent = ligados ? `Filtros (${ligados})` : "Filtros";
    t.hidden = _cstAba !== "entregas";
}

function _cstAlternar(classe, botao) {
    const ferr = _cstEl("cst-ferr");
    const abrir = !ferr.classList.contains(classe);
    ferr.classList.remove("ver-filtros", "ver-mais");
    _cstEl("cst-t-filtros").classList.remove("on");
    _cstEl("cst-t-mais").classList.remove("on");
    if (abrir) { ferr.classList.add(classe); _cstEl(botao).classList.add("on"); }
}

function _cstPreencherFiltro(idSelect, valores, chave, rotuloTodos) {
    const sel = _cstEl(idSelect);
    if (valores.length < 2) {
        sel.hidden = true;
        _cstFiltro[chave] = "";
        return;
    }
    if (_cstFiltro[chave] && !valores.includes(_cstFiltro[chave])) _cstFiltro[chave] = "";
    sel.innerHTML = `<option value="">${_cstEsc(rotuloTodos)}</option>` +
        valores.map((v) => `<option value="${_cstEsc(v)}"${v === _cstFiltro[chave] ? " selected" : ""}>${_cstEsc(v)}</option>`).join("");
    sel.hidden = false;
}

// ───── Cidade (botões do topo) ─────

const _cstChaveCidade = () => "cestas_cidade_" + _cstCodigo;
const _cstDaCidade = (e) => !_cstFiltro.cidade || cstTexto((e.campos || {}).cidade) === _cstFiltro.cidade;

function _cstCidadesTopo() {
    const caixa = _cstEl("cst-cidades");
    const cidades = cstCidades(_cst.entregas);
    if (!cidades.length) {
        caixa.hidden = true;
        _cstFiltro.cidade = "";
        return;
    }
    if (_cstFiltro.cidade && !cidades.some((c) => c.valor === _cstFiltro.cidade)) _cstFiltro.cidade = "";
    const geral = cstResumo(_cst.entregas);
    const falta = (n, todas) => n
        ? `<span class="n">${n === 1 ? "falta 1" : `faltam ${n}`}</span>`
        : `<span class="n ok">${todas ? "tudo entregue" : "concluída"}</span>`;
    const nome = (c) => c.valor ? _cstEsc(c.nome) : 'Todas<span class="cst-so-pc"> as cidades</span>';
    caixa.innerHTML = [{ valor: "", pend: geral.pend }].concat(cidades).map((c) =>
        `<button type="button" data-cidade="${_cstEsc(c.valor)}" class="${c.valor === _cstFiltro.cidade ? "on" : ""}"><span>${nome(c)}</span>${falta(c.pend, !c.valor)}</button>`).join("");
    caixa.hidden = false;
}

function _cstEscolherCidade(valor) {
    if (valor === _cstFiltro.cidade) return;
    _cstFiltro.cidade = valor;
    if (valor) localStorage.setItem(_cstChaveCidade(), valor);
    else localStorage.removeItem(_cstChaveCidade());
    // Selecionada de outra cidade sairia da tela e entraria na baixa sem ninguém ver.
    for (const id of [..._cstSel]) if (_cstPorId[id] && !_cstDaCidade(_cstPorId[id])) _cstSel.delete(id);
    _cstMapaGAjustado = false;
    _cstFiltros();
    _cstRender();
}

function _cstRender() {
    if (!_cst) return;
    _cstCidadesTopo();
    // Os números do topo são da cidade escolhida.
    const r = cstResumo(_cst.entregas.filter(_cstDaCidade));
    _cstEl("cst-n-total").textContent = r.total.toLocaleString("pt-BR");
    _cstEl("cst-n-ok").textContent = r.ok.toLocaleString("pt-BR");
    _cstEl("cst-n-pend").textContent = r.pend.toLocaleString("pt-BR");
    _cstEl("cst-n-pct").textContent = r.pct;
    _cstEl("cst-barra").style.width = r.total ? (r.ok * 100 / r.total) + "%" : "0";
    _cstRenderGrade();
    _cstSelbar();
    if (_cstAba === "mapa") _cstMapaGeral();
}

function _cstRenderGrade() {
    const tem = {};
    for (const k of ["bairro", "cidade", "motorista"]) tem[k] = _cst.entregas.some((e) => (e.campos || {})[k]);
    if (_cstFiltro.cidade) tem.cidade = false;

    _cstEl("cst-grade-cab").innerHTML = "<tr>" +
        '<th class="c-sel"></th><th class="c-num">Nº</th><th class="c-dest">Destinatário</th><th class="c-end">Endereço</th>' +
        (tem.bairro ? '<th class="c-bairro">Bairro</th>' : "") +
        (tem.cidade ? '<th class="c-cidade">Cidade</th>' : "") +
        (tem.motorista ? '<th class="c-mot">Motorista</th>' : "") +
        '<th class="c-sit">Situação</th><th class="c-rec">Recebedor</th></tr>';

    const lista = cstFiltrar(_cst.entregas, _cstBaixaPorId, _cstFiltro);
    const corpo = _cstEl("cst-grade-corpo");
    if (_cst.entregas.length === 0) {
        corpo.innerHTML = `<tr><td colspan="9" class="cst-vazio">${_cst.papel === "gestao" ? "Lista vazia. Use Importar planilha." : "A lista ainda não tem entregas."}</td></tr>`;
        return;
    }
    if (lista.length === 0) {
        corpo.innerHTML = '<tr><td colspan="9" class="cst-vazio">Nenhuma entrega com esse filtro.</td></tr>';
        return;
    }
    const mostrar = lista.slice(0, CST_MAX_LINHAS);
    let html = mostrar.map((e) => _cstLinha(e, tem)).join("");
    if (lista.length > mostrar.length) {
        html += `<tr><td colspan="9" class="cst-vazio">Mostrando ${mostrar.length} de ${lista.length}. Use a busca ou os filtros.</td></tr>`;
    }
    corpo.innerHTML = html;
}

function _cstLinha(e, tem) {
    const c = e.campos || {};
    const b = e.baixa_id ? _cstBaixaPorId[e.baixa_id] : null;
    const sel = _cstSel.has(e.id);
    const end = cstEndereco(c);
    const k = cstChaveEndereco(c);
    const noEndereco = k && _cstGrupos[k] ? _cstGrupos[k].length : 0;
    const urlMapa = end ? _cstEsc(cstLinkEndereco(c)) : "";
    const linkEnd = end ? ` <a href="${urlMapa}" target="_blank" rel="noopener">mapa</a>` : "";
    const qtd = c.quantidade && cstNormalizar(c.quantidade) !== "1" ? ` <span class="cst-mut">(${_cstEsc(c.quantidade)})</span>` : "";
    const urlTel = c.telefone ? "tel:" + _cstEsc(String(c.telefone).replace(/[^0-9+]/g, "")) : "";
    const tel = c.telefone ? `<div class="cst-mut cst-so-pc"><a href="${urlTel}">${_cstEsc(c.telefone)}</a></div>` : "";
    const obs = c.observacao ? `<div class="cst-mut">${_cstEsc(c.observacao)}</div>` : "";
    const lugar = [c.bairro, cstNomeCidade(c.cidade)].filter(Boolean).map(_cstEsc).join(" · ");
    const grupo = noEndereco ? `<div class="cst-mut cst-so-pc">${noEndereco} no mesmo endereço</div>` : "";
    // No celular: endereço numa linha e Mapa / Ligar como botões grandes embaixo.
    const acoesCel = [
        end ? `<a href="${urlMapa}" target="_blank" rel="noopener">Mapa</a>` : "",
        c.telefone ? `<a href="${urlTel}">Ligar</a>` : "",
        noEndereco ? `<span class="cst-mut">${noEndereco} no mesmo endereço</span>` : "",
    ].filter(Boolean).join("");
    const celular = `<div class="cst-cel">${_cstEsc(end)}${lugar ? (end ? " · " : "") + lugar : ""}</div>` +
        (acoesCel ? `<div class="cst-cel cst-cel-acoes">${acoesCel}</div>` : "");

    let sit = '<span class="cst-pend">Pendente</span>';
    let rec = "";
    if (b) {
        const dh = cstDataHora(b.baixada_em);
        const semPonto = b.lat === null || b.lat === undefined;
        sit = `<span class="cst-ok">Entregue</span><div class="cst-mut">${_cstEsc(dh.data.slice(0, 5))} ${_cstEsc(dh.hora)}</div>` +
            (b.guardada ? '<div class="cst-alerta">guardada · sem internet</div>' : "") +
            (semPonto ? '<div class="cst-alerta">sem localização</div>' : "");
        rec = `${_cstEsc(b.recebedor_nome)}<div class="cst-mut">${_cstEsc(b.parentesco)}</div>`;
    }

    return `<tr data-id="${e.id}" class="${b ? "feita" : ""}${sel ? " sel" : ""}">` +
        `<td class="c-sel"><input type="checkbox"${sel ? " checked" : ""}${b ? " disabled" : ""} aria-label="Selecionar"></td>` +
        `<td class="c-num">${e.ordem}</td>` +
        `<td class="c-dest"><b>${_cstEsc(c.nome || "—")}</b>${qtd}${celular}${grupo}${tel}${obs}</td>` +
        `<td class="c-end">${_cstEsc(end)}${linkEnd}</td>` +
        (tem.bairro ? `<td class="c-bairro">${_cstEsc(c.bairro || "")}</td>` : "") +
        (tem.cidade ? `<td class="c-cidade">${_cstEsc(cstNomeCidade(c.cidade))}</td>` : "") +
        (tem.motorista ? `<td class="c-mot">${_cstEsc(c.motorista || "")}</td>` : "") +
        `<td class="c-sit">${sit}</td><td class="c-rec">${rec}</td></tr>`;
}

function _cstCliqueGrade(ev) {
    if (ev.target.closest("a")) return;
    const tr = ev.target.closest("tr[data-id]");
    if (!tr) return;
    const e = _cstPorId[Number(tr.dataset.id)];
    if (!e) return;
    if (e.baixa_id) { _cstAbrirDetalhe(e); return; }
    const marcar = !_cstSel.has(e.id);
    if (marcar) _cstSel.add(e.id); else _cstSel.delete(e.id);
    tr.classList.toggle("sel", marcar);
    const cb = tr.querySelector("input[type=checkbox]");
    if (cb) cb.checked = marcar;
    _cstSelbar();
}

// Pendentes do mesmo endereço das selecionadas que ainda não estão na seleção.
function _cstMesmoEnderecoFora() {
    const fora = new Set();
    for (const id of _cstSel) {
        const e = _cstPorId[id];
        const k = e && cstChaveEndereco(e.campos);
        if (!k || !_cstGrupos[k]) continue;
        for (const outro of _cstGrupos[k]) {
            const o = _cstPorId[outro];
            if (o && !o.baixa_id && !_cstSel.has(outro)) fora.add(outro);
        }
    }
    return [...fora];
}

function _cstSelbar() {
    const n = _cstSel.size;
    const bar = _cstEl("cst-selbar");
    bar.hidden = n === 0 || _cstAba !== "entregas" || !_cst;
    if (bar.hidden) return;
    _cstEl("cst-sel-n").textContent = n;
    _cstEl("cst-sel-rot").textContent = n === 1 ? "selecionada" : "selecionadas";
    const fora = _cstMesmoEnderecoFora();
    const btnEnd = _cstEl("cst-sel-endereco");
    btnEnd.hidden = fora.length === 0;
    btnEnd.textContent = `Incluir ${fora.length === 1 ? "a outra" : `as outras ${fora.length}`} do mesmo endereço`;
    _cstEl("cst-sel-excluir").hidden = !_cst || _cst.papel !== "gestao";
    _cstEl("cst-sel-baixar").textContent = n === 1 ? "Dar baixa" : `Dar baixa nas ${n}`;
}

// ───── Baixa ─────

function _cstAbrirBaixa() {
    const ids = [..._cstSel].filter((id) => _cstPorId[id] && !_cstPorId[id].baixa_id);
    if (!ids.length) return;
    const entregas = ids.map((id) => _cstPorId[id]).sort((a, b) => a.ordem - b.ordem);
    const nomes = [...new Set(entregas.map((e) => cstTexto((e.campos || {}).nome)).filter(Boolean))];
    const motoristas = cstValores(_cst.entregas, "motorista");
    const motoristaSalvo = localStorage.getItem("cestas_motorista") || _cstFiltro.motorista || (_cst.motorista && _cst.motorista.nome) || "";

    const itens = entregas.map((e) => {
        const c = e.campos || {};
        return `<div><b>${_cstEsc(c.nome || "—")}</b><div class="cst-mut">${_cstEsc([cstEndereco(c), c.bairro, c.cidade].filter(Boolean).join(" · "))}</div></div>`;
    }).join("");

    _cstPainel({
        titulo: entregas.length === 1 ? "Baixa da entrega" : `Baixa de ${entregas.length} entregas`,
        corpo: `
            <div class="cst-secao">${entregas.length === 1 ? "Entrega" : "Entregas"}</div>
            <div class="cst-itens">${itens}</div>
            <div class="cst-secao">Quem recebeu</div>
            <label class="cst-campo"><span>O que é da pessoa</span>
                <select id="cst-b-par"><option value="">Escolha</option>${(_cst.parentescos || []).map((p) => `<option>${_cstEsc(p)}</option>`).join("")}</select></label>
            <label class="cst-campo" id="cst-b-outro-caixa" hidden><span>Qual?</span><input id="cst-b-outro" maxlength="40" autocomplete="off"></label>
            <label class="cst-campo"><span>Nome de quem recebeu</span><input id="cst-b-nome" maxlength="120" autocomplete="off"></label>
            <label class="cst-campo"><span>Documento de quem recebeu (CPF ou RG)</span><input id="cst-b-doc" maxlength="40" autocomplete="off"></label>
            <div class="cst-secao">Motorista</div>
            <label class="cst-campo"><span>Seu nome</span><input id="cst-b-mot" maxlength="80" list="cst-b-mot-lista" autocomplete="off" value="${_cstEsc(motoristaSalvo)}">
                <datalist id="cst-b-mot-lista">${motoristas.map((m) => `<option value="${_cstEsc(m)}">`).join("")}</datalist></label>
            <div class="cst-secao">Localização</div>
            <div class="cst-mapa" id="cst-b-mapa"></div>
            <div class="cst-mapa-info"><span id="cst-b-gps">Buscando localização…</span><button type="button" class="cst-link" id="cst-b-gps-de-novo" hidden>Tentar de novo</button></div>
            <div class="cst-mut" id="cst-b-semnet"${navigator.onLine === false ? "" : " hidden"}>Sem internet: o mapa pode não aparecer, mas a localização vai junto com a baixa. A baixa fica guardada neste aparelho e vai sozinha quando a internet voltar.</div>
            <div class="cst-erro" id="cst-b-erro"></div>`,
        pe: '<button type="button" class="cst-btn" id="cst-b-confirmar">Confirmar baixa</button><button type="button" class="cst-btn neutro" id="cst-b-cancelar">Cancelar</button>',
        aoFechar: () => gps.parar(),
    });
    _cstBaixaAberta = ids;

    // "Própria pessoa" já preenche o nome quando a seleção é de uma pessoa só.
    _cstEl("cst-b-par").onchange = (ev) => {
        const v = ev.target.value;
        _cstEl("cst-b-outro-caixa").hidden = v !== "Outro";
        const nome = _cstEl("cst-b-nome");
        if (v === "Própria pessoa" && nomes.length === 1 && !nome.value.trim()) nome.value = nomes[0];
    };
    _cstEl("cst-b-cancelar").onclick = _cstFecharPainel;

    const gps = _cstGps();
    _cstEl("cst-b-gps-de-novo").onclick = () => gps.iniciar();
    gps.iniciar();

    let avisouSemPonto = false;
    // Um id por baixa: a mesma baixa mandada de novo (resposta perdida, fila sem internet)
    // grava uma vez só no sistema.
    const clienteId = _cstNovoId();
    _cstEl("cst-b-confirmar").onclick = async () => {
        const erro = _cstEl("cst-b-erro");
        erro.textContent = "";
        const corpo = {
            ids,
            parentesco: _cstEl("cst-b-par").value,
            parentesco_outro: _cstEl("cst-b-outro").value.trim(),
            recebedor_nome: _cstEl("cst-b-nome").value.trim(),
            recebedor_documento: _cstEl("cst-b-doc").value.trim(),
            motorista: _cstEl("cst-b-mot").value.trim(),
            dispositivo: _cstDispositivo(),
        };
        if (!corpo.parentesco) { erro.textContent = "Escolha o que o recebedor é da pessoa."; return; }
        if (corpo.parentesco === "Outro" && !corpo.parentesco_outro) { erro.textContent = "Diga o que o recebedor é da pessoa."; return; }
        if (corpo.recebedor_nome.replace(/[^A-Za-zÀ-ÿ]/g, "").length < 3) { erro.textContent = "Informe o nome de quem recebeu."; return; }
        if (corpo.recebedor_documento.replace(/[^A-Za-z0-9]/g, "").length < 4) { erro.textContent = "Informe o documento de quem recebeu."; return; }
        if (!corpo.motorista) { erro.textContent = "Informe o seu nome (motorista)."; return; }
        const p = gps.ponto();
        if (!p && !avisouSemPonto) {
            avisouSemPonto = true;
            erro.textContent = "Ainda sem localização. Toque de novo em Confirmar para dar baixa sem localização.";
            return;
        }
        if (p) Object.assign(corpo, { lat: p.lat, lng: p.lng, precisao_m: p.precisao });

        const btn = _cstEl("cst-b-confirmar");
        const feitaEm = new Date().toISOString();
        // Sem internet (ou sinal que não responde, ou o sistema fora do ar): a baixa fica
        // guardada no aparelho e vai depois, com a hora de agora.
        const guardar = () => {
            if (!_cstPorNaFila({ cliente_id: clienteId, feita_em: feitaEm, corpo })) {
                btn.disabled = false;
                btn.textContent = "Confirmar baixa";
                erro.textContent = "Sem internet, e o aparelho não tem espaço pra guardar a baixa. Tente de novo com internet.";
                return;
            }
            try { localStorage.setItem("cestas_motorista", corpo.motorista); } catch {}
            for (const id of ids) _cstSel.delete(id);
            _cstFecharPainel();
            _cstAviso("Sem internet: baixa guardada neste aparelho. Ela vai para o sistema sozinha quando a internet voltar.", { ms: 10000 });
            _cstReaplicar();
        };
        if (navigator.onLine === false) { guardar(); return; }

        btn.disabled = true;
        btn.textContent = "Enviando…";
        try {
            const r = await _cstPedir("POST", _cstLinkLista("/baixar"), Object.assign({ cliente_id: clienteId }, corpo), null, CST_PRAZO_BAIXA_MS);
            _cstGuardarMinha(r.baixa_id);
            localStorage.setItem("cestas_motorista", corpo.motorista);
            for (const id of ids) _cstSel.delete(id);
            _cstFecharPainel();
            _cstAviso(`Baixa registrada: ${_cstPlural(r.baixadas, "entrega", "entregas")}.`, {
                acao: "Desfazer", fn: () => _cstDesfazer(r.baixa_id, false), ms: 15000,
            });
            await _cstCarregar();
        } catch (e) {
            if (e.rede || e.status >= 500) { guardar(); return; }
            btn.disabled = false;
            btn.textContent = "Confirmar baixa";
            if (e.status === 409) {
                erro.textContent = "Alguma entrega selecionada já foi baixada por outra pessoa. A lista foi atualizada; feche e selecione de novo.";
                btn.disabled = true;
                _cstCarregar();
            } else {
                erro.textContent = e.message;
            }
        }
    };
}

// GPS do painel de baixa: segue a posição enquanto o painel está aberto e mostra no mapa.
function _cstGps() {
    let vigia = null, ponto = null, mapa = null, marca = null, raio = null;
    const info = (t) => { const el = _cstEl("cst-b-gps"); if (el) el.textContent = t; };
    const deNovo = (v) => { const el = _cstEl("cst-b-gps-de-novo"); if (el) el.hidden = !v; };

    async function desenhar() {
        const div = _cstEl("cst-b-mapa");
        if (!div || !ponto) return;
        try {
            const L = await _cstLeaflet();
            if (!_cstEl("cst-b-mapa")) return;
            const ll = [ponto.lat, ponto.lng];
            if (!mapa) {
                mapa = _cstMapaBase(L, div, ll, 17);
                raio = L.circle(ll, { radius: ponto.precisao || 0, color: "#15803d", weight: 1, fillOpacity: 0.08 }).addTo(mapa);
                marca = _cstPonto(L, ll).addTo(mapa);
            } else {
                marca.setLatLng(ll);
                raio.setLatLng(ll).setRadius(ponto.precisao || 0);
                mapa.panTo(ll);
            }
        } catch {
            div.textContent = "";
        }
    }

    return {
        iniciar() {
            this.parar();
            deNovo(false);
            if (!navigator.geolocation) {
                info("Este aparelho não informa a localização. A baixa sai sem localização.");
                return;
            }
            info("Buscando localização…");
            vigia = navigator.geolocation.watchPosition((pos) => {
                ponto = { lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: Math.round(pos.coords.accuracy || 0) };
                info(`Localização de agora, precisão de ${ponto.precisao} m · ${ponto.lat.toFixed(5)}, ${ponto.lng.toFixed(5)}`);
                deNovo(false);
                desenhar();
            }, (err) => {
                if (ponto) return;
                if (err.code === 1) info("Localização bloqueada. Libere a localização deste site no navegador, ou a baixa sai sem localização.");
                else info("Sem sinal de localização agora. A baixa pode sair sem localização.");
                deNovo(true);
            }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
        },
        parar() {
            if (vigia !== null && navigator.geolocation) navigator.geolocation.clearWatch(vigia);
            vigia = null;
            if (mapa) { mapa.remove(); mapa = null; }
        },
        ponto: () => ponto,
    };
}

async function _cstDesfazer(baixaId, perguntar = true) {
    if (perguntar && !confirm("Desfazer esta baixa? As entregas voltam para pendentes.")) return;
    try {
        await _cstPedir("POST", _cstLinkLista("/desfazer"), { baixa_id: baixaId, dispositivo: _cstDispositivo() });
        _cstFecharPainel();
        _cstAviso("Baixa desfeita. As entregas voltaram para pendentes.");
        await _cstCarregar();
    } catch (e) {
        _cstAviso(e.message, { erro: true, ms: 8000 });
    }
}

// ───── Entrega já baixada ─────

function _cstAbrirDetalhe(e) {
    const b = _cstBaixaPorId[e.baixa_id];
    if (!b) return;
    const c = e.campos || {};
    const dh = cstDataHora(b.baixada_em);
    const temPonto = b.lat !== null && b.lat !== undefined && b.lng !== null && b.lng !== undefined;
    const juntas = (_cstEntregasDaBaixa[b.id] || []).filter((x) => x.id !== e.id);
    const dados = _cst.colunas.length
        ? _cst.colunas.filter((col) => (e.dados || {})[col]).map((col) => [col, e.dados[col]])
        : CST_CAMPOS.filter((f) => c[f.id]).map((f) => [f.rotulo, c[f.id]]);
    const ficha = (pares) => `<dl class="cst-ficha">${pares.map(([k, v]) => `<dt>${_cstEsc(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;

    let envio = "";
    if (b.guardada) envio = '<br><span class="cst-alerta">Guardada neste aparelho, esperando internet</span>';
    else if (cstChegouDepois(b)) {
        const ch = cstDataHora(b.enviada_em);
        envio = `<br><span class="cst-mut">Feita sem internet; chegou ao sistema em ${_cstEsc(ch.data)} às ${_cstEsc(ch.hora)}</span>`;
    }
    const procurando = b.guardada ? "O endereço aparece depois que a baixa chegar ao sistema." : "Procurando o endereço…";
    _cstPainel({
        titulo: c.nome || "Entrega",
        corpo: `
            <div class="cst-secao">Baixa</div>
            ${ficha([
                ["Situação", `<span class="cst-ok">Entregue</span> em ${_cstEsc(dh.data)} às ${_cstEsc(dh.hora)}${envio}`],
                ["Recebedor", _cstEsc(b.recebedor_nome)],
                ["Documento", _cstEsc(b.recebedor_documento)],
                ["O que é da pessoa", _cstEsc(b.parentesco)],
                ["Motorista", _cstEsc(b.motorista || "")],
                ["Local da baixa", temPonto
                    ? (b.local_endereco ? `${_cstEsc(b.local_endereco)}<br>` : `<span class="cst-mut">${procurando}</span><br>`) +
                      `<span class="cst-mut">${b.lat.toFixed(5)}, ${b.lng.toFixed(5)}${b.precisao_m != null ? ` · precisão de ${b.precisao_m} m` : ""}</span> · <a href="${_cstEsc(cstLinkPonto(b.lat, b.lng))}" target="_blank" rel="noopener">abrir no mapa</a>`
                    : '<span class="cst-alerta">Sem localização</span>'],
            ].concat(juntas.length ? [["Na mesma baixa", juntas.map((x) => _cstEsc((x.campos || {}).nome || "—")).join("<br>")]] : []))}
            ${temPonto ? '<div class="cst-mapa" id="cst-d-mapa" style="margin-top:12px"></div>' : ""}
            <div class="cst-secao">Dados da planilha</div>
            ${ficha(dados.map(([k, v]) => [k, _cstEsc(v)]))}`,
        pe: b.guardada ? '<button type="button" class="cst-link perigo" id="cst-d-cancelar">Cancelar esta baixa guardada</button>'
            : _cstPodeDesfazer(b) ? `<button type="button" class="cst-link perigo" id="cst-d-desfazer">Desfazer baixa</button>` : "",
        aoFechar: () => { if (mapa) mapa.remove(); },
    });
    let mapa = null;
    if (temPonto) {
        _cstLeaflet().then((L) => {
            const div = _cstEl("cst-d-mapa");
            if (!div) return;
            mapa = _cstMapaBase(L, div, [b.lat, b.lng], 17);
            _cstPonto(L, [b.lat, b.lng]).addTo(mapa);
        }).catch(() => {});
    }
    const btn = _cstEl("cst-d-desfazer");
    if (btn) btn.onclick = () => _cstDesfazer(b.id);
    const cancelar = _cstEl("cst-d-cancelar");
    if (cancelar) cancelar.onclick = () => {
        if (!confirm("Cancelar esta baixa guardada? Ela não vai para o sistema e as entregas voltam para pendentes.")) return;
        _cstTirarDaFila(String(b.id).slice(2));
        _cstFecharPainel();
        _cstReaplicar();
        _cstAviso("Baixa guardada cancelada. As entregas voltaram para pendentes.");
    };
}

// ───── Motorista da lista (nome e foto no topo) ─────

function _cstFotoUrl(v) {
    return _cstUrl(_cstLinkLista("/foto")) + "&v=" + encodeURIComponent(v);
}

function _cstMotoristaTopo() {
    const m = (_cst && _cst.motorista) || {};
    const caixa = _cstEl("cst-motorista");
    caixa.hidden = !m.nome && !m.foto_v;
    _cstEl("cst-motorista-nome").textContent = m.nome || "";
    const img = _cstEl("cst-motorista-foto");
    if (m.foto_v) {
        const url = _cstFotoUrl(m.foto_v);
        if (img.getAttribute("src") !== url) img.src = url;
        img.alt = m.nome || "Motorista";
        img.hidden = false;
    } else {
        img.hidden = true;
        img.removeAttribute("src");
    }
}

// Reduz a foto no aparelho antes de mandar (o servidor aceita até 400 KB): quadrado de 320 px,
// recortado no centro, em JPEG.
function _cstReduzirFoto(arquivo) {
    return new Promise((ok, falha) => {
        const leitor = new FileReader();
        leitor.onerror = () => falha(new Error("Não deu pra ler a foto."));
        leitor.onload = () => {
            const img = new Image();
            img.onerror = () => falha(new Error("Este arquivo não é uma foto."));
            img.onload = () => {
                const lado = 320;
                const menor = Math.min(img.width, img.height);
                const tela = document.createElement("canvas");
                tela.width = lado; tela.height = lado;
                tela.getContext("2d").drawImage(img, (img.width - menor) / 2, (img.height - menor) / 2, menor, menor, 0, 0, lado, lado);
                ok(tela.toDataURL("image/jpeg", 0.85));
            };
            img.src = leitor.result;
        };
        leitor.readAsDataURL(arquivo);
    });
}

function _cstAbrirMotorista() {
    const m = _cst.motorista || {};
    let fotoNova; // undefined = mantém, "" = tira, data URL = troca
    _cstPainel({
        titulo: "Motorista da lista",
        corpo: `
            <p class="cst-texto">Aparece no topo da página, nos dois links, e já vem preenchido na baixa.</p>
            <label class="cst-campo"><span>Nome</span><input id="cst-m-nome" maxlength="80" autocomplete="off" value="${_cstEsc(m.nome || "")}"></label>
            <div class="cst-secao">Foto</div>
            <img class="cst-foto-previa" id="cst-m-previa" alt=""${m.foto_v ? ` src="${_cstEsc(_cstFotoUrl(m.foto_v))}"` : " hidden"}>
            <div class="cst-mapa-info">
                <label class="cst-link">Escolher foto<input type="file" id="cst-m-arquivo" accept="image/*" hidden></label>
                <button type="button" class="cst-link perigo" id="cst-m-tirar"${m.foto_v ? "" : " hidden"}>Remover foto</button>
            </div>
            <div class="cst-erro" id="cst-m-erro"></div>`,
        pe: '<button type="button" class="cst-btn" id="cst-m-salvar">Salvar</button><button type="button" class="cst-btn neutro" id="cst-m-cancelar">Cancelar</button>',
    });
    const previa = _cstEl("cst-m-previa");
    _cstEl("cst-m-cancelar").onclick = _cstFecharPainel;
    _cstEl("cst-m-arquivo").onchange = async (ev) => {
        const arq = ev.target.files && ev.target.files[0];
        if (!arq) return;
        try {
            fotoNova = await _cstReduzirFoto(arq);
            previa.src = fotoNova;
            previa.hidden = false;
            _cstEl("cst-m-tirar").hidden = false;
            _cstEl("cst-m-erro").textContent = "";
        } catch (e) { _cstEl("cst-m-erro").textContent = e.message; }
    };
    _cstEl("cst-m-tirar").onclick = () => {
        fotoNova = "";
        previa.hidden = true;
        previa.removeAttribute("src");
        _cstEl("cst-m-tirar").hidden = true;
    };
    _cstEl("cst-m-salvar").onclick = async () => {
        const btn = _cstEl("cst-m-salvar");
        btn.disabled = true;
        try {
            const corpo = { nome: _cstEl("cst-m-nome").value.trim() };
            if (fotoNova !== undefined) corpo.foto = fotoNova;
            await _cstPedir("POST", _cstLinkLista("/motorista"), corpo);
            _cstFecharPainel();
            _cstAviso("Motorista da lista salvo.");
            await _cstCarregar();
        } catch (e) {
            btn.disabled = false;
            _cstEl("cst-m-erro").textContent = e.message;
        }
    };
}

// ───── Mapa geral ─────

async function _cstMapaGeral() {
    const baixas = _cst.baixas.filter((b) => (_cstEntregasDaBaixa[b.id] || []).some(_cstDaCidade));
    const pontos = baixas.filter((b) => b.lat !== null && b.lat !== undefined && b.lng !== null && b.lng !== undefined);
    const semPonto = baixas.length - pontos.length;
    _cstEl("cst-mapa-geral-info").textContent =
        `${_cstPlural(pontos.length, "baixa com localização", "baixas com localização")}` +
        (semPonto ? ` · ${_cstPlural(semPonto, "sem localização", "sem localização")}` : "") +
        " · pendentes não aparecem no mapa (a planilha não traz o ponto)";
    let L;
    try { L = await _cstLeaflet(); } catch (e) { _cstEl("cst-mapa-geral").textContent = e.message; return; }
    if (_cstAba !== "mapa") return;
    if (!_cstMapaG) {
        _cstMapaG = _cstMapaBase(L, _cstEl("cst-mapa-geral"), CST_CENTRO, 12);
        _cstCamadaG = L.layerGroup().addTo(_cstMapaG);
    }
    _cstMapaG.invalidateSize();
    _cstCamadaG.clearLayers();
    for (const b of pontos) {
        const ents = _cstEntregasDaBaixa[b.id] || [];
        const dh = cstDataHora(b.baixada_em);
        const html = `<b>${ents.map((e) => _cstEsc((e.campos || {}).nome || "—")).join("<br>")}</b>` +
            `<br>${_cstEsc(ents[0] ? cstEndereco(ents[0].campos) : "")}` +
            `<br>Recebeu: ${_cstEsc(b.recebedor_nome)} (${_cstEsc(b.parentesco)})` +
            (b.local_endereco ? `<br>Baixa em: ${_cstEsc(b.local_endereco)}` : "") +
            `<br>${_cstEsc(dh.data)} ${_cstEsc(dh.hora)} · ${_cstEsc(b.motorista || "")}`;
        _cstPonto(L, [b.lat, b.lng]).bindPopup(html).addTo(_cstCamadaG);
    }
    if (pontos.length && !_cstMapaGAjustado) {
        _cstMapaG.fitBounds(L.latLngBounds(pontos.map((b) => [b.lat, b.lng])), { padding: [30, 30], maxZoom: 16 });
        _cstMapaGAjustado = true;
    }
}

function _cstTrocarAba(aba) {
    _cstAba = aba;
    for (const b of _cstEl("cst-abas").querySelectorAll("button")) b.classList.toggle("on", b.dataset.aba === aba);
    _cstEl("cst-aba-entregas").hidden = aba !== "entregas";
    _cstEl("cst-aba-mapa").hidden = aba !== "mapa";
    for (const id of ["cst-busca", "cst-f-situacao"]) _cstEl(id).hidden = aba !== "entregas";
    if (aba !== "entregas" && _cstEl("cst-ferr").classList.contains("ver-filtros")) _cstAlternar("ver-filtros", "cst-t-filtros");
    _cstFiltros();
    _cstSelbar();
    if (aba === "mapa") _cstMapaGeral();
}

// ───── Importar planilha (gestão) ─────

function _cstAbrirImportar() {
    let aoa = null, livro = null, nomeArquivo = "";
    _cstPainel({
        titulo: "Importar planilha",
        largo: true,
        corpo: `
            <p class="cst-texto">Cada linha da planilha vira uma entrega. Pode importar a planilha atualizada de novo: as linhas que já estão na lista ficam de fora e as baixas não mudam.</p>
            <label class="cst-arquivo" id="cst-i-zona">Escolher a planilha (.xlsx, .xls ou .csv)
                <input type="file" id="cst-i-arquivo" accept=".xlsx,.xls,.csv" hidden></label>
            <div id="cst-i-ajuste"></div>
            <div class="cst-erro" id="cst-i-erro"></div>`,
        pe: '<button type="button" class="cst-btn" id="cst-i-confirmar" disabled>Importar</button><button type="button" class="cst-btn neutro" id="cst-i-cancelar">Cancelar</button>',
    });
    _cstEl("cst-i-cancelar").onclick = _cstFecharPainel;

    const erro = (t) => { _cstEl("cst-i-erro").textContent = t || ""; };
    // aba = -1: todas as abas juntas (cada aba uma cidade), com a coluna "Aba" no fim.
    let estado = { aba: 0, cab: 0, mapa: {} };

    function linhasAtuais() {
        return cstMontarLinhas(aoa, estado.cab, estado.mapa);
    }

    function desenhar() {
        const colunas = cstColunas(aoa[estado.cab]);
        const montado = linhasAtuais();
        const opcoesColuna = (campo) => `<option value="">— não tem —</option>` +
            colunas.map((col, i) => `<option value="${i}"${String(estado.mapa[campo]) === String(i) ? " selected" : ""}>${_cstEsc(col)}</option>`).join("");
        const abas = livro.SheetNames.length > 1
            ? `<label class="cst-campo"><span>Aba</span><select id="cst-i-aba"><option value="-1"${estado.aba === -1 ? " selected" : ""}>Todas as abas (${livro.SheetNames.length})</option>${livro.SheetNames.map((n, i) => `<option value="${i}"${i === estado.aba ? " selected" : ""}>${_cstEsc(n)}</option>`).join("")}</select></label>`
            : "";
        const maxCab = Math.min(aoa.length, 15);
        const cabSel = estado.aba === -1 ? "" : `<label class="cst-campo"><span>Linha dos títulos</span><select id="cst-i-cab">${Array.from({ length: maxCab }, (_, i) =>
            `<option value="${i}"${i === estado.cab ? " selected" : ""}>Linha ${i + 1}: ${_cstEsc((aoa[i] || []).filter((x) => cstTexto(x)).slice(0, 4).join(" | ").slice(0, 70))}</option>`).join("")}</select></label>`;
        const previa = montado.linhas.slice(0, 6);
        const colsPrevia = CST_CAMPOS.filter((f) => estado.mapa[f.id] !== undefined && estado.mapa[f.id] !== "").slice(0, 7);

        _cstEl("cst-i-ajuste").innerHTML = `
            <div class="cst-secao">${_cstEsc(nomeArquivo)}</div>
            <div class="cst-mapeamento">${abas}${cabSel}</div>
            <div class="cst-secao">Qual coluna é cada informação</div>
            <div class="cst-mapeamento">${CST_CAMPOS.map((f) =>
                `<label class="cst-campo"><span>${_cstEsc(f.rotulo)}${f.id === "nome" || f.id === "endereco" ? " *" : ""}</span><select data-campo="${f.id}">${opcoesColuna(f.id)}</select></label>`).join("")}</div>
            <div class="cst-secao">Prévia · ${_cstPlural(montado.linhas.length, "linha", "linhas")} para importar</div>
            <div style="overflow-x:auto"><table class="cst-previa"><thead><tr>${colsPrevia.map((f) => `<th>${_cstEsc(f.rotulo)}</th>`).join("")}</tr></thead>
            <tbody>${previa.map((l) => `<tr>${colsPrevia.map((f) => `<td>${_cstEsc(l.campos[f.id] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

        const abaSel = _cstEl("cst-i-aba");
        if (abaSel) abaSel.onchange = () => { lerAba(Number(abaSel.value)); };
        if (_cstEl("cst-i-cab")) _cstEl("cst-i-cab").onchange = (ev) => {
            estado.cab = Number(ev.target.value);
            estado.mapa = cstSugerirMapeamento(cstColunas(aoa[estado.cab]));
            desenhar();
        };
        for (const sel of _cstEl("cst-i-ajuste").querySelectorAll("select[data-campo]")) {
            sel.onchange = () => {
                if (sel.value === "") delete estado.mapa[sel.dataset.campo];
                else estado.mapa[sel.dataset.campo] = Number(sel.value);
                desenhar();
            };
        }
        const temChave = estado.mapa.nome !== undefined || estado.mapa.endereco !== undefined;
        _cstEl("cst-i-confirmar").disabled = !temChave || montado.linhas.length === 0;
        erro(temChave ? "" : "Escolha ao menos a coluna do destinatário ou do endereço.");
    }

    function lerAba(i) {
        const XLSX = window.XLSX;
        const ler = (nome) => XLSX.utils.sheet_to_json(livro.Sheets[nome], { header: 1, raw: false, defval: "" });
        estado.aba = i;
        if (i === -1) {
            aoa = cstJuntarAbas(livro.SheetNames.map((nome) => ({ nome, aoa: ler(nome) })));
            if (aoa.length < 2) { _cstEl("cst-i-ajuste").innerHTML = ""; erro("As abas estão vazias."); return; }
            estado.cab = 0;
            const colunas = cstColunas(aoa[0]);
            estado.mapa = cstSugerirMapeamento(colunas);
            // Uma aba por cidade: o nome da aba vale mais que a coluna Cidade digitada à mão.
            estado.mapa.cidade = colunas.length - 1;
        } else {
            aoa = ler(livro.SheetNames[i]);
            if (!aoa.length) { _cstEl("cst-i-ajuste").innerHTML = ""; erro("Esta aba está vazia."); return; }
            estado.cab = cstAcharCabecalho(aoa);
            estado.mapa = cstSugerirMapeamento(cstColunas(aoa[estado.cab]));
        }
        desenhar();
    }

    _cstEl("cst-i-arquivo").onchange = async (ev) => {
        const arq = ev.target.files && ev.target.files[0];
        if (!arq) return;
        erro("");
        nomeArquivo = arq.name;
        try {
            const XLSX = await _cstXlsx();
            const buf = await arq.arrayBuffer();
            if (/\.csv$/i.test(arq.name)) {
                // CSV do Excel brasileiro costuma vir em Windows-1252, não UTF-8.
                let texto;
                try { texto = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
                catch { texto = new TextDecoder("windows-1252").decode(buf); }
                livro = XLSX.read(texto, { type: "string", raw: true });
            } else {
                livro = XLSX.read(buf, { type: "array" });
            }
            _cstEl("cst-i-zona").firstChild.textContent = "Trocar a planilha";
            lerAba(livro.SheetNames.length > 1 ? -1 : 0);
        } catch (e) {
            erro("Não deu pra ler esta planilha. " + (e.message || ""));
        }
    };

    _cstEl("cst-i-confirmar").onclick = async () => {
        const btn = _cstEl("cst-i-confirmar");
        const montado = linhasAtuais();
        btn.disabled = true;
        btn.textContent = "Importando…";
        try {
            const r = await _cstPedir("POST", _cstLinkLista("/importar"), montado);
            _cstFecharPainel();
            _cstAviso(`${_cstPlural(r.inseridas, "entrega nova", "entregas novas")}` + (r.ja_estavam ? ` · ${r.ja_estavam} já estavam na lista` : "") + ".", { ms: 9000 });
            await _cstCarregar();
        } catch (e) {
            btn.disabled = false;
            btn.textContent = "Importar";
            erro(e.message);
        }
    };
}

// ───── Relatório ─────

async function _cstRelatorio() {
    const btn = _cstEl("cst-relatorio");
    btn.disabled = true;
    try {
        const XLSX = await _cstXlsx();
        const aoa = cstLinhasRelatorio(_cst);
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = aoa[0].map((h, i) => {
            let largura = String(h).length;
            for (let r = 1; r < Math.min(aoa.length, 300); r++) largura = Math.max(largura, String(aoa[r][i] == null ? "" : aoa[r][i]).length);
            return { wch: Math.min(Math.max(largura + 2, 6), 48) };
        });
        // Coluna Localização vira link clicável.
        const col = aoa[0].length - 1;
        for (let r = 1; r < aoa.length; r++) {
            const v = aoa[r][col];
            if (typeof v === "string" && v.startsWith("http")) {
                const ref = XLSX.utils.encode_cell({ r, c: col });
                ws[ref].l = { Target: v };
                ws[ref].v = "Ver no mapa";
            }
        }
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Entregas");
        const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
        const nome = String(_cst.nome || "Entregas").replace(/[\\/:*?"<>|]/g, "-");
        XLSX.writeFile(wb, `${nome} - ${hoje}.xlsx`);
    } catch (e) {
        _cstAviso(e.message, { erro: true });
    } finally {
        btn.disabled = false;
    }
}

// ───── PDF ─────

function _cstScript(src) {
    return new Promise((ok, falha) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = ok;
        s.onerror = () => falha(new Error("Não deu pra carregar o gerador de PDF. Confira a internet e tente de novo."));
        document.head.appendChild(s);
    });
}

let _cstPdfPromessa = null;
function _cstPdfLib() {
    const pronto = () => window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable;
    if (pronto()) return Promise.resolve(window.jspdf.jsPDF);
    if (!_cstPdfPromessa) {
        _cstPdfPromessa = (async () => {
            if (!(window.jspdf && window.jspdf.jsPDF)) await _cstScript(CST_JSPDF);
            if (!pronto()) await _cstScript(CST_AUTOTABLE);
            if (!pronto()) throw new Error("Não deu pra carregar o gerador de PDF.");
            return window.jspdf.jsPDF;
        })().catch((e) => { _cstPdfPromessa = null; throw e; });
    }
    return _cstPdfPromessa;
}

// Foto do motorista como JPEG quadrado (o PDF não aceita WebP). Sem foto ou sem rede → null.
async function _cstFotoParaPdf() {
    const v = _cst.motorista && _cst.motorista.foto_v;
    if (!v) return null;
    try {
        const r = await fetch(_cstFotoUrl(v));
        if (!r.ok) return null;
        const url = URL.createObjectURL(await r.blob());
        try {
            const img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = url; });
            const lado = 240, menor = Math.min(img.width, img.height);
            const tela = document.createElement("canvas");
            tela.width = lado; tela.height = lado;
            tela.getContext("2d").drawImage(img, (img.width - menor) / 2, (img.height - menor) / 2, menor, menor, 0, 0, lado, lado);
            return tela.toDataURL("image/jpeg", 0.9);
        } finally { URL.revokeObjectURL(url); }
    } catch { return null; }
}

// Monta o PDF (A4 deitado). Separado do download pra dar pra conferir sem baixar.
function _cstMontarPdf(JsPDF, d, foto, geradoEm) {
    const T = cstPdfTexto;
    const doc = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
    const TINTA = [28, 31, 35], CINZA = [95, 102, 112], CLARO = [150, 156, 164], LINHA = [214, 217, 221];
    const VERDE = [21, 128, 61], AMBAR = [180, 83, 9], AZUL = [29, 78, 216];
    const cor = (c) => doc.setTextColor(c[0], c[1], c[2]);
    const fonte = (tam, peso) => { doc.setFont("helvetica", peso || "normal"); doc.setFontSize(tam); };
    const titulo = d.titulo + (d.cidade ? " · " + d.cidade : "");
    doc.setProperties({ title: T(titulo), subject: "Relatório de entregas", author: "GC Transportes", creator: "XMTT Systems" });

    // Cabeçalho: empresa e lista à esquerda; motorista (foto) e data à direita.
    let y = M;
    fonte(17, "bold"); cor(TINTA); doc.text("GC Transportes", M, y + 6);
    fonte(7.5); cor(CINZA); doc.text("RELATÓRIO DE ENTREGAS", M, y + 11.5, { charSpace: 0.6 });
    fonte(12, "bold"); cor(TINTA); doc.text(T(titulo), M, y + 18);
    let xd = W - M;
    if (foto) {
        doc.addImage(foto, "JPEG", W - M - 18, y, 18, 18);
        doc.setDrawColor(LINHA[0], LINHA[1], LINHA[2]); doc.setLineWidth(0.2); doc.rect(W - M - 18, y, 18, 18);
        xd = W - M - 22;
    }
    if (d.motorista) {
        // Com espaçamento entre letras o align: "right" erra a largura: alinha na mão.
        fonte(6.5); cor(CINZA); doc.text("MOTORISTA", xd - doc.getTextWidth("MOTORISTA") - 0.5 * 9, y + 4, { charSpace: 0.5 });
        fonte(11, "bold"); cor(TINTA); doc.text(T(d.motorista), xd, y + 9.5, { align: "right" });
    }
    fonte(7.5); cor(CINZA); doc.text(`Gerado em ${geradoEm.data} às ${geradoEm.hora}`, xd, y + (d.motorista ? 15 : 6), { align: "right" });
    y += 23;
    doc.setDrawColor(LINHA[0], LINHA[1], LINHA[2]); doc.setLineWidth(0.3); doc.line(M, y, W - M, y);

    // Números grandes + barra do concluído.
    y += 4;
    let x = M;
    for (const [valor, rot, c] of [
        [d.resumo.total.toLocaleString("pt-BR"), "CESTAS", TINTA],
        [d.resumo.ok.toLocaleString("pt-BR"), "ENTREGUES", VERDE],
        [d.resumo.pend.toLocaleString("pt-BR"), "PENDENTES", AMBAR],
        [d.resumo.pct, "CONCLUÍDO", TINTA],
    ]) {
        fonte(20, "bold"); cor(c); doc.text(valor, x, y + 8);
        const larg = doc.getTextWidth(valor);
        fonte(6.5); cor(CINZA); doc.text(rot, x, y + 12.5, { charSpace: 0.5 });
        x += Math.max(larg + 14, 40);
    }
    y += 16;
    doc.setFillColor(233, 235, 238); doc.rect(M, y, W - 2 * M, 1.4, "F");
    if (d.resumo.total) { doc.setFillColor(VERDE[0], VERDE[1], VERDE[2]); doc.rect(M, y, (W - 2 * M) * d.resumo.ok / d.resumo.total, 1.4, "F"); }
    y += 6;

    const base = {
        theme: "plain",
        margin: { left: M, right: M, top: 18, bottom: 16 },
        styles: { font: "helvetica", fontSize: 7.5, textColor: TINTA, cellPadding: { top: 1.9, bottom: 1.9, left: 1.6, right: 1.6 }, lineColor: [226, 229, 233], lineWidth: { bottom: 0.15 }, valign: "top", overflow: "linebreak" },
        headStyles: { fillColor: [243, 244, 246], textColor: [61, 67, 74], fontStyle: "bold", fontSize: 6.8, lineColor: [201, 205, 210], lineWidth: { bottom: 0.3 } },
        showHead: "everyPage",
        rowPageBreak: "avoid",
    };
    const linhaCidade = (nome, n, cols, rotulo) => [{
        content: T(nome) + "   " + n + " " + rotulo, colSpan: cols, tipo: "cidade",
        // halign/textColor explícitos: a célula juntada herdaria os da coluna Nº (direita, cinza).
        styles: { fontStyle: "bold", fontSize: 8.2, halign: "left", textColor: TINTA, fillColor: [249, 250, 251], cellPadding: { top: 2.6, bottom: 2.2, left: 1.6, right: 1.6 }, lineWidth: { bottom: 0.3 }, lineColor: LINHA },
    }];
    const secao = (texto, n) => {
        if (y > H - 45) { doc.addPage(); y = 20; }
        fonte(11, "bold"); cor(TINTA); doc.text(texto, M, y + 4);
        const larg = doc.getTextWidth(texto);
        fonte(9); cor(CINZA); doc.text(String(n), M + larg + 3, y + 4);
        y += 7;
    };

    // Por cidade (só com mais de uma).
    if (d.cidades.length) {
        doc.autoTable(Object.assign({}, base, {
            startY: y,
            tableWidth: 150,
            head: [["Cidade", "Cestas", "Entregues", "Pendentes", "Concluído"]],
            body: d.cidades.map((c) => [T(c.nome), c.total, { content: c.ok, s: "ok" }, { content: c.pend, s: "pend" }, c.pct]),
            columnStyles: { 0: { cellWidth: 54, fontStyle: "bold" }, 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
            didParseCell: (h) => {
                if (h.section === "head" && h.column.index > 0) h.cell.styles.halign = "right";
                if (h.section === "body" && h.cell.raw && h.cell.raw.s === "ok" && h.cell.raw.content) h.cell.styles.textColor = VERDE;
                if (h.section === "body" && h.cell.raw && h.cell.raw.s === "pend" && h.cell.raw.content) h.cell.styles.textColor = AMBAR;
            },
        }));
        y = doc.lastAutoTable.finalY + 9;
    }

    // Entregas feitas.
    const nFeitas = d.entregues.reduce((n, g) => n + g.linhas.length, 0);
    secao("Entregas realizadas", nFeitas);
    if (!nFeitas) {
        fonte(9); cor(CINZA); doc.text("Nenhuma entrega baixada ainda.", M, y + 4);
        y += 12;
    } else {
        const corpo = [];
        for (const g of d.entregues) {
            if (d.entregues.length > 1 || !d.cidade) corpo.push(linhaCidade(g.cidade, g.linhas.length, 9, g.linhas.length === 1 ? "entregue" : "entregues"));
            for (const l of g.linhas) {
                corpo.push([
                    l.num, T(l.destinatario), T(l.endereco), T(l.recebedor), T(l.documento), T(l.parentesco),
                    l.data + "\n" + l.hora, T(l.motorista),
                    { content: T(l.local) + (l.coordenadas ? "\n" + T(l.coordenadas) : ""), tipo: "local", l },
                ]);
            }
        }
        doc.autoTable(Object.assign({}, base, {
            startY: y,
            head: [["Nº", "Destinatário", "Endereço da entrega", "Recebido por", "Documento", "Parentesco", "Data", "Entregador", "Local da baixa (GPS)"]],
            body: corpo,
            columnStyles: {
                0: { cellWidth: 9, halign: "right", textColor: CLARO }, 1: { cellWidth: 35, fontStyle: "bold" }, 2: { cellWidth: 47 },
                3: { cellWidth: 30 }, 4: { cellWidth: 23 }, 5: { cellWidth: 20 }, 6: { cellWidth: 16 }, 7: { cellWidth: 24 }, 8: { cellWidth: "auto" },
            },
            didParseCell: (h) => { if (h.section === "head" && h.column.index === 0) h.cell.styles.halign = "right"; },
            // Local da baixa: endereço em preto e, embaixo, as coordenadas em azul com link pro mapa.
            willDrawCell: (h) => { if (h.section === "body" && h.cell.raw && h.cell.raw.tipo === "local") h.cell.text = [""]; },
            didDrawCell: (h) => {
                if (h.section !== "body" || !h.cell.raw || h.cell.raw.tipo !== "local") return;
                const l = h.cell.raw.l, c = h.cell;
                const xx = c.x + c.padding("left"), larg = c.width - c.padding("left") - c.padding("right");
                let yy = c.y + c.padding("top");
                fonte(7.5); cor(l.semLocal ? AMBAR : (l.local.startsWith("Endereço ainda") ? CLARO : TINTA));
                const linhas = doc.splitTextToSize(T(l.local), larg);
                doc.text(linhas, xx, yy, { baseline: "top", lineHeightFactor: 1.15 });
                yy += linhas.length * 7.5 * 1.15 / doc.internal.scaleFactor;
                if (l.coordenadas) {
                    fonte(6.6); cor(AZUL);
                    doc.text(T(l.coordenadas), xx, yy + 0.3, { baseline: "top" });
                    doc.link(c.x, c.y, c.width, c.height, { url: l.link });
                }
                cor(TINTA);
            },
        }));
        y = doc.lastAutoTable.finalY + 4;
        fonte(6.8); cor(CINZA);
        doc.text("Local da baixa: endereço aproximado a partir do GPS do celular na hora da baixa (OpenStreetMap). Clique nas coordenadas para abrir no mapa." +
            (d.semLocal ? ` ${d.semLocal} ${d.semLocal === 1 ? "baixa saiu" : "baixas saíram"} sem localização (GPS desligado ou sem sinal).` : ""), M, y + 2.5);
        y += 10;
    }

    // O que falta.
    const nFaltam = d.pendentes.reduce((n, g) => n + g.linhas.length, 0);
    if (nFaltam) {
        secao("Ainda não entregues", nFaltam);
        const corpo = [];
        for (const g of d.pendentes) {
            if (d.pendentes.length > 1 || !d.cidade) corpo.push(linhaCidade(g.cidade, g.linhas.length, 4, g.linhas.length === 1 ? "pendente" : "pendentes"));
            for (const l of g.linhas) corpo.push([l.num, T(l.destinatario), T(l.endereco), T(l.cep)]);
        }
        doc.autoTable(Object.assign({}, base, {
            startY: y,
            head: [["Nº", "Destinatário", "Endereço da entrega", "CEP"]],
            body: corpo,
            columnStyles: { 0: { cellWidth: 9, halign: "right", textColor: CLARO }, 1: { cellWidth: 70, fontStyle: "bold" }, 2: { cellWidth: "auto" }, 3: { cellWidth: 24 } },
            didParseCell: (h) => { if (h.section === "head" && h.column.index === 0) h.cell.styles.halign = "right"; },
        }));
    }

    // Rodapé (e cabeçalho curto da 2ª página em diante).
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
        doc.setPage(i);
        if (i > 1) {
            fonte(8, "bold"); cor(TINTA); doc.text("GC Transportes", M, 11);
            const larg = doc.getTextWidth("GC Transportes");
            fonte(8); cor(CINZA); doc.text(T(titulo), M + larg + 3, 11);
        }
        doc.setDrawColor(LINHA[0], LINHA[1], LINHA[2]); doc.setLineWidth(0.2); doc.line(M, H - 10, W - M, H - 10);
        fonte(7); cor(CINZA);
        doc.text(T(`GC Transportes · ${titulo} · gerado em ${geradoEm.data} às ${geradoEm.hora}`), M, H - 6);
        doc.text(`Página ${i} de ${total}`, W - M, H - 6, { align: "right" });
        fonte(6.5); cor(CLARO); doc.text("XMTT Systems", W / 2, H - 6, { align: "center" });
    }
    return doc;
}

async function _cstPdf() {
    const btn = _cstEl("cst-pdf");
    btn.disabled = true;
    const texto = btn.textContent;
    btn.textContent = "Gerando PDF…";
    try {
        const [JsPDF, foto] = await Promise.all([_cstPdfLib(), _cstFotoParaPdf()]);
        const dados = cstDadosPdf(_cst, _cstFiltro.cidade);
        const doc = _cstMontarPdf(JsPDF, dados, foto, cstDataHora(new Date().toISOString()));
        const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
        const nome = (dados.titulo + (dados.cidade ? " - " + dados.cidade : "")).replace(/[\\/:*?"<>|]/g, "-");
        doc.save(`${nome} - ${hoje}.pdf`);
    } catch (e) {
        _cstAviso(e.message || "Não deu pra gerar o PDF.", { erro: true });
    } finally {
        btn.disabled = false;
        btn.textContent = texto;
    }
}

// ───── Copiar ─────

async function _cstCopiar(texto) {
    try {
        await navigator.clipboard.writeText(texto);
        _cstAviso("Link copiado.");
    } catch {
        prompt("Copie o link:", texto);
    }
}

function _cstEnderecoDoLink(codigo) {
    return `${location.origin}${location.pathname}?l=${encodeURIComponent(codigo)}`;
}

// ───── Sem código: criar lista e as listas deste aparelho ─────
// Ninguém precisa de conta (pedido do usuário). A página lembra, neste aparelho, as listas que
// foram criadas ou abertas pelo link da gestão. Quem está logado no sistema neste navegador vê
// todas as listas, com quantas já foram entregues.

function _cstListasLocais() {
    try { return JSON.parse(localStorage.getItem("cestas_listas") || "[]"); } catch { return []; }
}

function _cstLembrarLista(lista) {
    try { localStorage.setItem("cestas_listas", JSON.stringify(cstGuardarListaLocal(_cstListasLocais(), lista))); } catch {}
}

async function _cstAbrirListas() {
    _cstEl("cst-carregando").hidden = true;
    _cstEl("cst-listas").hidden = false;

    _cstEl("cst-nova").onsubmit = async (ev) => {
        ev.preventDefault();
        _cstEl("cst-nova-erro").textContent = "";
        const btn = ev.target.querySelector("button");
        btn.disabled = true;
        try {
            const nova = await _cstPedir("POST", "/cestas/nova", { nome: _cstEl("cst-nova-nome").value });
            _cstLembrarLista(nova);
            location.href = _cstEnderecoDoLink(nova.codigo_gestao);
        } catch (e) {
            btn.disabled = false;
            _cstEl("cst-nova-erro").textContent = e.message;
        }
    };

    let listas = _cstListasLocais(), doSistema = false;
    const token = localStorage.getItem("token");
    if (token) {
        try {
            listas = await _cstPedir("GET", "/cestas/listas", null, token);
            doSistema = true;
        } catch {}
    }
    _cstEl("cst-listas-titulo").textContent = doSistema ? "Todas as listas" : "Listas deste aparelho";
    _cstEl("cst-listas-dica").hidden = doSistema;
    _cstEl("cst-listas-cab").innerHTML = "<tr><th>Lista</th>" + (doSistema ? "<th>Entregues</th>" : "") +
        "<th>Data</th><th>Link do motorista</th><th>Link da gestão</th></tr>";

    const corpo = _cstEl("cst-listas-corpo");
    corpo.innerHTML = listas.length ? listas.map((l) => {
        const dh = cstDataHora(l.criada_em || l.em);
        const linkM = l.codigo_motorista ? _cstEnderecoDoLink(l.codigo_motorista) : "";
        const linkG = _cstEnderecoDoLink(l.codigo_gestao);
        return `<tr><td><b>${_cstEsc(l.nome)}</b></td>` +
            (doSistema ? `<td data-rot="Entregues">${l.entregues} de ${l.total} <span class="cst-mut">${cstPorcentagem(l.entregues, l.total)}</span></td>` : "") +
            `<td data-rot="Data">${_cstEsc(dh.data)}</td>` +
            `<td data-rot="Link do motorista">${linkM ? `<button type="button" class="cst-link" data-copiar="${_cstEsc(linkM)}">Copiar</button>` : "—"}</td>` +
            `<td data-rot="Link da gestão"><a href="${_cstEsc(linkG)}">Abrir</a> · <button type="button" class="cst-link" data-copiar="${_cstEsc(linkG)}">Copiar</button></td></tr>`;
    }).join("") : `<tr><td colspan="5" class="cst-vazio">Nenhuma lista ${doSistema ? "ainda" : "neste aparelho"}.</td></tr>`;
    corpo.onclick = (ev) => {
        const b = ev.target.closest("[data-copiar]");
        if (b) _cstCopiar(b.dataset.copiar);
    };
}

// ───── Início ─────

function _cstIniciar() {
    _cstEl("cst-grade-corpo").addEventListener("click", _cstCliqueGrade);
    _cstEl("cst-painel-fechar").onclick = _cstFecharPainel;
    _cstEl("cst-veu").onclick = _cstFecharPainel;
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !_cstEl("cst-painel").hidden) _cstFecharPainel(); });

    let espera = null;
    _cstEl("cst-busca").addEventListener("input", (ev) => {
        clearTimeout(espera);
        espera = setTimeout(() => { _cstFiltro.busca = ev.target.value; _cstRenderGrade(); }, 150);
    });
    _cstEl("cst-f-situacao").onchange = (ev) => { _cstFiltro.situacao = ev.target.value; _cstFiltros(); _cstRenderGrade(); };
    _cstEl("cst-f-motorista").onchange = (ev) => {
        _cstFiltro.motorista = ev.target.value;
        localStorage.setItem("cestas_f_motorista", ev.target.value);
        _cstFiltros();
        _cstRenderGrade();
    };
    _cstEl("cst-cidades").addEventListener("click", (ev) => {
        const b = ev.target.closest("button[data-cidade]");
        if (b) _cstEscolherCidade(b.dataset.cidade);
    });
    _cstEl("cst-t-filtros").onclick = () => _cstAlternar("ver-filtros", "cst-t-filtros");
    _cstEl("cst-t-mais").onclick = () => _cstAlternar("ver-mais", "cst-t-mais");
    for (const b of _cstEl("cst-abas").querySelectorAll("button")) b.onclick = () => _cstTrocarAba(b.dataset.aba);

    _cstEl("cst-sel-limpar").onclick = () => { _cstSel.clear(); _cstRenderGrade(); _cstSelbar(); };
    _cstEl("cst-sel-endereco").onclick = () => { for (const id of _cstMesmoEnderecoFora()) _cstSel.add(id); _cstRenderGrade(); _cstSelbar(); };
    _cstEl("cst-sel-baixar").onclick = _cstAbrirBaixa;
    _cstEl("cst-sel-excluir").onclick = async () => {
        const ids = [..._cstSel];
        if (!confirm(`Excluir ${_cstPlural(ids.length, "entrega", "entregas")} da lista? Entrega já baixada não é excluída.`)) return;
        try {
            const r = await _cstPedir("POST", _cstLinkLista("/excluir"), { ids });
            _cstSel.clear();
            _cstAviso(`${_cstPlural(r.excluidas, "entrega excluída", "entregas excluídas")}.`);
            await _cstCarregar();
        } catch (e) { _cstAviso(e.message, { erro: true }); }
    };
    _cstEl("cst-relatorio").onclick = _cstRelatorio;
    _cstEl("cst-pdf").onclick = _cstPdf;
    _cstEl("cst-importar").onclick = _cstAbrirImportar;
    _cstEl("cst-motorista-editar").onclick = _cstAbrirMotorista;
    _cstEl("cst-copiar-motorista").onclick = () => _cstCopiar(_cstEnderecoDoLink(_cst.codigo_motorista));
    _cstEl("cst-renomear").onclick = async () => {
        const nome = prompt("Nome da lista:", _cst.nome);
        if (!nome || nome.trim() === _cst.nome) return;
        try { await _cstPedir("POST", _cstLinkLista("/nome"), { nome }); await _cstCarregar(); }
        catch (e) { _cstAviso(e.message, { erro: true }); }
    };

    _cstOffline();
    if (!_cstCodigo) { _cstAbrirListas(); return; }
    _cstEl("cst-fila").addEventListener("click", (ev) => {
        const b = ev.target.closest("button[data-fila]");
        if (!b) return;
        if (b.dataset.fila === "ver") _cstAbrirFila();
        else _cstEnviarFila(true);
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) _cstPulso(); });
    window.addEventListener("online", () => _cstPulso());
    window.addEventListener("offline", () => _cstVivo(false));
    _cstCarregar();
}

if (typeof document !== "undefined" && document.getElementById("cst-lista")) _cstIniciar();

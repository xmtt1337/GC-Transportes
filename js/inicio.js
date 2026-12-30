// ───── TELA INICIAL: RESUMO DO MÊS ─────
// Topo (dev e diretor), Fechamento e Finance veem, abaixo dos atalhos, o último mês fechado do
// Criar Fechamento (as duas quinzenas lá; mês só com a Q1 não aparece): entregues por
// transportadora contra o mês anterior, a parte de cada uma numa pizza e as baixas por dia do
// mês inteiro, com a quantidade ao passar o mouse. Os outros cargos ficam só com os atalhos.
//
// Nada é calculado na abertura: o servidor gera o resumo às 23:59 (modules/inicio) e aqui só
// se lê. O último resumo fica guardado no navegador, por empresa, e aparece na hora; a leitura
// do servidor só troca o que está na tela se for mais novo. Sem resumo, não aparece nada: nem
// "carregando", nem caixa vazia.

const _INI_CARGOS = ["dev", "diretor", "fechamento", "finance"];
const _INI_MESES = ["", "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const _INI_MESES_CURTOS = ["", "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

// Cor de cada transportadora (padrão do usuário). Total Express e Jadlog não estavam no padrão:
// cores que não se confundem com a da Shopee. Desconhecida: cinza.
const _INI_CORES = {
    shopee: "#F97316", loggi: "#12A5E8", anjun: "#22C55E", imile: "#9333EA", jt: "#EF4444",
    totalexpress: "#EAB308", jadlog: "#E11D48",
};
const _INI_COR_OUTRA = "#64748B";

function _iniEsc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const _iniNum = n => Number(n || 0).toLocaleString("pt-BR");
const _iniMes = m => `${_INI_MESES[m.mes] || ""}/${m.ano}`;
const _iniMesCurto = m => `${_INI_MESES_CURTOS[m.mes] || ""}/${m.ano}`;
const _iniDiaMes = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");

function iniCorDa(nome) {
    const k = String(nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
    return _INI_CORES[k] || _INI_COR_OUTRA;
}

/** Porcentagem com 2 casas, sem arredondar pra cima ("72,13%"). */
function _iniPct(parte, total) {
    const v = total > 0 ? Math.floor((parte * 10000) / total) / 100 : 0;
    return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

/** Variação contra o mês anterior, com 1 casa ("+4,1%"). Sem anterior: "—". */
function _iniVariacao(atual, anterior) {
    if (!anterior) return "—";
    const v = Math.round(((atual - anterior) * 1000) / anterior) / 10;
    return `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** "29/12 às 23:59", na hora de Brasília. */
function _iniAtualizado(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d)) return "";
    const p = Object.fromEntries(new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(d).map(x => [x.type, x.value]));
    return `${p.day}/${p.month} às ${p.hour}:${p.minute}`;
}

/** A pizza (conic-gradient) e a legenda com a parte de cada transportadora no mês. */
function _iniPizzaHtml(transportadoras, total) {
    const com = transportadoras.filter(t => t.entregues > 0);
    if (!com.length || !total) return "";
    let acumulado = 0;
    const fatias = com.map(t => {
        const de = (acumulado * 100) / total;
        acumulado += t.entregues;
        const ate = (acumulado * 100) / total;
        return `${iniCorDa(t.nome)} ${de.toFixed(3)}% ${ate.toFixed(3)}%`;
    });
    const legenda = com.map(t => `<li><i style="background:${iniCorDa(t.nome)}"></i><span>${_iniEsc(t.nome)}</span><b>${_iniPct(t.entregues, total)}</b></li>`).join("");
    const rotulo = com.map(t => `${t.nome} ${_iniPct(t.entregues, total)}`).join(", ");
    return `<div class="ini-pizza-bloco">
            <div class="ini-pizza" style="background:conic-gradient(${fatias.join(", ")})" role="img" aria-label="${_iniEsc(rotulo)}"></div>
            <ul class="ini-legenda">${legenda}</ul>
        </div>`;
}

/** As baixas de cada dia do mês; a quantidade aparece ao passar o mouse (CSS, sem esperar). */
function _iniDiasHtml(dias, pico) {
    if (!dias.length) return "";
    const max = Math.max(1, ...dias.map(d => d.baixas || 0));
    const picoDia = pico ? pico.dia : null;
    const colunas = dias.map(d => {
        const alt = d.baixas ? Math.max(2, Math.round((d.baixas * 64) / max)) : 0;
        return `<div class="ini-col${d.dia === picoDia ? " ini-pico-b" : ""}" data-dica="${_iniDiaMes(d.dia)}: ${_iniNum(d.baixas)}"><i style="height:${alt}px"></i></div>`;
    }).join("");
    return `<div class="ini-dias">
            <div class="ini-dias-cab"><span class="ini-rot">Baixas por dia</span>${pico ? `<span class="ini-pico">Pico em ${_iniDiaMes(pico.dia)}: <b>${_iniNum(pico.baixas)}</b></span>` : ""}</div>
            <div class="ini-barras">${colunas}</div>
            <div class="ini-eixo"><span>${_iniDiaMes(dias[0].dia)}</span><span>${_iniDiaMes(dias[dias.length - 1].dia)}</span></div>
        </div>`;
}

/** O HTML do painel, ou "" quando não há o que mostrar. */
function iniPainelHtml(r) {
    if (!r || r.vazio || r.error || !r.mes || !Array.isArray(r.transportadoras) || !r.transportadoras.length) return "";
    const comAnt = !!r.tem_anterior && !!r.anterior;
    const total = r.total ? r.total.entregues : r.transportadoras.reduce((s, t) => s + (t.entregues || 0), 0);

    const linha = (t, cls) => `<tr${cls ? ` class="${cls}"` : ""}>
            <td>${_iniEsc(t.nome)}</td>
            <td>${_iniNum(t.entregues)}</td>
            ${comAnt ? `<td class="ini-m">${_iniNum(t.anterior)}</td><td class="ini-m">${_iniVariacao(t.entregues, t.anterior)}</td>` : ""}
        </tr>`;
    const tabela = `<table class="ini-tab">
        <thead><tr><th>Transportadora</th><th>Entregues</th>${comAnt ? `<th>${_iniEsc(_iniMesCurto(r.anterior))}</th><th>Variação</th>` : ""}</tr></thead>
        <tbody>${r.transportadoras.map(t => linha(t)).join("")}${r.total ? linha({ ...r.total, nome: "Total" }, "ini-total") : ""}</tbody>
    </table>`;
    const pizza = _iniPizzaHtml(r.transportadoras, total);
    const quando = _iniAtualizado(r.gerado_em);

    return `<div class="ini-painel">
        <div class="ini-cab"><b>${_iniEsc(_iniMes(r.mes))}</b>${comAnt ? `<span>comparado com ${_iniEsc(_iniMes(r.anterior))}</span>` : ""}</div>
        <div class="ini-corpo${pizza ? "" : " ini-so-tabela"}">${tabela}${pizza}</div>
        ${_iniDiasHtml(Array.isArray(r.dias) ? r.dias : [], r.pico)}
        ${quando ? `<div class="ini-rod">Atualizado em ${quando}</div>` : ""}
    </div>`;
}

// O token desta aba (core.js): no "Entrar na conta" do dev é o da outra pessoa, que pode ser
// de outra empresa — o resumo guardado é o da empresa dela.
function _iniToken() {
    return typeof token !== "undefined" && token ? token : localStorage.getItem("token");
}

function _iniChave() {
    const empresa = typeof gcEmpresaDoToken === "function" ? gcEmpresaDoToken(_iniToken()) : null;
    return `xm.inicio.${empresa || "principal"}`;
}

function _iniMostrar(r) {
    const el = document.getElementById("home-painel");
    if (el) el.innerHTML = iniPainelHtml(r);
}

/** Chamado pela tela inicial (admin.js) depois de montar os atalhos do cargo. */
function iniCarregar(role) {
    if (!_INI_CARGOS.includes(role) || !document.getElementById("home-painel")) return;
    const chave = _iniChave();
    let guardado = null;
    try { guardado = JSON.parse(localStorage.getItem(chave) || "null"); } catch { guardado = null; }
    if (guardado) _iniMostrar(guardado);

    fetch(`${API}/inicio/resumo`, { headers: { "Authorization": "Bearer " + _iniToken() } })
        .then(res => (res.ok ? res.json() : null))
        .then(r => {
            if (!r || r.error) return;
            if (guardado && guardado.gerado_em === r.gerado_em && guardado.versao === r.versao) return;
            _iniMostrar(r);
            try { localStorage.setItem(chave, JSON.stringify(r)); } catch {}
        })
        .catch(() => {});
}

// ───── TAMANHO FIXO DA TELA INICIAL ─────
// O zoom do navegador não muda o tamanho da tela inicial: ela fica sempre como ficaria com o
// navegador em 150% (pedido do usuário, 30/12/2026). A página não fica sabendo do zoom; a
// medida é a largura da janela (que não muda com o zoom) dividida pela da página (que muda),
// arredondada pro nível de zoom do navegador mais perto. Se não couber, amplia menos.
// No celular (toque) não mexe.
const _INI_TAMANHO = 1.5;
const _INI_NIVEIS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const _INI_LARGURA = 860; // a home-container (820) mais um respiro

/** O zoom do navegador agora (1 = 100%). */
function iniZoomDoNavegador(janela, pagina) {
    if (!janela || !pagina) return 1;
    const z = janela / pagina;
    return _INI_NIVEIS.reduce((m, n) => (Math.abs(n - z) < Math.abs(m - z) ? n : m), 1);
}

/**
 * Quanto ampliar a tela inicial: 150% ÷ zoom de agora. Sem espaço pra tanto, amplia só o que
 * cabe; janela estreita nunca deixa a tela menor que o normal (aí ela se ajeita sozinha).
 */
function iniEscala({ janela, pagina, disponivel }) {
    const alvo = _INI_TAMANHO / iniZoomDoNavegador(janela, pagina);
    const cabe = disponivel > 0 ? disponivel / _INI_LARGURA : alvo;
    return Math.round(Math.min(alvo, Math.max(cabe, 1)) * 1000) / 1000;
}

function iniAjustarTamanho() {
    const home = document.getElementById("tela-home");
    const caixa = home && home.querySelector ? home.querySelector(".home-container") : null;
    if (!caixa) return;
    const toque = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (toque) { caixa.style.zoom = ""; caixa.classList.remove("ini-escala"); return; }
    // A home pode estar escondida (outra tela aberta): a largura vem da área principal.
    const area = home.parentElement;
    const escala = iniEscala({ janela: window.outerWidth, pagina: window.innerWidth, disponivel: area ? area.clientWidth : 0 });
    caixa.classList.add("ini-escala");
    caixa.style.zoom = String(escala);
}

let _iniTamanhoLigado = false;
/** Chamado pela tela inicial (admin.js): ajusta agora e a cada zoom (o zoom dispara resize). */
function iniLigarTamanho() {
    iniAjustarTamanho();
    if (_iniTamanhoLigado || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    _iniTamanhoLigado = true;
    window.addEventListener("resize", iniAjustarTamanho);
}

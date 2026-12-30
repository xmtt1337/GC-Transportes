// ───── TELA INICIAL: RESUMO DO MÊS ─────
// Topo (dev e diretor), Fechamento e Finance veem, abaixo dos atalhos, o último mês fechado do
// Criar Fechamento (as duas quinzenas lá; mês só com a Q1 não aparece): entregues por
// transportadora contra o mês anterior, a parte de cada uma numa rosca (o mouse tira a fatia
// pra fora e mostra o cartão) e as baixas por dia do mês inteiro, com a quantidade ao passar o
// mouse. Os outros cargos ficam só com os atalhos.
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

// A rosca: raio de fora, do furo e quanto a fatia sai pra fora no mouse (viewBox de 100).
const _INI_RAIO = 44;
const _INI_FURO = 32;
const _INI_SAI = 4;

const _iniPonto = (a, raio) => `${(raio * Math.sin(a)).toFixed(2)} ${(-raio * Math.cos(a)).toFixed(2)}`;

/** O desenho de um pedaço da rosca, de a0 a a1 (radianos; 0 = em cima, sentido horário). */
function _iniFatiaD(a0, a1) {
    const R = _INI_RAIO, r = _INI_FURO;
    if (a1 - a0 >= 2 * Math.PI - 1e-9) { // uma transportadora só: o anel inteiro
        return `M0 ${-R}A${R} ${R} 0 1 1 0 ${R}A${R} ${R} 0 1 1 0 ${-R}Z`
            + `M0 ${-r}A${r} ${r} 0 1 0 0 ${r}A${r} ${r} 0 1 0 0 ${-r}Z`;
    }
    const grande = a1 - a0 > Math.PI ? 1 : 0;
    return `M${_iniPonto(a0, R)}A${R} ${R} 0 ${grande} 1 ${_iniPonto(a1, R)}`
        + `L${_iniPonto(a1, r)}A${r} ${r} 0 ${grande} 0 ${_iniPonto(a0, r)}Z`;
}

/**
 * A rosca com a parte de cada transportadora no mês, sem legenda. No furo, o total; o mouse numa
 * fatia a tira pra fora e troca o furo pelos números dela (iniPizzaFoco). A área do mouse é um
 * desenho parado, por baixo; só o colorido sai do lugar (senão a fatia foge do mouse e treme).
 */
function _iniPizzaHtml(transportadoras, total) {
    const com = transportadoras.filter(t => t.entregues > 0);
    if (!com.length || !total) return "";
    const soma = com.reduce((s, t) => s + t.entregues, 0);
    const volta = 2 * Math.PI;
    let acumulado = 0;
    const fatias = com.map(t => {
        const a0 = (acumulado / soma) * volta;
        acumulado += t.entregues;
        const a1 = (acumulado / soma) * volta;
        const meio = (a0 + a1) / 2;
        const varias = com.length > 1;
        const folga = varias ? Math.min(0.035, (a1 - a0) * 0.4) / 2 : 0; // o vão entre as fatias
        const sai = varias ? _INI_SAI : 0;
        const cor = iniCorDa(t.nome);
        const dx = (sai * Math.sin(meio)).toFixed(2), dy = (-sai * Math.cos(meio)).toFixed(2);
        return `<g class="ini-fatia" style="--dx:${dx}px;--dy:${dy}px" data-nome="${_iniEsc(t.nome)}" data-pct="${_iniPct(t.entregues, total)}" data-qtd="${_iniNum(t.entregues)}" data-cor="${cor}" onmouseenter="iniPizzaFoco(this, true)" onmouseleave="iniPizzaFoco(this, false)">`
            + `<path class="ini-fatia-cor" d="${_iniFatiaD(a0 + folga, a1 - folga)}" fill="${cor}"></path>`
            + `<path class="ini-fatia-area" d="${_iniFatiaD(a0, a1)}" fill="transparent"></path></g>`;
    });
    const rotulo = com.map(t => `${t.nome} ${_iniPct(t.entregues, total)}`).join(", ");
    return `<div class="ini-pizza-bloco"><div class="ini-pizza-caixa">
            <svg class="ini-rosca" viewBox="-50 -50 100 100" role="img" aria-label="${_iniEsc(rotulo)}">${fatias.join("")}</svg>
            <div class="ini-pizza-centro">
                <div class="ini-pc-repouso"><span>Total</span><b>${_iniNum(total)}</b><span>entregues</span></div>
                <div class="ini-pc-foco" hidden></div>
            </div>
        </div></div>`;
}

/** Mouse numa fatia: ela sai um pouco pra fora, as outras apagam e o furo mostra a transportadora. */
function iniPizzaFoco(fatia, ligar) {
    const caixa = fatia && fatia.closest ? fatia.closest(".ini-pizza-caixa") : null;
    if (!caixa) return;
    caixa.querySelectorAll(".ini-fatia").forEach(f => f.classList.toggle("ini-foco", !!ligar && f === fatia));
    const rosca = caixa.querySelector(".ini-rosca");
    if (rosca) rosca.classList.toggle("ini-com-foco", !!ligar);
    const repouso = caixa.querySelector(".ini-pc-repouso"), foco = caixa.querySelector(".ini-pc-foco");
    if (!repouso || !foco) return;
    if (ligar) {
        const d = fatia.dataset || {};
        foco.innerHTML = `<span><i style="background:${_iniEsc(d.cor)}"></i>${_iniEsc(d.nome)}</span>`
            + `<b>${_iniEsc(d.pct)}</b><span>${_iniEsc(d.qtd)} entregues</span>`;
    }
    foco.hidden = !ligar;
    repouso.hidden = !!ligar;
}

/**
 * As baixas de cada dia do mês, com o dia da semana embaixo de cada barra; o dia e a quantidade
 * aparecem ao passar o mouse (CSS, sem esperar).
 */
const _INI_ALT_BARRA = 48;
const _INI_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** "Qua" de "2026-11-18" (a data é só o dia: sem fuso no meio). */
function _iniSemana(dia) {
    const [a, m, d] = String(dia || "").split("-").map(Number);
    if (!a || !m || !d) return "";
    return _INI_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
}
const _iniDiaComSemana = d => `${_iniSemana(d)}, ${_iniDiaMes(d)}`;

function _iniDiasHtml(dias, pico) {
    if (!dias.length) return "";
    const max = Math.max(1, ...dias.map(d => d.baixas || 0));
    const picoDia = pico ? pico.dia : null;
    const colunas = dias.map(d => {
        const alt = d.baixas ? Math.max(2, Math.round((d.baixas * _INI_ALT_BARRA) / max)) : 0;
        return `<div class="ini-col${d.dia === picoDia ? " ini-pico-b" : ""}" data-dica="${_iniDiaComSemana(d.dia)}: ${_iniNum(d.baixas)}"><i style="height:${alt}px"></i><span>${_iniSemana(d.dia)}</span></div>`;
    }).join("");
    return `<div class="ini-dias">
            <div class="ini-dias-cab"><span class="ini-rot">Baixas por dia</span>${pico ? `<span class="ini-pico">Pico em ${_iniDiaComSemana(pico.dia)}: <b>${_iniNum(pico.baixas)}</b></span>` : ""}</div>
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

    // O "Atualizado em" fica na linha do mês: uma linha a menos (a tela inteira cabe em 150%).
    return `<div class="ini-painel">
        <div class="ini-cab"><div><b>${_iniEsc(_iniMes(r.mes))}</b>${comAnt ? `<span>comparado com ${_iniEsc(_iniMes(r.anterior))}</span>` : ""}</div>${quando ? `<span class="ini-quando">Atualizado em ${quando}</span>` : ""}</div>
        <div class="ini-corpo${pizza ? "" : " ini-so-tabela"}">${tabela}${pizza}</div>
        ${_iniDiasHtml(Array.isArray(r.dias) ? r.dias : [], r.pico)}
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
    if (!el) return;
    el.innerHTML = iniPainelHtml(r);
    iniAjustarTamanho(); // o painel muda a altura da tela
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
// arredondada pro nível de zoom do navegador mais perto. Se não couber, amplia menos: na
// largura, nunca fica menor que o normal; com o resumo do mês, também cabe na altura, sem
// ficar menor que em 100%. No celular (toque) não mexe.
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
 * cabe. Na largura, nunca deixa a tela menor que o normal (estreita, ela se ajeita sozinha). Na
 * altura (altura = espaço, natural = a tela sem ampliar), cabe inteira, mas não fica menor que
 * ficaria com o navegador em 100%; menos que isso, rola.
 */
function iniEscala({ janela, pagina, disponivel, altura, natural }) {
    const zoom = iniZoomDoNavegador(janela, pagina);
    const alvo = _INI_TAMANHO / zoom;
    const cabeLargura = disponivel > 0 ? disponivel / _INI_LARGURA : alvo;
    const cabeAltura = altura > 0 && natural > 0 ? altura / natural : alvo;
    const escala = Math.min(alvo, Math.max(cabeLargura, 1), Math.max(cabeAltura, 1 / zoom));
    return Math.round(escala * 1000) / 1000;
}

function iniAjustarTamanho() {
    const home = document.getElementById("tela-home");
    const caixa = home && home.querySelector ? home.querySelector(".home-container") : null;
    if (!caixa) return;
    const toque = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (toque) { caixa.style.zoom = ""; caixa.classList.remove("ini-escala"); return; }
    caixa.classList.add("ini-escala");
    // A home pode estar escondida (outra tela aberta): a largura vem da área principal, e a
    // altura fica pra quando ela aparecer (iniLigarTamanho observa).
    const area = home.parentElement;
    let altura = 0, natural = 0;
    if (home.clientHeight > 0 && caixa.querySelector(".ini-painel")) {
        const antes = caixa.style.zoom;
        caixa.style.zoom = "1";
        natural = caixa.getBoundingClientRect().height;
        caixa.style.zoom = antes;
        altura = home.clientHeight - 2;
    }
    const escala = String(iniEscala({ janela: window.outerWidth, pagina: window.innerWidth, disponivel: area ? area.clientWidth : 0, altura, natural }));
    if (caixa.style.zoom !== escala) caixa.style.zoom = escala;
}

let _iniTamanhoLigado = false;
/**
 * Chamado pela tela inicial (admin.js): ajusta agora, a cada zoom (o zoom dispara resize) e
 * quando a tela inicial muda de tamanho ou volta a aparecer.
 */
function iniLigarTamanho() {
    iniAjustarTamanho();
    if (_iniTamanhoLigado || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    _iniTamanhoLigado = true;
    window.addEventListener("resize", iniAjustarTamanho);
    const home = document.getElementById("tela-home");
    if (home && typeof ResizeObserver === "function") {
        let pedido = 0;
        new ResizeObserver(() => {
            if (pedido) return;
            pedido = requestAnimationFrame(() => { pedido = 0; iniAjustarTamanho(); });
        }).observe(home);
    }
}

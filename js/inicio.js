// ───── TELA INICIAL: RESUMO DA QUINZENA ─────
// Topo (dev e diretor), Fechamento e Finance veem, abaixo dos atalhos, a quinzena mais nova do
// Criar Fechamento: entregues por transportadora contra a quinzena anterior, quanto saiu no
// prazo e as baixas por dia com o pico. Os outros cargos ficam só com os atalhos.
//
// Nada é calculado na abertura: o servidor gera o resumo às 23:59 (modules/inicio) e aqui só
// se lê. O último resumo fica guardado no navegador, por empresa, e aparece na hora; a leitura
// do servidor só troca o que está na tela se for mais novo. Sem resumo, não aparece nada: nem
// "carregando", nem caixa vazia.

const _INI_CARGOS = ["dev", "diretor", "fechamento", "finance"];
const _INI_MESES = ["", "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function _iniEsc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const _iniNum = n => Number(n || 0).toLocaleString("pt-BR");
const _iniQz = q => `Q${q.quinzena} ${_INI_MESES[q.mes] || ""}/${q.ano}`;
const _iniDiaMes = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");

function _iniPrazo(p) {
    return p == null ? "—" : `${Number(p).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

/** Variação contra a anterior, com 1 casa ("+4,1%"). Sem anterior: "—". */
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

/** O HTML do painel, ou "" quando não há o que mostrar. */
function iniPainelHtml(r) {
    if (!r || r.vazio || r.error || !r.quinzena || !Array.isArray(r.transportadoras) || !r.transportadoras.length) return "";
    const comAnt = !!r.tem_anterior;
    const titulo = _iniQz(r.quinzena) + (r.completo || !r.ate ? "" : `, até ${_iniDiaMes(r.ate)}`);
    const compara = comAnt && r.anterior
        ? `comparado com a ${_iniQz(r.anterior)}${r.completo ? "" : " no mesmo ponto"}` : "";

    const linha = (t, cls) => `<tr${cls ? ` class="${cls}"` : ""}>
            <td>${_iniEsc(t.nome)}</td>
            <td>${_iniNum(t.entregues)}</td>
            ${comAnt ? `<td class="ini-m">${_iniNum(t.anterior)}</td><td class="ini-m">${_iniVariacao(t.entregues, t.anterior)}</td>` : ""}
            <td>${_iniPrazo(t.prazo)}</td>
        </tr>`;
    const tabela = `<table class="ini-tab">
        <thead><tr><th>Transportadora</th><th>Entregues</th>${comAnt ? `<th>${_iniEsc(_iniQz(r.anterior))}</th><th>Variação</th>` : ""}<th>No prazo</th></tr></thead>
        <tbody>${r.transportadoras.map(t => linha(t)).join("")}${r.total ? linha({ ...r.total, nome: "Total" }, "ini-total") : ""}</tbody>
    </table>`;

    const dias = Array.isArray(r.dias) ? r.dias : [];
    const max = Math.max(1, ...dias.map(d => d.baixas || 0));
    const picoDia = r.pico ? r.pico.dia : null;
    const barras = dias.length ? `<div class="ini-dias">
            <div class="ini-rot">Baixas por dia</div>
            <div class="ini-barras">${dias.map(d => `<div class="ini-b${d.dia === picoDia ? " ini-pico-b" : ""}" style="height:${d.baixas ? Math.max(2, Math.round((d.baixas * 64) / max)) : 0}px" title="${_iniDiaMes(d.dia)}: ${_iniNum(d.baixas)}"></div>`).join("")}</div>
            <div class="ini-eixo"><span>${_iniDiaMes(dias[0].dia)}</span><span>${_iniDiaMes(dias[dias.length - 1].dia)}</span></div>
            ${r.pico ? `<div class="ini-pico">Pico em ${_iniDiaMes(r.pico.dia)}: <b>${_iniNum(r.pico.baixas)}</b></div>` : ""}
        </div>` : "";

    const quando = _iniAtualizado(r.gerado_em);
    return `<div class="ini-painel">
        <div class="ini-cab"><b>${_iniEsc(titulo)}</b>${compara ? `<span>${_iniEsc(compara)}</span>` : ""}</div>
        <div class="ini-corpo${barras ? "" : " ini-so-tabela"}">${tabela}${barras}</div>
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
            if (guardado && guardado.gerado_em === r.gerado_em) return;
            _iniMostrar(r);
            try { localStorage.setItem(chave, JSON.stringify(r)); } catch {}
        })
        .catch(() => {});
}

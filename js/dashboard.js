// ───── DASHBOARD ─────
let _dashBarChart = null;
let _dashPieChart = null;
let _dashCrescChart = null;
let _dashGran     = "quinzena";
let _admGrupos    = [];
let _admAno       = new Date().getFullYear();
let _admSelIdx    = -1;
let _dashReq      = 0;  // descarta resposta de um ano trocado antes do fetch voltar

function _admSelecionarChip(idx) {
    if (idx < 0 || idx >= _admGrupos.length) return;
    _admSelIdx = idx;
    const g    = _admGrupos[idx];
    const prev = _admGrupos[idx - 1] || null;
    const ini  = _admGrupos[0];

    document.querySelectorAll("#dash-pchips .dash-pchip").forEach((el, i) =>
        el.classList.toggle("current", i === idx)
    );

    const gran = _dashGran === "quinzena" ? "Quinzena" : "Mês";
    document.getElementById("dkpi-mes-card").querySelector(".dash-kpi-lbl").textContent =
        "vs " + gran + " Anterior";

    function _applyKpi(cardId, pctElId, subId, pct, subTxt) {
        document.getElementById(cardId).className =
            "dash-kpi-card" + (pct.dir > 0 ? " kpi-up" : pct.dir < 0 ? " kpi-down" : "");
        const el = document.getElementById(pctElId);
        el.className   = "dash-kpi-pct " + pct.cls;
        el.textContent = pct.txt;
        document.getElementById(subId).textContent = subTxt;
    }

    _applyKpi("dkpi-mes-card", "dkpi-vs-mes", "dkpi-vs-mes-sub",
        _pctKpi(g.total, prev ? prev.total : 0),
        prev ? g.label + " vs " + prev.label : "—");

    _applyKpi("dkpi-inicio-card", "dkpi-vs-inicio", "dkpi-vs-inicio-sub",
        _pctKpi(g.total, ini.total),
        g.label !== ini.label ? g.label + " vs " + ini.label : "—");

    document.getElementById("dash-transp-grid").innerHTML = TRANSP_DEF.map(t => {
        const qtd  = g[t.key] || 0;
        const pQtd = prev ? (prev[t.key] || 0) : 0;
        const dlt  = _delta(qtd, pQtd);
        const pctStr = dlt.cls !== "flat" ? dlt.txt.slice(2) : "—";
        const bCls   = dlt.cls === "up" ? "lucro" : dlt.cls === "down" ? "preju" : "estavel";
        return `<div class="dash-tc" style="border-left-color:${t.color}">
            <div class="dash-tc-name" style="color:${t.color}">${t.label}</div>
            <div class="dash-tc-qtd">${qtd.toLocaleString("pt-BR")}</div>
            <div class="dash-tc-sub">pacotes · ${g.label}</div>
            <span class="lbadge ${bCls}">${pctStr}</span>
        </div>`;
    }).join("");

    // Donut chart — mix de transportadoras do período selecionado
    const totPie = TRANSP_DEF.reduce((s, t) => s + (g[t.key] || 0), 0);
    const pieData = TRANSP_DEF.map(t => g[t.key] || 0);
    const pieCanvas = document.getElementById("dash-pie-chart");
    if (_dashPieChart) {
        _dashPieChart.data.datasets[0].data = pieData;
        _dashPieChart.update();
    } else if (pieCanvas) {
        _dashPieChart = new Chart(pieCanvas.getContext("2d"), {
            type: "doughnut",
            data: {
                labels: TRANSP_DEF.map(t => t.label),
                datasets: [{
                    data: pieData,
                    backgroundColor: TRANSP_DEF.map(t => t.bg),
                    borderColor:     TRANSP_DEF.map(t => t.color),
                    borderWidth: 1.5,
                    hoverOffset: 6,
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false, cutout: "68%",
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: ctx => {
                        const pct = totPie ? ((ctx.raw / totPie) * 100).toFixed(1) : "0.0";
                        return `  ${ctx.raw.toLocaleString("pt-BR")} pacotes  (${pct}%)`;
                    }}}
                }
            }
        });
    }
    // Legenda do donut
    const legendEl = document.getElementById("dash-pie-legend");
    if (legendEl) legendEl.innerHTML = TRANSP_DEF.map(t => {
        const qtd = g[t.key] || 0;
        const pct = totPie ? ((qtd / totPie) * 100).toFixed(1) : "0.0";
        return `<div class="dash-pie-leg">
            <div class="dash-pie-dot" style="background:${t.color}"></div>
            <span class="dash-pie-name">${t.label}</span>
            <span class="dash-pie-qty">${qtd.toLocaleString("pt-BR")}</span>
            <span class="dash-pie-pct">${pct}%</span>
        </div>`;
    }).join("");
}

const TRANSP_DEF = [
    { key: "loggi",         valKey: "loggi_v",         label: "Loggi",     color: "#01b4f7", bg: "rgba(1,180,247,0.7)"    },
    { key: "jt",            valKey: "jt_v",            label: "J&T",       color: "#cc4138", bg: "rgba(204,65,56,0.7)"    },
    { key: "imile",         valKey: "imile_v",         label: "iMile",     color: "#6b80ff", bg: "rgba(107,128,255,0.7)"  },
    { key: "anjun",         valKey: "anjun_v",         label: "Anjun",     color: "#009c21", bg: "rgba(0,156,33,0.7)"     },
    { key: "shopee",        valKey: "shopee_v",        label: "Shopee",    color: "#ed4d2d", bg: "rgba(237,77,45,0.7)"    },
    { key: "total_express", valKey: "total_express_v", label: "T.Express", color: "#f59e0b", bg: "rgba(245,158,11,0.7)"   },
    { key: "jadlog",        valKey: "jadlog_v",        label: "JadLog",    color: "#e8340a", bg: "rgba(232,52,10,0.7)"    },
];
const MES_NOMES = ["","Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

function _delta(atual, ant) {
    if (!ant) return { cls: "flat", txt: "—" };
    const diff = atual - ant;
    const pct  = ((diff / ant) * 100).toFixed(1);
    if (diff > 0) return { cls: "up",   txt: "↑ +" + pct + "%" };
    if (diff < 0) return { cls: "down", txt: "↓ "  + pct + "%" };
    return { cls: "flat", txt: "= 0%" };
}

function _pctKpi(atual, ant) {
    if (!ant || ant === 0) return { cls: "flat", txt: "—", dir: 0 };
    const diff = atual - ant;
    const pct  = ((diff / ant) * 100).toFixed(1);
    if (diff > 0) return { cls: "up",   txt: "↑ +" + pct + "%", dir:  1 };
    if (diff < 0) return { cls: "down", txt: "↓ "  + pct + "%", dir: -1 };
    return { cls: "flat", txt: "= 0%", dir: 0 };
}

function _dashPct(p) {
    return (p > 0 ? "+" : p < 0 ? "-" : "") + Math.abs(p).toFixed(2).replace(".", ",") + "%";
}

// Crescimento e tendência: total de cada período em barras, a variação sobre o anterior em cima
// da barra e a reta de tendência (contas em dash-crescimento.js). Segue o "Por quinzena / Por mês".
function _dashDesenharCrescimento(grupos, ano) {
    const canvas = document.getElementById("dash-cresc-chart");
    if (!canvas || typeof dashCrescimento !== "function") return;
    const c = dashCrescimento(grupos, ano, new Date());
    const porQ = _dashGran === "quinzena";
    const unidade = porQ ? "quinzena" : "mês";

    const titulo = document.getElementById("dash-cresc-title");
    if (titulo) titulo.textContent = "Crescimento e tendência por " + unidade;
    const nota = document.getElementById("dash-cresc-nota");
    if (nota) {
        const partes = [];
        if (c.ultima) {
            partes.push(`A reta usa só os períodos que já terminaram e ${c.inclinacao >= 0 ? "sobe" : "desce"} cerca de ${Math.abs(c.inclinacao).toLocaleString("pt-BR")} pacotes por ${unidade}.`);
            partes.push(`${c.ultima} ficou ${Math.abs(c.acima).toLocaleString("pt-BR")} ${c.acima >= 0 ? "acima" : "abaixo"} dela.`);
        } else {
            partes.push("A reta aparece quando houver pelo menos dois períodos terminados.");
        }
        const andamento = c.linhas.filter(l => !l.completo).map(l => l.label);
        if (andamento.length) partes.push(`${andamento.join(", ")}: em andamento (barra mais clara, fora da reta).`);
        nota.textContent = partes.join(" ");
    }

    if (_dashCrescChart) { _dashCrescChart.destroy(); _dashCrescChart = null; }
    const AZUL = "rgba(68,147,248,0.75)", AZUL_CLARO = "rgba(139,148,158,0.22)";
    // Variação em cima de cada barra (some quando a barra fica estreita demais pro texto).
    const rotulos = {
        id: "dashCrescRotulos",
        afterDatasetsDraw(chart) {
            const barras = chart.getDatasetMeta(0);
            if (!barras || !barras.data.length || chart.chartArea.width / barras.data.length < 48) return;
            const reta = chart.getDatasetMeta(1);
            const ctx = chart.ctx;
            ctx.save();
            ctx.font = "600 11px Inter, system-ui, sans-serif";
            ctx.textAlign = "center";
            barras.data.forEach((barra, i) => {
                const l = c.linhas[i];
                if (!l || l.varPct === null) return;
                const ponto = reta && reta.data[i];
                const topo = Math.min(barra.y, ponto && l.tendencia !== null ? ponto.y : Infinity);
                ctx.fillStyle = l.varPct >= 0 ? "#22c55e" : "#ef4444";
                ctx.fillText(_dashPct(l.varPct), barra.x, topo - 7);
            });
            ctx.restore();
        },
    };
    _dashCrescChart = new Chart(canvas.getContext("2d"), {
        type: "bar",
        data: {
            labels: c.linhas.map(l => l.label),
            datasets: [
                {
                    type: "bar", label: porQ ? "Pacotes na quinzena" : "Pacotes no mês", order: 2,
                    data: c.linhas.map(l => l.total),
                    backgroundColor: c.linhas.map(l => (l.completo ? AZUL : AZUL_CLARO)),
                    borderColor: "rgba(68,147,248,0.9)", borderWidth: c.linhas.map(l => (l.completo ? 0 : 1)),
                    borderRadius: 4,
                },
                {
                    type: "line", label: "Tendência (reta)", order: 1,
                    data: c.linhas.map(l => l.tendencia),
                    borderColor: "#c9d1d9", borderWidth: 2, borderDash: [6, 4], pointStyle: "line",
                    pointRadius: 0, pointHoverRadius: 3, tension: 0, spanGaps: false,
                },
            ],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            layout: { padding: { top: 18 } },
            interaction: { mode: "index", intersect: false },
            plugins: {
                legend: { display: true, labels: { color: "#b1bac4", font: { size: 12 }, usePointStyle: true, padding: 16, sort: (a, b) => a.datasetIndex - b.datasetIndex } },
                tooltip: {
                    filter: item => item.raw !== null,
                    callbacks: {
                        title: items => { const l = c.linhas[items[0].dataIndex]; return l.label + (l.completo ? "" : " (em andamento)"); },
                        label: ctx => `  ${ctx.dataset.label}: ${ctx.raw.toLocaleString("pt-BR")}`,
                        afterBody: items => {
                            const l = c.linhas[items[0].dataIndex];
                            return l.varPct === null ? [] : [`  vs ${unidade} anterior: ${_dashPct(l.varPct)}`];
                        },
                    },
                },
            },
            scales: {
                x: { grid: { color: "rgba(139,148,158,0.07)" }, border: { color: "rgba(139,148,158,0.1)" }, ticks: { color: "#b1bac4", font: { size: 11 } } },
                y: { beginAtZero: true, grid: { color: "rgba(139,148,158,0.07)" }, border: { color: "rgba(139,148,158,0.1)" }, ticks: { color: "#8b949e", font: { size: 11 }, callback: v => v.toLocaleString("pt-BR") } },
            },
        },
        plugins: [rotulos],
    });
}

function setDashGran(tipo) {
    _dashGran = tipo;
    document.getElementById("dash-gran-q").classList.toggle("active", tipo === "quinzena");
    document.getElementById("dash-gran-m").classList.toggle("active", tipo === "mes");
    buscarDashboard();
}

function abrirDashboard(event) {
    if (event) event.preventDefault();
    skMostrar(document.getElementById("dash-empty"), "dash");
    document.getElementById("dash-empty").style.display = "";
    document.getElementById("dash-content").style.display = "none";
    mostrarTela("tela-dashboard");
    _iniciarSelectsDash();
    buscarDashboard();
}

// Ano do dashboard (22/12/2026): era sempre o de hoje — em janeiro a tela ficava só com o ano
// novo, sem como voltar pro anterior. Lista até o ano que vem (js/anos.js); mantém a escolha.
function _iniciarSelectsDash() {
    const selAno = document.getElementById("dash-ano");
    if (!selAno) return;
    xmPreencherAnos(selAno, 2, parseInt(selAno.value, 10) || _admAno);
}

function buscarDashboard() {
    const selAno  = document.getElementById("dash-ano");
    const ano     = (selAno && parseInt(selAno.value, 10)) || new Date().getFullYear();
    const empty   = document.getElementById("dash-empty");
    const content = document.getElementById("dash-content");
    skMostrar(empty, "dash");
    empty.style.display = "";
    content.style.display = "none";
    const req = ++_dashReq;

    fetch(`${API}/admin/historico?ano=${ano}`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(dados => {
        if (req !== _dashReq) return; // trocou de ano antes de chegar: resposta de outro ano, ignora
        if (!Array.isArray(dados) || !dados.length) { skFim(empty, `Nenhum dado encontrado em ${ano}.`); return; }
        empty.style.display = "none";
        content.style.display = "";

        // Grupos primeiro — KPIs respeitam a granularidade escolhida
        let grupos;
        if (_dashGran === "quinzena") {
            grupos = dados.map(d => ({
                label:    `${d.quinzena}Q ${MES_NOMES[d.mes].slice(0, 3)}`,
                total:    d.total_entregues || 0,
                mes:      d.mes,
                quinzena: d.quinzena,
                loggi:         d.loggi         ? d.loggi.qtd         : 0,
                jt:            d.jt            ? d.jt.qtd            : 0,
                imile:         d.imile         ? d.imile.qtd         : 0,
                anjun:         d.anjun         ? d.anjun.qtd         : 0,
                shopee:        d.shopee        ? d.shopee.qtd        : 0,
                total_express: d.total_express ? d.total_express.qtd : 0,
                jadlog:        d.jadlog        ? d.jadlog.qtd        : 0,
            }));
        } else {
            const byMes = {};
            dados.forEach(d => {
                if (!byMes[d.mes]) byMes[d.mes] = { label: MES_NOMES[d.mes].slice(0, 3), total: 0, mes: d.mes, quinzena: 0, loggi: 0, jt: 0, imile: 0, anjun: 0, shopee: 0, total_express: 0, jadlog: 0 };
                byMes[d.mes].total         += d.total_entregues || 0;
                byMes[d.mes].loggi         += d.loggi         ? d.loggi.qtd         : 0;
                byMes[d.mes].jt            += d.jt            ? d.jt.qtd            : 0;
                byMes[d.mes].imile         += d.imile         ? d.imile.qtd         : 0;
                byMes[d.mes].anjun         += d.anjun         ? d.anjun.qtd         : 0;
                byMes[d.mes].shopee        += d.shopee        ? d.shopee.qtd        : 0;
                byMes[d.mes].total_express += d.total_express ? d.total_express.qtd : 0;
                byMes[d.mes].jadlog        += d.jadlog        ? d.jadlog.qtd        : 0;
            });
            grupos = Object.keys(byMes).sort((a, b) => Number(a) - Number(b)).map(m => byMes[m]);
        }

        // Store globally for chip selection
        _admGrupos = grupos;
        _admAno    = ano;

        document.getElementById("dash-chart-title").textContent = (_dashGran === "quinzena" ? "Pacotes por Quinzena" : "Pacotes por Mês") + ` · ${ano}`;

        // Chips de período (clicáveis → seleciona período no dashboard)
        document.getElementById("dash-pchips").innerHTML = grupos.map((g, i) =>
            `<div class="dash-pchip" onclick="_admSelecionarChip(${i})">
                <div class="dpc-lbl">${g.label}</div>
                <div class="dpc-val">${g.total.toLocaleString("pt-BR")}</div>
            </div>`
        ).join("");

        const labels = grupos.map(g => g.label);
        const canvas = document.getElementById("dash-bar-chart");
        if (_dashBarChart) { _dashBarChart.destroy(); _dashBarChart = null; }
        if (_dashPieChart) { _dashPieChart.destroy(); _dashPieChart = null; }
        _dashBarChart = new Chart(canvas.getContext("2d"), {
            type: "bar",
            data: {
                labels,
                datasets: TRANSP_DEF.map(t => ({
                    label: t.label,
                    data: grupos.map(g => g[t.key] || 0),
                    backgroundColor: t.bg,
                    borderColor: t.color,
                    borderWidth: 1,
                }))
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: {
                    legend: { display: true, labels: { color: "#b1bac4", font: { size: 12 }, usePointStyle: true, padding: 16 } },
                    tooltip: { callbacks: { label: ctx => {
                        const i   = ctx.dataIndex;
                        const t   = TRANSP_DEF[ctx.datasetIndex];
                        const ant = i > 0 ? (grupos[i - 1][t.key] || 0) : null;
                        const dlt = _delta(ctx.raw, ant);
                        return "  " + ctx.raw.toLocaleString("pt-BR") + " pacotes  " + dlt.txt;
                    }}}
                },
                scales: {
                    x: { grid: { color: "rgba(139,148,158,0.07)" }, border: { color: "rgba(139,148,158,0.1)" }, ticks: { color: "#b1bac4", font: { size: 11 } } },
                    y: { grid: { color: "rgba(139,148,158,0.07)" }, border: { color: "rgba(139,148,158,0.1)" }, ticks: { color: "#8b949e", font: { size: 11 }, callback: v => v.toLocaleString("pt-BR") } }
                }
            }
        });

        _dashDesenharCrescimento(grupos, ano);

        // Selecionar último período nos cards e KPIs
        _admSelecionarChip(grupos.length - 1);
    })
    .catch(() => { if (req === _dashReq) skFim(empty, "Erro ao conectar com o servidor."); });
}

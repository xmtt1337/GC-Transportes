// ───── TELA ADMIN ─────
function abrirAdmin(event) {
    if (event) event.preventDefault();
    _iniciarSelectsAdmin();
    _carregarPlanilhas();
    mostrarTela("tela-admin");
}

function _iniciarSelectsAdmin() {
    xmPreencherAnos(document.getElementById("adm-ano"), 1); // até o ano que vem (js/anos.js)
    document.getElementById("adm-mes").value = new Date().getMonth() + 1;
}

function _carregarPlanilhas() {
    fetch(API + "/admin/planilhas", { headers: { "Authorization": "Bearer " + token } })
    .then(r => r.json())
    .then(rows => {
        const el = document.getElementById("adm-planilhas-list");
        if (!rows.length) {
            el.innerHTML = `<div style="color:#7a8599;font-size:14px">Nenhuma planilha cadastrada.</div>`;
            return;
        }
        const mesNomes = ["", "Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
        el.innerHTML = rows.map(r => {
            const ativo = r.ativo !== false;
            return `
            <div class="admin-list-item" style="${ativo ? '' : 'opacity:0.45'}">
                <div style="min-width:0;flex:1">
                    <strong style="color:${ativo ? '#e2e8f0' : '#8494a9'}">${mesNomes[r.mes]}/${r.ano} — ${r.quinzena}ª Quinzena</strong>
                    ${!ativo ? `<span style="margin-left:8px;font-size:11px;font-weight:700;color:#ef4444;background:rgba(239,68,68,0.1);padding:2px 7px;border-radius:20px">Desativado</span>` : ''}
                    <div class="info">${r.spreadsheet_id}</div>
                </div>
                <div style="display:flex;gap:10px;align-items:center;flex-shrink:0">
                    <div class="gc-toggle ${ativo ? 'gc-toggle--on' : ''}" onclick="_togglePlanilha(${r.id}, ${ativo})" title="${ativo ? 'Desativar' : 'Ativar'}">
                        <div class="gc-toggle__knob"></div>
                    </div>
                    <button class="admin-del-btn" onclick="deletarPlanilha(${r.id})">Remover</button>
                </div>
            </div>`;
        }).join("");
    });
}

function _togglePlanilha(id, atualmenteAtivo) {
    const acao = atualmenteAtivo ? "desativar" : "ativar";
    gcConfirm(`Deseja ${acao} este fechamento?`, () => {
        fetch(`${API}/admin/planilhas/${id}/toggle`, {
            method: "PATCH",
            headers: { "Authorization": "Bearer " + token }
        })
        .then(r => r.json())
        .then(d => {
            if (d.error) return gcAlert(d.error);
            _carregarPlanilhas();
        })
        .catch(() => gcAlert("Erro ao alterar status."));
    }, null, acao.charAt(0).toUpperCase() + acao.slice(1));
}

function adicionarPlanilha() {
    const mes  = document.getElementById("adm-mes").value;
    const ano  = document.getElementById("adm-ano").value;
    const q    = document.getElementById("adm-quinzena").value;
    const url  = document.getElementById("adm-url").value.trim();
    if (!url) { gcAlert("Cole a URL da planilha."); return; }

    fetch(API + "/admin/planilhas", {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ mes: parseInt(mes), ano: parseInt(ano), quinzena: parseInt(q), spreadsheet_url: url })
    })
    .then(r => r.json())
    .then(() => {
        document.getElementById("adm-url").value = "";
        _carregarPlanilhas();
    });
}

function deletarPlanilha(id) {
    gcConfirm("Remover esta planilha?", () => {
        fetch(API + "/admin/planilhas/" + id, {
            method: "DELETE",
            headers: { "Authorization": "Bearer " + token }
        }).then(() => _carregarPlanilhas());
    }, null, "Remover");
}

// ───── LOGOUT ─────
function logout() {
    // Na conta em que o dev entrou (js/entrar-como.js), Sair sai só dela: volta pra conta do
    // dev. Apagar o token dele aqui derrubaria também as outras abas, que seguem na conta dele.
    if (typeof gcEstaComo === "function" && gcEstaComo()) return gcVoltarDaConta();
    localStorage.removeItem("token");
    window.location.href = "login.html";
}

// ───── LINK ATIVO NO SUBMENU ─────
document.querySelectorAll(".submenu a").forEach(link => {
    link.addEventListener("click", function() {
        _abrirCaminhoAte(this);
        document.getElementById("titulo-pagina").innerText = this.innerText;
    });
});

// ───── TELA INICIAL: ATALHOS ─────
// Cada cargo tem os seus: cartões pequenos (ícone e nome) que abrem a tela. São links com o
// data-rota da tela, como os do menu: a rodinha e o Ctrl+clique abrem em outra aba (router.js),
// e o que a empresa não usa (Sistema › Empresas) some daqui também (modulos.js).
// Abaixo deles: o resumo do mês pro topo, Fechamento e Finance (js/inicio.js).
const _HOME_ICONES = {
    calendario: `<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>`,
    bipagem:    `<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/>`,
    barras:     `<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>`,
    pessoas:    `<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`,
    lupa:       `<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>`,
    alerta:     `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>`,
    nota:       `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="m9 15 2 2 4-4"/>`,
    subindo:    `<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>`,
    cartao:     `<rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/>`,
    carro:      `<path d="M3 17h18"/><path d="M5 17l2-6h10l2 6"/><circle cx="7.5" cy="19" r="1.5"/><circle cx="16.5" cy="19" r="1.5"/>`,
};

const _HOME_ATALHOS = {
    meusFechamentos: { icone: "calendario", titulo: "Meus Fechamentos",     rota: "Fechamentos/Meus",          fn: "abrirFechamentos(event)" },
    bipagem:         { icone: "bipagem",    titulo: "Bipagem",              rota: "Operacao/Bipagem",          fn: "abrirBipagens(event)" },
    desempenho:      { icone: "barras",     titulo: "Desempenho",           rota: "Operacao/DesempenhoUsuario", fn: "abrirDesempenhoBip(event)" },
    usuarios:        { icone: "pessoas",    titulo: "Usuários",             rota: "Cadastros/Usuarios",        fn: "abrirAdminUsuariosGC(event)" },
    pedidos:         { icone: "lupa",       titulo: "Histórico de pedidos", rota: "Pedidos/Pesquisar",         fn: "abrirPesquisarPedidos(event)" },
    extravios:       { icone: "alerta",     titulo: "Extravios",            rota: "Extravios/Dashboard",       fn: "abrirExtraviosDash(event)" },
    confNF:          { icone: "nota",       titulo: "Conferência NF",       rota: "Financeiro/ConferenciaNF",  fn: "abrirConfNFs(event)" },
    antecipacoes:    { icone: "subindo",    titulo: "Antecipações",         rota: "Financeiro/Antecipacoes",   fn: "abrirAdminAntecipacoes(event)" },
    pagamentos:      { icone: "cartao",     titulo: "Pagamentos",           rota: "Financeiro/Pagamentos",     fn: "abrirAdminPagamentos(event)" },
    viagens:         { icone: "carro",      titulo: "Viagens",              rota: "Fechamento/Viagens",        fn: "abrirViagensFechamento(event)" },
    videiraDash:     { icone: "barras",     titulo: "Dashboard",            rota: "Videira/Dashboard",         fn: "abrirVideiraDash(event)" },
    videiraPainel:   { icone: "calendario", titulo: "Meu Fechamento",       rota: "Videira/MeuFechamento",     fn: "abrirVideiraPainel(event)" },
};

// Os atalhos de cada cargo, na ordem em que aparecem.
const _HOME_POR_CARGO = {
    entregador:    ["meusFechamentos"],
    admin:         ["bipagem", "desempenho", "usuarios", "pedidos", "extravios"],
    user:          ["bipagem", "usuarios", "pedidos"],
    dev:           ["confNF", "antecipacoes", "pagamentos", "extravios", "viagens"],
    diretor:       ["confNF", "antecipacoes", "pagamentos", "extravios", "viagens"],
    fechamento:    ["confNF", "antecipacoes", "pagamentos", "extravios", "viagens"],
    finance:       ["confNF", "antecipacoes", "pagamentos", "extravios"],
    "ADM Videira": ["videiraDash", "videiraPainel"],
};

/** Os atalhos que este cargo vê, sem os de parte que a empresa não usa. */
function homeAtalhosDoCargo(role) {
    return (_HOME_POR_CARGO[role] || [])
        .map(k => _HOME_ATALHOS[k])
        .filter(a => !(typeof xmModuloBloqueia === "function" && xmModuloBloqueia(a.rota)));
}

function renderHomeActions(role) {
    const container = document.getElementById("home-actions");
    if (!container) return;

    container.innerHTML = homeAtalhosDoCargo(role).map(a => `
        <a href="#" class="ini-atalho" data-rota="${a.rota}" onclick="${a.fn}">
            <svg viewBox="0 0 24 24">${_HOME_ICONES[a.icone]}</svg><span>${a.titulo}</span>
        </a>`).join("");

    if (role === "entregador")  carregarHomeNFStatus();
    if (role === "user")        _carregarHomeUser();
    if (role === "ADM Videira") _carregarHomeVideira();
    if (typeof iniCarregar === "function") iniCarregar(role);
    // Tamanho fixo (como o navegador em 150%), seja qual for o zoom: js/inicio.js.
    if (typeof iniLigarTamanho === "function") iniLigarTamanho();
}

function _carregarHomeUser() {
    const dash = document.getElementById("home-user-dash");
    if (!dash) return;
    const tok = localStorage.getItem("token");
    const mesNomes = ["","Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

    const iconScan = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/></svg>`;
    const iconTarget = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#3a86ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`;
    const iconTrophy = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#eab308" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>`;

    fetch(`${API}/bipagem/meu-desempenho`, { headers: { "Authorization": "Bearer " + tok } })
    .then(r => r.json())
    .then(d => {
        if (d.error) return;

        const bottomHtml = d.pessoaAcima
            ? `<div class="user-desemp-bottom">
                <div class="user-desemp-gap-icon">${iconTarget}</div>
                <div class="user-desemp-gap-text">
                    Faltam <strong>${d.faltam.toLocaleString("pt-BR")}</strong> bipagem${d.faltam !== 1 ? "s" : ""}
                    para ultrapassar <em>${d.pessoaAcima.nome}</em>
                    <span style="color:#7b98b5;font-size:11px"> · ${d.pessoaAcima.total.toLocaleString("pt-BR")} bip.</span>
                </div>
               </div>`
            : `<div class="user-desemp-first">
                <div class="user-desemp-first-icon">${iconTrophy}</div>
                <div class="user-desemp-first-text"><strong>Você está em 1°!</strong> Continue assim.</div>
               </div>`;

        dash.innerHTML = `
            <div class="user-desemp-widget">
                <div class="user-desemp-top">
                    <div class="user-desemp-eyebrow">
                        ${iconScan} Bipagens em ${mesNomes[d.mes]}
                    </div>
                    <div class="user-desemp-count-row">
                        <div class="user-desemp-count">${d.total.toLocaleString("pt-BR")}</div>
                        <div class="user-desemp-pos-block">
                            <div class="user-desemp-pos">${d.posicao}°</div>
                            <div class="user-desemp-pos-sub">de ${d.totalUsuarios} operadores</div>
                        </div>
                    </div>
                </div>
                ${bottomHtml}
            </div>`;
    })
    .catch(() => {});
}

function _carregarHomeVideira() {
    const dash = document.getElementById("home-videira-dash");
    if (!dash) return;
    const tok = localStorage.getItem("token");
    const mesNomes = ["","Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

    fetch(`${API}/videira/planilhas`, { headers: { "Authorization": "Bearer " + tok } })
    .then(r => r.json())
    .then(planilhas => {
        if (!Array.isArray(planilhas) || !planilhas.length) return;
        const ultimo = planilhas[0];

        fetch(`${API}/videira/painel?mes=${ultimo.mes}&ano=${ultimo.ano}&quinzena=${ultimo.quinzena}`, {
            headers: { "Authorization": "Bearer " + tok }
        }).then(r => r.json()).then(data => {
            if (data.error) return;
            const periodoLabel = `${ultimo.quinzena}ª Qz · ${mesNomes[ultimo.mes]} ${ultimo.ano}`;

            dash.innerHTML = `
                <div class="adm-kpi-wrap">
                    <div class="adm-kpi-header">
                        <span class="adm-kpi-dot"></span>
                        <span class="adm-kpi-periodo">Último período: ${periodoLabel}</span>
                    </div>
                    <div class="adm-kpi-row">
                        <div class="adm-kpi-item">
                            <div class="adm-kpi-icon" style="background:rgba(34,197,94,0.12)">
                                <svg viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                            </div>
                            <div>
                                <div class="adm-kpi-num" style="color:#22c55e">${data.valor_total_liquido || "—"}</div>
                                <div class="adm-kpi-lbl">Valor Líquido</div>
                            </div>
                        </div>
                        <div class="adm-kpi-sep"></div>
                        <div class="adm-kpi-item">
                            <div class="adm-kpi-icon" style="background:rgba(58,134,255,0.12)">
                                <svg viewBox="0 0 24 24" fill="none" stroke="#3a86ff" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20.91 8.84L8.56 2.23a1 1 0 0 0-.97 0L2.05 5.11A1 1 0 0 0 2 6v12a1 1 0 0 0 .53.88l6.03 3.26a1 1 0 0 0 .94 0L21 15.34a1 1 0 0 0 .54-.88V9.7a1 1 0 0 0-.63-.86z"/><polyline points="7.9 4.5 12 6.86 16.1 4.5"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                            </div>
                            <div>
                                <div class="adm-kpi-num" style="color:#3a86ff">${data.qtd_pacotes_total ? Number(data.qtd_pacotes_total).toLocaleString("pt-BR") : "—"}</div>
                                <div class="adm-kpi-lbl">Total Pacotes</div>
                            </div>
                        </div>
                        <div class="adm-kpi-sep"></div>
                        <div class="adm-kpi-item">
                            <div class="adm-kpi-icon" style="background:rgba(249,115,22,0.12)">
                                <svg viewBox="0 0 24 24" fill="none" stroke="#f97316" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
                            </div>
                            <div>
                                <div class="adm-kpi-num" style="color:#f97316">${data.qtd_coletas ? Number(data.qtd_coletas).toLocaleString("pt-BR") : "—"}</div>
                                <div class="adm-kpi-lbl">Coletas</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).catch(() => {});
    })
    .catch(() => {});
}

function carregarHomeNFStatus() {
    const widget = document.getElementById("home-nf-status");
    if (!widget) return;
    const tok = localStorage.getItem("token");
    const anoAtual = new Date().getFullYear();

    Promise.all([
        fetch(`${API}/historico?ano=${anoAtual}`, { headers: { "Authorization": "Bearer " + tok } }).then(r => r.json()),
        fetch(`${API}/minhas-notas`,               { headers: { "Authorization": "Bearer " + tok } }).then(r => r.json())
    ]).then(([historico, nfs]) => {
        if (!Array.isArray(historico) || !historico.length) return;
        const nfMap = {};
        (nfs || []).forEach(nf => { nfMap[`${nf.mes}_${nf.ano}_${nf.quinzena}`] = nf; });
        const periodos  = historico.filter(d => (d.total_receber_num || 0) > 0 && !d.ignora_nf);
        const pendentes = periodos.filter(d => !nfMap[`${d.mes}_${anoAtual}_${d.quinzena}`]).length;

        if (pendentes === 0) {
            widget.innerHTML = `
                <div class="home-nf-widget ok">
                    <div class="home-nf-widget-icon ok">
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    </div>
                    <div style="flex:1;min-width:0">
                        <div style="font-size:14px;font-weight:600;color:#22c55e">Notas Fiscais em dia</div>
                        <div style="font-size:12px;color:#8494a9;margin-top:2px">Todos os períodos enviados</div>
                    </div>
                    <div style="font-size:11px;font-weight:700;color:#22c55e;white-space:nowrap">✓ OK</div>
                </div>`;
        } else {
            widget.innerHTML = `
                <div class="home-nf-widget pendente" onclick="abrirMinhasNFs()">
                    <div class="home-nf-widget-icon pendente">
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fb923c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                    </div>
                    <div style="flex:1;min-width:0">
                        <div style="font-size:14px;font-weight:600;color:#fb923c">${pendentes} ${pendentes === 1 ? "nota pendente" : "notas pendentes"}</div>
                        <div style="font-size:12px;color:#8494a9;margin-top:2px">Clique para ver os períodos em aberto</div>
                    </div>
                    <div style="font-size:12px;font-weight:700;color:#fb923c;white-space:nowrap">Ver →</div>
                </div>`;
        }
    }).catch(() => {});
}

// ───── ADMIN FECHAMENTOS ─────
let _admFMes = new Date().getMonth() + 1;
let _admFAno = new Date().getFullYear();
let _admFQuinzena = null;
let _admFEntregador = "";
let _admEntregadoresLista = [];
let _admNomeParaId = {}; // mapa nome → username

function moedaJS(n) {
    return "R$ " + (n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function abrirAdminFechamentos(event) {
    event.preventDefault();
    _admFQuinzena = null;
    _admFEntregador = "";
    _admEntregadoresLista = [];
    // resposta ainda pendente não pode pintar a tela sem quinzena escolhida
    _admFListaReqId++; _admPainelReqId++;
    document.getElementById("adm-btn-1q").classList.remove("active");
    document.getElementById("adm-btn-2q").classList.remove("active");
    document.getElementById("adm-fech-empty").innerText = "Selecione o mês, ano e quinzena e clique em Buscar.";
    document.getElementById("adm-fech-empty").style.display = "";
    document.getElementById("adm-ent-section").style.display = "none";
    document.getElementById("adm-fech-data").style.display = "none";
    _iniciarSelectsAdmFech();
    mostrarTela("tela-admin-fechamentos");
}

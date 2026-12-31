// ───── O QUE A EMPRESA USA (menus) ─────
// O dono do sistema liga e desliga partes do sistema por empresa (Sistema › Empresas, aba
// "O que usa"); o /perfil devolve o resultado em `modulos` ({ chave: true/false }). Aqui o
// que está desligado some do menu — e grupo que ficou vazio some junto, com o título — e o
// endereço direto de uma tela desligada não abre. Por enquanto é só o menu: o servidor ainda
// não barra as rotas (PLANO.md do backend).
//
// Cada parte do sistema: os começos de rota dela (data-rota dos links do menu) e, pras
// transportadoras, os grupos inteiros do menu (Operação e Torre).

const _XM_MODULOS_REGRAS = {
    shopee: {
        rotas: ["Shopee/", "TorreControle/Shopee/", "TorreControle/NaRua/Shopee", "Conferencia/Shopee",
                "Conferencias/Alimentar", "CriarAT", "PODShopee/", "SPX/", "ConsultaNFs"],
        grupos: ["grupo-op-shopee", "grupo-torre-shopee"],
    },
    loggi: {
        rotas: ["Conferencias/Loggi", "TorreControle/NaRua/Loggi", "TorreControle/Loggi/"],
        grupos: ["grupo-op-loggi", "grupo-torre-loggi"],
    },
    anjun: {
        rotas: ["Conferencias/Anjun", "TorreControle/NaRua/Anjun", "TorreControle/Anjun/"],
        grupos: ["grupo-op-anjun", "grupo-torre-anjun"],
    },
    imile: {
        rotas: ["Conferencias/Imile", "TorreControle/NaRua/Imile", "TorreControle/Imile/"],
        grupos: ["grupo-op-imile", "grupo-torre-imile"],
    },
    total_express: {
        rotas: ["Conferencias/TotalExpress", "TorreControle/NaRua/TotalExpress", "TorreControle/TotalExpress/", "Baixas/TotalExpress"],
        grupos: ["grupo-op-total_express", "grupo-torre-total_express"],
    },
    jadlog:             { rotas: ["Jadlog/"], grupos: ["grupo-op-jadlog"] },
    planejamento:       { rotas: ["Planejamento/"] },
    transferencias:     { rotas: ["Transferencias/", "TorreControle/Transferencias"] },
    devolucoes:         { rotas: ["Operacao/Devolucoes", "Devolucoes/", "DevolucoesMotorista/"] },
    custodia:           { rotas: ["Custodia/"] },
    // Sem tela própria: é o programa XM - OnHold + um item em Macros, que o servidor já tira
    // da lista (e recusa o envio) quando a empresa não usa.
    onhold:             { rotas: [] },
    ativos:             { rotas: ["Ativos/"] },
    extravios:          { rotas: ["Extravios/", "TorreControle/Shopee/Extravios", "TorreControle/Loggi/Extravios",
                                  "TorreControle/Anjun/Extravios", "TorreControle/Imile/Extravios",
                                  "TorreControle/TotalExpress/Extravios", "Fechamento/Extravios"] },
    tickets_pnr:        { rotas: ["tickets_pnr/"], grupos: ["submenu-tickets-pnr", "submenu-ent-tickets"] },
    fechamento:         { rotas: ["Fechamento/", "Fechamentos/Meus", "Fechamentos/Dashboard", "Videira/",
                                  "Financeiro/Pagamentos", "Pagamentos/Repasse"] },
    viagens:            { rotas: ["Operacao/Viagens", "Fechamento/Viagens"] },
    antecipacoes:       { rotas: ["Financeiro/Antecipacoes", "Adiantamentos/"] },
    notas_entregadores: { rotas: ["Financeiro/NotasFiscais", "Financeiro/ConferenciaNF", "Fechamentos/NotasFiscais"] },
    fiscal:             { rotas: ["Fiscal/", "Financeiro/Faturas"] },
};

let _xmModulos = null; // o que veio do /perfil; null = tudo aparece

/**
 * A rota começa por este começo? "Fechamento/" pega "Fechamento/Resumo" (e não "Fechamentos/...");
 * "Operacao/Devolucoes" pega "Operacao/DevolucoesReceber" e as outras telas de devolução.
 */
function _xmRotaComeca(rota, comeco) {
    return rota.startsWith(comeco);
}

/** As partes desligadas desta empresa (lista de chaves). Sem resposta do servidor: nenhuma. */
function xmModulosDesligados(modulos) {
    if (!modulos || typeof modulos !== "object") return [];
    return Object.keys(_XM_MODULOS_REGRAS).filter(chave => modulos[chave] === false);
}

/** A rota (nome interno, como no data-rota) é de uma parte desligada? Devolve a chave, ou null. */
function xmModuloDaRota(rota, modulos) {
    const r = String(rota || "").replace(/^\/+|\/+$/g, "");
    if (!r) return null;
    for (const chave of xmModulosDesligados(modulos)) {
        if (_XM_MODULOS_REGRAS[chave].rotas.some(c => _xmRotaComeca(r, c))) return chave;
    }
    return null;
}

/** Pro router: a tela desta rota está desligada pra esta empresa? */
function xmModuloBloqueia(rota) {
    return xmModuloDaRota(rota, _xmModulos) !== null;
}

// Título de grupo: o <li> logo antes de uma lista (.menu-item, .subgroup-header, .subgroup-header-2).
function _xmTituloDe(ul) {
    const antes = ul.previousElementSibling;
    return antes && antes.tagName === "LI" ? antes : null;
}

// A lista ficou sem nada à vista? Conta o que o cargo também já escondeu (style display none),
// pra o grupo não sobrar só com o título.
function _xmListaVazia(ul) {
    for (const filho of ul.children) {
        if (filho.tagName === "UL") continue; // vale pelo título dele
        if (filho.classList.contains("xm-sem-modulo")) continue;
        if (filho.style && filho.style.display === "none") continue;
        const lista = filho.nextElementSibling;
        const ehTitulo = lista && lista.tagName === "UL" && (filho.classList.contains("subgroup-header") || filho.classList.contains("subgroup-header-2"));
        if (ehTitulo && lista.classList.contains("xm-sem-modulo")) continue;
        return false;
    }
    return true;
}

/**
 * Esconde do menu o que esta empresa não usa. Chamado pelo core.js depois de montar o menu do
 * cargo, com o `modulos` do /perfil.
 */
function xmModulosAplicar(modulos) {
    _xmModulos = modulos && typeof modulos === "object" ? modulos : null;
    const sidebar = document.getElementById("sidebar");
    if (!sidebar) return;
    const desligados = xmModulosDesligados(_xmModulos);
    if (!desligados.length) return;

    // Os atalhos da tela inicial (admin.js) já existem quando isto roda: somem do mesmo jeito.
    const atalhos = document.getElementById("home-actions");
    if (atalhos) atalhos.querySelectorAll("a[data-rota]").forEach(a => {
        if (xmModuloDaRota(a.getAttribute("data-rota"), _xmModulos)) a.classList.add("xm-sem-modulo");
    });

    for (const chave of desligados) {
        for (const id of _XM_MODULOS_REGRAS[chave].grupos || []) {
            const ul = document.getElementById(id);
            if (ul) ul.querySelectorAll("li").forEach(li => li.classList.add("xm-sem-modulo"));
        }
    }
    sidebar.querySelectorAll("a[data-rota]").forEach(a => {
        if (!xmModuloDaRota(a.getAttribute("data-rota"), _xmModulos)) return;
        const li = a.closest("li");
        if (li) li.classList.add("xm-sem-modulo");
    });
    // De dentro pra fora (ordem do documento ao contrário): grupo vazio some com o título.
    const listas = [...sidebar.querySelectorAll("ul.submenu, ul.sub-submenu, ul.sub-sub-submenu")].reverse();
    for (const ul of listas) {
        if (!_xmListaVazia(ul)) continue;
        ul.classList.add("xm-sem-modulo");
        const titulo = _xmTituloDe(ul);
        if (titulo) titulo.classList.add("xm-sem-modulo");
    }
}

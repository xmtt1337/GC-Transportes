// ───── DASHBOARD: CRESCIMENTO E TENDÊNCIA ─────
// Fechamento › Dashboard (16/12/2026): barras com o total de cada período (quinzena ou mês), a
// variação sobre o período anterior e a reta de tendência (mínimos quadrados).
//
// A reta usa só os períodos que já terminaram: o que está em andamento tem meia quinzena (ou meio
// mês) e puxaria a reta pra baixo. Ele aparece mais claro e sem variação.
//
// Funções puras (sem DOM): o desenho fica no dashboard.js.

function _dcCorta(x) { return Math.trunc(x * 10000) / 100; }

/** Posição do período no ano: quinzena = (mês-1)*2 + quinzena; mês (quinzena 0) = mês. */
function _dcPosicao(g) {
    const q = Number(g.quinzena) || 0;
    return q ? (Number(g.mes) - 1) * 2 + q : Number(g.mes);
}

/** O período já terminou? Quinzena 1 vai até o dia 15; a 2 e o mês, até o último dia do mês. */
function _dcTerminou(ano, g, hoje) {
    const mes = Number(g.mes), q = Number(g.quinzena) || 0;
    const fim = q === 1 ? new Date(ano, mes - 1, 15) : new Date(ano, mes, 0);
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    return dia > fim;
}

/**
 * @param {Array<{label, total, mes, quinzena}>} grupos em ordem (quinzena 0 = agrupado por mês)
 * @param {number} ano
 * @param {Date} hoje
 * @return {{linhas: Array<{label, total, completo, varPct, tendencia}>, inclinacao: number,
 *   ultima: ?string, acima: ?number}} varPct = % sobre o anterior (2 casas, cortando o resto);
 *   inclinacao = pacotes a mais por período, pela reta; acima = último período que terminou
 *   menos a reta nele (negativo = abaixo)
 */
function dashCrescimento(grupos, ano, hoje) {
    const linhas = (grupos || []).map(g => ({
        label: g.label,
        total: Number(g.total) || 0,
        completo: _dcTerminou(ano, g, hoje),
        posicao: _dcPosicao(g),
        varPct: null,
        tendencia: null,
    }));
    linhas.forEach((l, i) => {
        const ant = linhas[i - 1];
        if (ant && l.completo && ant.total > 0) l.varPct = _dcCorta((l.total - ant.total) / ant.total);
    });
    const cheios = linhas.filter(l => l.completo);
    let inclinacao = 0, ultima = null, acima = null;
    if (cheios.length >= 2) {
        const n = cheios.length;
        const mx = cheios.reduce((s, l) => s + l.posicao, 0) / n;
        const my = cheios.reduce((s, l) => s + l.total, 0) / n;
        let sxy = 0, sxx = 0;
        cheios.forEach(l => { sxy += (l.posicao - mx) * (l.total - my); sxx += (l.posicao - mx) * (l.posicao - mx); });
        inclinacao = sxx ? sxy / sxx : 0;
        cheios.forEach(l => { l.tendencia = Math.round(my + inclinacao * (l.posicao - mx)); });
        const u = cheios[n - 1];
        ultima = u.label;
        acima = u.total - u.tendencia;
    }
    return {
        linhas: linhas.map(l => ({ label: l.label, total: l.total, completo: l.completo, varPct: l.varPct, tendencia: l.tendencia })),
        inclinacao: Math.round(inclinacao),
        ultima,
        acima,
    };
}

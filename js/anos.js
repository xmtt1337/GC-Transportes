// ───── ANOS DAS LISTAS DE PERÍODO (22/12/2026) ─────
// Toda lista de ano (e de quinzena) vai sempre até o ANO QUE VEM: em 2026 aparece 2027; virando
// 2027, aparece 2028 sozinho — nada chumbado. O ano escolhido entra na lista mesmo fora da faixa
// (quinzena aberta por link, de 3 anos atrás): o seletor nunca mostra um ano e a tela outro.
// Sem dependência de nada: os testes carregam este arquivo junto com o da tela.

/**
 * Anos de (ano atual − atras) até (ano atual + 1), do mais antigo pro mais novo.
 * @param {number} atras    quantos anos pra trás (cada tela tem o seu)
 * @param {number} [escolhido]  entra na lista se estiver fora da faixa
 * @param {Date} [hoje]
 * @return {number[]}
 */
function xmAnosDaLista(atras, escolhido, hoje) {
    const atual = (hoje || new Date()).getFullYear();
    const anos = [];
    for (let a = atual - (Number(atras) || 0); a <= atual + 1; a++) anos.push(a);
    const e = parseInt(escolhido, 10);
    if (e > 1999 && e < 3000 && !anos.includes(e)) { anos.push(e); anos.sort((x, y) => x - y); }
    return anos;
}

/** <option> de cada ano, pronto pra um template; marca o escolhido (sem escolhido, o ano atual). */
function xmAnosOptions(atras, escolhido, hoje) {
    const sel = parseInt(escolhido, 10) || (hoje || new Date()).getFullYear();
    return xmAnosDaLista(atras, sel, hoje)
        .map(a => `<option value="${a}"${a === sel ? " selected" : ""}>${a}</option>`).join("");
}

/** Preenche um <select> de ano (o mesmo de xmAnosOptions). Sem o select na página, não faz nada. */
function xmPreencherAnos(sel, atras, escolhido, hoje) {
    if (!sel) return;
    sel.innerHTML = xmAnosOptions(atras, escolhido, hoje);
}

const _XM_MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

/** Rótulo curto da quinzena, sempre com o ano: (12, 2026, 2) → "Q2 Dez/2026". */
function xmQuinzenaRotulo(mes, ano, quinzena) {
    const m = _XM_MESES_CURTOS[(parseInt(mes, 10) || 1) - 1];
    return `Q${parseInt(quinzena, 10) === 1 ? 1 : 2} ${m}/${ano}`;
}

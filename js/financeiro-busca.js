// ───── FINANCEIRO: BUSCA POR ENTREGADOR E DATA DO ANEXO DA NF ─────
//
// Conferência NF, Antecipações e Pagamentos. A busca é só na tela: filtra a lista que já
// veio do servidor, sem buscar de novo. Quem procura digita do jeito que lembra (primeiro
// nome, sobrenome, a cidade sem cedilha), então cada palavra digitada tem que aparecer no
// nome, em qualquer ordem, sem olhar acento nem maiúscula. O texto fica na caixa ao trocar
// de quinzena, pra acompanhar o mesmo entregador de um período pro outro.

function _finChave(v) {
    return String(v || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * @param {Array<object>} lista linhas da tela
 * @param {string} termo o que foi digitado na busca
 * @param {Function} nomeDe (linha) → nome do entregador
 * @return {Array<object>} só as linhas cujo nome tem todas as palavras
 */
function finFiltrarPorEntregador(lista, termo, nomeDe) {
    const palavras = _finChave(termo).split(/\s+/).filter(Boolean);
    if (!palavras.length) return (lista || []).slice();
    return (lista || []).filter(l => {
        const alvo = _finChave(nomeDe(l));
        return palavras.every(p => alvo.includes(p));
    });
}

/** Texto da caixa de busca (vazio se a caixa não existir). */
function finTermoBusca(id) {
    const el = typeof document !== "undefined" ? document.getElementById(id) : null;
    return el ? el.value : "";
}

/**
 * Data e hora em que a nota foi anexada, no horário de quem olha.
 * @param {?string} iso anexada_em da nota (ISO)
 * @return {?{data: string, hora: string}}
 */
function finAnexadaEm(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    const p = (n) => String(n).padStart(2, "0");
    return {
        data: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`,
        hora: `${p(d.getHours())}:${p(d.getMinutes())}`,
    };
}

/** Célula "Anexada em": data, com a hora mais apagada ao lado; sem nota, traço. */
function finAnexadaEmHtml(iso) {
    const a = finAnexadaEm(iso);
    return a
        ? `<span class="fin-anexada">${a.data}<span class="fin-anexada-hora">${a.hora}</span></span>`
        : `<span class="pag-sem-cad">—</span>`;
}

/** Linha única da tabela quando o filtro não deixa ninguém. */
function finLinhaSemResultado(colunas, texto) {
    return `<tr><td colspan="${colunas}" class="fin-sem-resultado">${texto || "Nenhum entregador encontrado com esse nome."}</td></tr>`;
}

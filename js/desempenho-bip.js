function abrirDesempenhoBip(event) {
    if (event) event.preventDefault();
    mostrarTela('tela-desempenho-bip');
    document.getElementById('titulo-pagina').innerText = 'Desempenho';
    _desempInicializarAnos();
    _desempPintarTipo();
    _desempCarregar();
}

function _desempInicializarAnos() {
    const sel = document.getElementById('desemp-ano');
    if (sel.options.length > 1) return;
    const ano = new Date().getFullYear();
    // Do ano que vem pra trás (js/anos.js): virando o ano, o novo aparece sozinho.
    sel.innerHTML = '<option value="">Todos os anos</option>'
        + xmAnosDaLista(3).reverse().map(a => `<option value="${a}"${a === ano ? ' selected' : ''}>${a}</option>`).join("");
    // Pré-seleciona mês atual
    document.getElementById('desemp-mes').value = String(new Date().getMonth() + 1);
}

// Três fontes, cada uma com o seu ranking: as bipagens de Operação > Bipagens e o
// recebimento e as conferências da Shopee. Uma por vez, escolhida nas abas — somar
// ou empilhar escondia quem passou o dia no recebimento.
const _DESEMP_FONTES = {
    bipagens:    { chave: 'bipagens',    titulo: 'Operação · Bipagens',   cor: null,      unidade: 'bipagens' },
    recebimento: { chave: 'recebimento', titulo: 'Recebimento · Shopee',  cor: '#F97316', unidade: 'recebidos' },
    conferencia: { chave: 'conferencia', titulo: 'Conferências · Shopee', cor: '#F97316', unidade: 'conferidos' },
};
let _desempTipo = 'bipagens';
let _desempDados = null;     // última resposta: trocar de aba não precisa ir ao servidor
let _desempPeriodo = '';

const _DESEMP_POLOS = { cacador: 'Caçador', videira: 'Videira', joacaba: 'Joaçaba' };

function _desempEscolherTipo(tipo) {
    if (!_DESEMP_FONTES[tipo]) return;
    _desempTipo = tipo;
    _desempPintarTipo();
    if (_desempDados) _desempRenderizar(_desempDados, _desempPeriodo);
}

// Aba ativa e filtro de transportadora: ele só faz sentido nas bipagens da Operação
// (recebimento e conferência são sempre Shopee).
function _desempPintarTipo() {
    document.querySelectorAll('#desemp-tipos .filtro-tab').forEach(b =>
        b.classList.toggle('active', b.dataset.tipo === _desempTipo));
    const transp = document.getElementById('desemp-transp');
    if (transp) transp.style.display = _desempTipo === 'bipagens' ? '' : 'none';
}

// Polo da consulta: só dev escolhe (o seletor só aparece pra ele). Vazio na primeira
// abertura = o servidor usa o polo do próprio dev, e a resposta preenche o seletor.
function _desempPoloParam(selId) {
    const role = window._gcUser && window._gcUser.role;
    const sel = document.getElementById(selId);
    if (!sel || (role !== 'dev' && role !== 'diretor')) return '';
    sel.style.display = '';
    return sel.dataset.escolhido ? sel.value : '';
}

function _desempPoloRefletir(selId, polo) {
    const sel = document.getElementById(selId);
    if (!sel || sel.style.display === 'none') return;
    sel.value = polo || 'todos';
    sel.dataset.escolhido = '1';
}

function _desempPoloRotulo(polo) {
    return polo ? _DESEMP_POLOS[polo] || polo : 'Todos os polos';
}

async function _desempCarregar() {
    const mes = document.getElementById('desemp-mes').value;
    const ano = document.getElementById('desemp-ano').value;
    const emptyEl   = document.getElementById('desemp-empty');
    const contentEl = document.getElementById('desemp-content');

    skMostrar(emptyEl);
    emptyEl.style.display = '';
    contentEl.style.display = 'none';
    _desempDados = null;

    const transp = document.getElementById('desemp-transp').value;
    const transpNomeFiltro = { todas:'Todas', loggi:'Loggi', anjun:'Anjun', jt:'J&T', imile:'Imile', shopee:'Shopee' };

    try {
        const params = new URLSearchParams();
        if (mes && ano) { params.set('mes', mes); params.set('ano', ano); }
        if (transp && transp !== 'todas') params.set('transportadora', transp);
        const polo = _desempPoloParam('desemp-polo');
        if (polo) params.set('polo', polo);
        const url  = API + '/bipagem/desempenho' + (params.toString() ? '?' + params.toString() : '');
        const res  = await fetch(url, { headers: { 'Authorization': 'Bearer ' + token } });
        const data = await res.json();
        // Sem polo cadastrado o servidor não mostra nada: pergunta e recarrega.
        if (data.polo_pendente) {
            skFim(emptyEl, 'Escolha o seu polo para ver o desempenho.');
            gcPoloInvalidar(); gcPoloGarantir(() => _desempCarregar());
            return;
        }
        if (!res.ok) throw new Error(data.error);
        _desempPoloRefletir('desemp-polo', data.polo);

        const meses = ['','Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
        const periodoMes   = mes && ano ? `${meses[parseInt(mes)]} ${ano}` : 'Todos os meses';
        const periodoTransp = transp !== 'todas' ? ` · ${transpNomeFiltro[transp]}` : '';
        _desempPeriodo = `${_desempPoloRotulo(data.polo)} · ${periodoMes}${periodoTransp}`;
        _desempDados = data;
        _desempRenderizar(data, _desempPeriodo);
    } catch (err) {
        skFim(emptyEl, 'Erro: ' + err.message);
    }
}

function _desempRenderizar(data, periodo) {
    const emptyEl   = document.getElementById('desemp-empty');
    const contentEl = document.getElementById('desemp-content');
    const rankEl    = document.getElementById('desemp-ranking');
    const fonte     = _DESEMP_FONTES[_desempTipo];
    const rows      = data[fonte.chave] || [];

    if (!rows.length) {
        contentEl.style.display = 'none';
        emptyEl.style.display = '';
        skFim(emptyEl, `Nenhum registro de ${fonte.titulo.toLowerCase()} em ${periodo}.`);
        return;
    }
    rankEl.innerHTML = `<div class="desemp-secao">${_desempSecao(rows, fonte, periodo)}</div>`;
    emptyEl.style.display = 'none';
    contentEl.style.display = '';
    if (typeof gcAplicarFotos === 'function') gcAplicarFotos(rankEl);
}

function _desempSecao(rows, fonte, periodo) {
    const maximo = rows[0].total;
    const cores  = { loggi:'#12A5E8', anjun:'#22C55E', jt:'#EF4444', imile:'#9333EA', shopee:'#F97316' };
    const nomes  = { loggi:'Loggi', anjun:'Anjun', jt:'J&T', imile:'Imile', shopee:'Shopee' };
    const transp = ['loggi','anjun','jt','imile','shopee'];
    const posMedal   = ['🥇','🥈','🥉'];
    const posAccent  = ['#eab308','#8b949e','#b45309'];
    const posBg      = ['rgba(234,179,8,0.09)','rgba(139,148,158,0.07)','rgba(180,83,9,0.08)','rgba(139,148,158,0.03)'];
    const totalGeral = rows.reduce((s, u) => s + u.total, 0);
    const transpFiltro = document.getElementById('desemp-transp').value;
    // Recebimento e conferência são só Shopee: a quebra por transportadora não diz nada lá.
    const comQuebra = fonte.chave === 'bipagens';

    return `
        <div class="rank-summary">${fonte.cor ? `<span class="desemp-secao-dot" style="background:${fonte.cor}"></span>` : ''}${fonte.titulo} · ${periodo} · ${totalGeral.toLocaleString('pt-BR')} ${fonte.unidade} · ${rows.length} operador${rows.length !== 1 ? 'es' : ''}</div>
        ${rows.map((u, i) => {
            const pct      = maximo > 0 ? (u.total / maximo * 100).toFixed(1) : 0;
            const pctTotal = totalGeral > 0 ? (u.total / totalGeral * 100).toFixed(0) : 0;
            const accent   = posAccent[i] || 'rgba(255,255,255,0.08)';
            const rkBg     = posBg[Math.min(i, 3)];
            const posEl    = i < 3
                ? `<div class="rank-pos">${posMedal[i]}</div>`
                : `<div class="rank-pos"><span class="rank-pos-num">${i+1}º</span></div>`;

            const carriers = !comQuebra ? '' : transp
                .filter(t => u[t] > 0 && (transpFiltro === 'todas' || transpFiltro === t))
                .map(t => {
                    const barPct = u.total > 0 ? (u[t] / u.total * 100).toFixed(1) : 0;
                    return `<div class="rank-carrier">
                        <span class="rank-c-dot" style="background:${cores[t]}"></span>
                        <span class="rank-c-name">${nomes[t]}</span>
                        <div class="rank-c-track"><div class="rank-c-fill" style="width:${barPct}%;background:${cores[t]}"></div></div>
                        <span class="rank-c-val" style="color:${cores[t]}">${u[t].toLocaleString('pt-BR')}</span>
                    </div>`;
                }).join('');

            const partes = (u.usuario_nome || '').trim().split(/\s+/);
            const ini = partes.length > 1 ? partes[0][0] + partes[partes.length-1][0] : (partes[0]||'?').slice(0,2);

            return `
            <div class="rank-card" style="--rk-accent:${accent};--rk-bg:${rkBg}">
                <div class="rank-head">
                    ${posEl}
                    <div class="rank-avatar" data-foto-nome="${_gcEsc(u.usuario_nome || '')}">${_gcEsc(ini.toUpperCase())}</div>
                    <div class="rank-info">
                        <div class="rank-name">${_gcEsc(u.usuario_nome)}</div>
                        <div class="rank-pct-lbl">${pctTotal}% do total · ${u.total.toLocaleString('pt-BR')} de ${totalGeral.toLocaleString('pt-BR')}</div>
                    </div>
                    <div class="rank-total">
                        <div class="rank-num">${u.total.toLocaleString('pt-BR')}</div>
                        <div class="rank-lbl">${fonte.unidade}</div>
                    </div>
                </div>
                <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${pct}%"></div></div>
                ${carriers ? `<div class="rank-carriers">${carriers}</div>` : ''}
            </div>`;
        }).join('')}`;
}

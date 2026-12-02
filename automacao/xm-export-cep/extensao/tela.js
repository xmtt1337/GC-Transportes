// XM - Export com CEP: o botão "Exportar com CEP" no Rastreio de pedidos do SPX e a janela dele.
//
// Você escolhe as datas de entrega; a extensão pede ao SPX o export do Rastreio de pedidos dessas
// entregas e o Romaneio das ATs do mesmo período (spx.js), baixa os dois (fundo.js), junta o CEP
// pelo código (regras.js) e salva o export com Zipcode Name e Postal Code na pasta Downloads.

(() => {
  const R = self.XMCep;
  const CANAL = 'xmCep';
  const MARCA = 'data-xm-cep';
  const FOLGA_ATS = 3; // ATs criadas até 3 dias antes da 1ª entrega (pedido que ficou de um dia pro outro)
  const TELA = '#/orderTracking';

  const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const n = (v) => Number(v || 0).toLocaleString('pt-BR');
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ── conversa com o spx.js (mundo da página) e com o fundo.js ──────────────
  let seq = 0;
  function pedirAoSpx(dados, aoAndar) {
    const id = `cep-${Date.now()}-${++seq}`;
    return new Promise((resolve, reject) => {
      const ouvir = (e) => {
        if (e.source !== window || !e.data || e.data[CANAL] !== 'resposta' || e.data.id !== id) return;
        if (!e.data.fim) { aoAndar(e.data); return; }
        window.removeEventListener('message', ouvir);
        if (e.data.erro) reject(new Error(e.data.erro)); else resolve(e.data);
      };
      window.addEventListener('message', ouvir);
      window.postMessage({ [CANAL]: 'exportar', id, ...dados }, window.location.origin);
    });
  }

  function baixarCsv(url) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ tipo: 'baixarCsv', url }, (r) => {
        if (chrome.runtime.lastError) return reject(new Error('A extensão foi atualizada: dê F5 no SPX.'));
        if (!r || r.erro) return reject(new Error((r && r.erro) || 'Não deu para baixar o arquivo.'));
        resolve(r.textos || []); // um texto por CSV (o .zip do SPX pode trazer mais de um)
      });
    });
  }

  function salvar(texto, nome) {
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ── janela ────────────────────────────────────────────────────────────────
  const host = document.createElement('div');
  host.setAttribute(MARCA, 'janela');
  const sombra = host.attachShadow({ mode: 'open' });
  sombra.innerHTML = `
    <style>
      :host { all: initial; }
      .fundo { position: fixed; inset: 0; z-index: 2000; background: rgba(0,0,0,.45); display: grid; place-items: center;
        font: 400 14px/1.5 Roboto, 'Helvetica Neue', Arial, sans-serif; color: #333; }
      .caixa { width: 560px; max-width: calc(100vw - 32px); max-height: calc(100vh - 64px); overflow: auto; background: #fff; border-radius: 4px;
        box-shadow: 0 4px 16px rgba(0,0,0,.2); }
      .topo { display: flex; align-items: center; justify-content: space-between; padding: 20px 24px 12px; }
      .topo h2 { margin: 0; font-size: 18px; font-weight: 500; color: #333; }
      .x { border: 0; background: none; font-size: 22px; line-height: 1; color: #999; cursor: pointer; padding: 0 4px; }
      .x:hover { color: #333; }
      .corpo { padding: 8px 24px 16px; }
      .campo { display: flex; align-items: center; gap: 12px; margin: 8px 0 4px; }
      .campo label { width: 120px; text-align: right; color: #666; }
      .campo input { height: 32px; padding: 0 8px; border: 1px solid #e5e5e5; border-radius: 4px; font: inherit; color: #333; }
      .campo input:focus { outline: none; border-color: #ee4d2d; }
      .nota { margin: 12px 0 0 132px; font-size: 12px; color: #999; }
      .erro { margin: 12px 0 0 132px; color: #ee4d2d; font-size: 13px; }
      .passos { margin: 4px 0 0; padding: 0; list-style: none; }
      .passos li { display: flex; gap: 10px; padding: 6px 0; color: #999; }
      .passos li.andando { color: #333; }
      .passos li.ok { color: #333; }
      .passos li .marca { width: 16px; flex: none; text-align: center; }
      .passos li.ok .marca { color: #26aa99; }
      .passos li.falhou { color: #ee4d2d; }
      .resumo { margin: 16px 0 0; display: flex; gap: 20px; flex-wrap: wrap; }
      .resumo strong { font-size: 18px; font-weight: 500; }
      .resumo .ok strong { color: #26aa99; }
      .resumo .pend strong { color: #f69113; }
      .sem { margin-top: 12px; font-size: 12px; color: #666; }
      .sem .lista { margin-top: 6px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 2px 12px;
        font-family: monospace; color: #333; max-height: 160px; overflow: auto; }
      .rodape { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 24px 20px; border-top: 1px solid #f0f0f0; }
      button.b { height: 32px; padding: 0 16px; border-radius: 4px; font: inherit; cursor: pointer; }
      .b.sec { background: #fff; border: 1px solid #e5e5e5; color: #333; }
      .b.sec:hover { border-color: #ee4d2d; color: #ee4d2d; }
      .b.pri { background: #ee4d2d; border: 1px solid #ee4d2d; color: #fff; }
      .b.pri:hover { background: #f05d40; }
      .b:disabled { opacity: .5; cursor: default; }
      [hidden] { display: none !important; }
    </style>
    <div class="fundo" hidden>
      <div class="caixa" role="dialog" aria-label="Exportar com CEP">
        <div class="topo"><h2>Exportar com CEP</h2><button class="x" type="button" title="Fechar">×</button></div>
        <div class="corpo">
          <div class="form">
            <div class="campo"><label for="de">Data da entrega:</label><input id="de" type="date"> <span>até</span> <input id="ate" type="date"></div>
            <div class="nota">Gera o mesmo export do Rastreio de pedidos (Forward Order) dessas entregas, com Zipcode Name e Postal Code tirados do Romaneio das ATs.</div>
            <div class="erro" hidden></div>
          </div>
          <div class="andamento" hidden>
            <ul class="passos"></ul>
            <div class="resultado"></div>
          </div>
        </div>
        <div class="rodape">
          <button class="b sec cancelar" type="button">Cancelar</button>
          <button class="b pri confirmar" type="button">Confirmar</button>
        </div>
      </div>
    </div>`;
  const $ = (s) => sombra.querySelector(s);
  let rodando = false;
  let ultimo = null; // {texto, nome} do último arquivo gerado

  const PASSOS = [
    ['pedidos', 'Export do Rastreio de pedidos'],
    ['romaneio', 'Romaneio das ATs'],
    ['baixar', 'Baixando os dois arquivos'],
    ['juntar', 'Juntando o CEP de cada pedido'],
  ];
  function passo(chave, estado, texto) {
    const li = $(`.passos li[data-p="${chave}"]`);
    if (!li) return;
    li.className = estado;
    li.querySelector('.marca').textContent = estado === 'ok' ? '✓' : estado === 'falhou' ? '!' : estado === 'andando' ? '…' : '';
    if (texto != null) li.querySelector('.txt').textContent = texto;
  }

  function abrir() {
    if (!host.isConnected) document.documentElement.append(host);
    if (!rodando) {
      const ontem = R.somarDias(hojeSP(), -1);
      if (!$('#de').value) $('#de').value = ontem;
      if (!$('#ate').value) $('#ate').value = ontem;
      $('#de').max = hojeSP();
      $('#ate').max = hojeSP();
    }
    $('.fundo').hidden = false;
  }
  function fechar() { $('.fundo').hidden = true; }

  function voltarAoForm() {
    $('.form').hidden = false;
    $('.andamento').hidden = true;
    $('.confirmar').textContent = 'Confirmar';
    $('.confirmar').disabled = false;
    $('.cancelar').textContent = 'Cancelar';
  }

  async function confirmar() {
    const de = $('#de').value;
    const ate = $('#ate').value;
    const problema = R.conferirDatas(de, ate);
    $('.erro').hidden = !problema;
    $('.erro').textContent = problema;
    if (problema) return;

    rodando = true;
    ultimo = null;
    $('.form').hidden = true;
    $('.andamento').hidden = false;
    $('.resultado').innerHTML = '';
    $('.passos').innerHTML = PASSOS.map(([k, t]) => `<li data-p="${k}"><span class="marca"></span><span class="txt">${esc(t)}</span></li>`).join('');
    $('.confirmar').disabled = true;
    $('.confirmar').textContent = 'Gerando...';
    passo('pedidos', 'andando', 'Export do Rastreio de pedidos: pedindo ao SPX...');
    passo('romaneio', 'andando', 'Romaneio das ATs: pedindo ao SPX...');
    try {
      const entrega = R.faixaEntrega(de, ate);
      const ats = R.faixaAts(de, ate, FOLGA_ATS);
      const links = await pedirAoSpx({ entrega, ats }, (a) => {
        const nome = a.etapa === 'pedidos' ? 'Export do Rastreio de pedidos' : `Romaneio das ATs${a.parte || ''}`;
        if (a.pronto) passo(a.etapa, 'ok', `${nome}: pronto`);
        else passo(a.etapa, 'andando', `${nome}: o SPX está gerando (${a.s} s)...`);
      });
      passo('pedidos', 'ok', 'Export do Rastreio de pedidos: pronto');
      passo('romaneio', 'ok', 'Romaneio das ATs: pronto');

      passo('baixar', 'andando');
      const [textosPedidos, ...arquivosRomaneio] = await Promise.all([links.pedidos, ...links.romaneio].map(baixarCsv));
      passo('baixar', 'ok');

      passo('juntar', 'andando');
      const ped = R.juntarCsvs(textosPedidos);
      const posPed = R.classificar(ped.linhas);
      if (!posPed || posPed.tipo !== 'pedidos') throw new Error('O export do Rastreio de pedidos veio num formato que eu não conheço (sem a coluna Order ID).');
      const mapa = new Map();
      let romaneios = 0;
      for (const texto of arquivosRomaneio.flat()) {
        const rom = R.lerCsv(texto);
        const posRom = R.classificar(rom.linhas);
        if (!posRom || posRom.tipo !== 'romaneio') continue;
        romaneios++;
        R.cepsDe(rom.linhas, posRom, mapa);
      }
      if (!romaneios) throw new Error('O Romaneio veio num formato que eu não conheço (sem NÚMERO DO PEDIDO e CEP).');
      const c = R.completar(ped.linhas, posPed, mapa);
      const nome = R.nomeArquivo(de, ate);
      const texto = R.escreverCsv(c.grid, ped.sep, ped.eol, true);
      salvar(texto, nome);
      ultimo = { texto, nome };
      passo('juntar', 'ok', 'Juntando o CEP de cada pedido: pronto');
      const sem = c.sem;
      $('.resultado').innerHTML = `
        <div class="resumo">
          <span><strong>${n(c.pedidos)}</strong> pedidos</span>
          <span class="ok"><strong>${n(c.pedidos - sem.length)}</strong> com CEP</span>
          ${sem.length ? `<span class="pend"><strong>${n(sem.length)}</strong> sem CEP</span>` : ''}
        </div>
        <div class="sem">O arquivo <b>${esc(nome)}</b> foi para a pasta Downloads.</div>
        ${sem.length ? `<div class="sem">Sem CEP: não estavam em nenhuma AT criada de ${FOLGA_ATS} dias antes até o fim do período.
          <div class="lista">${sem.slice(0, 500).map((x) => `<span>${esc(x)}</span>`).join('')}</div></div>` : ''}`;
      $('.confirmar').textContent = 'Baixar de novo';
      $('.confirmar').disabled = false;
      $('.cancelar').textContent = 'Fechar';
    } catch (err) {
      for (const [k] of PASSOS) {
        const li = $(`.passos li[data-p="${k}"]`);
        if (li && li.className === 'andando') passo(k, 'falhou');
      }
      $('.resultado').innerHTML = `<div class="sem" style="color:#ee4d2d">${esc(err.message)}</div>`;
      $('.confirmar').textContent = 'Tentar de novo';
      $('.confirmar').disabled = false;
      $('.cancelar').textContent = 'Fechar';
      ultimo = null;
    } finally {
      rodando = false;
    }
  }

  $('.x').addEventListener('click', fechar);
  // Fechar no meio não para nada: o SPX continua gerando e, ao abrir de novo, o andamento está lá.
  $('.cancelar').addEventListener('click', () => {
    if (!rodando && !$('.andamento').hidden) voltarAoForm();
    fechar();
  });
  // Confirmar: nas datas, gera; depois de pronto, baixa de novo; depois de erro, volta às datas.
  $('.confirmar').addEventListener('click', () => {
    if (rodando) return;
    if ($('.andamento').hidden) { confirmar(); return; }
    if (ultimo) salvar(ultimo.texto, ultimo.nome);
    else voltarAoForm();
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('.fundo').hidden) fechar(); }, true);

  // ── botão ao lado do "Exportar" do Rastreio de pedidos ─────────────────────
  // O "Exportar" deles (com a setinha de dropdown): o texto exato, num botão fora do menu e das abas.
  function botaoExportar() {
    const andar = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = andar.nextNode(); t; t = andar.nextNode()) {
      if (!/^\s*(Exportar|Export)\s*$/.test(t.nodeValue)) continue;
      const el = t.parentElement && t.parentElement.closest('button, [role="button"], [class*="button"], [class*="btn"]');
      if (!el || el.closest(`[${MARCA}]`) || el.closest('.ssc-menu, nav, aside, [class*="tab"], [role="dialog"]')) continue;
      return el.matches('button') ? el : (el.querySelector('button') || el);
    }
    return null;
  }

  function colocarBotao() {
    if (!location.hash.startsWith(TELA)) return;
    if (document.querySelector(`button[${MARCA}]`)) return;
    const deles = botaoExportar();
    if (!deles || !deles.parentElement) return;
    const nosso = document.createElement('button');
    nosso.type = 'button';
    nosso.className = deles.matches('button') ? deles.className : '';
    nosso.setAttribute(MARCA, 'botao');
    nosso.textContent = 'Exportar com CEP';
    nosso.style.marginLeft = '8px';
    nosso.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); abrir(); });
    // o "Exportar" deles fica dentro de um dropdown: o nosso vai depois do bloco dele
    const bloco = deles.closest('.ssc-dropdown, .ssc-popover, [class*="dropdown"]') || deles;
    bloco.after(nosso);
  }

  // O SPX redesenha a tela o tempo todo: confere no máximo a cada 400 ms.
  let agendado = false;
  new MutationObserver(() => {
    if (agendado) return;
    agendado = true;
    setTimeout(() => { agendado = false; colocarBotao(); }, 400);
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('hashchange', colocarBotao);
  colocarBotao();
})();

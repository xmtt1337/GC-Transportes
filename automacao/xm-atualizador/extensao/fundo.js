// Fundo da XM - Atualizador. A cada minuto le o xm-estado.json desta pasta (o XM Espelho
// escreve quando baixa versao nova) e, para cada extensao XM que mudou no disco:
//   1. pede para ela se recarregar por inteiro (gancho xm-recarregar.js dentro dela): e o mesmo
//      que o botao Recarregar do chrome://extensions, le tudo do disco, manifest junto;
//   2. extensao ainda sem o gancho: desliga e liga de novo. Testado no Chrome 159 (23/12/2026):
//      isso rele os scripts e o fundo do disco, mas NAO o manifest. Como o fundo novo ja traz o
//      gancho, pede de novo e ai o recarregar de verdade pega o manifest tambem;
//   3. se ela ficou desligada (recarregar que falhou), liga de volta;
//   4. da F5 nas abas dos sites dela (script de pagina so muda com F5, testado).
// Nunca fecha o Chrome nem aba nenhuma. A decisao fica em regras.js.

importScripts('regras.js');
const R = self.XmAtualizador;

const ALARME = 'xm-olhar';
const MEU_NOME = chrome.runtime.getManifest().name;
// Tempo para a extensao religada registrar os scripts antes do F5 nas abas.
const ESPERA_ANTES_DO_F5_MS = 2000;

let _olhando = null;

async function lerEstado() {
  try {
    // Extensao sem compactacao: o Chrome le o arquivo do disco a cada pedido, entao isto
    // enxerga o que o Espelho acabou de gravar. no-store para nao pegar copia guardada.
    const r = await fetch(chrome.runtime.getURL('xm-estado.json') + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    return null; // ainda nao existe (o Espelho nao rodou) ou esta sendo gravado agora
  }
}

async function guardado() {
  const g = await chrome.storage.local.get(['aplicados', 'avisadas', 'historico']);
  return { aplicados: g.aplicados || {}, avisadas: g.avisadas || {}, historico: g.historico || [] };
}

function anotar(historico, texto) {
  historico.unshift({ em: new Date().toISOString(), texto });
  return historico.slice(0, 40);
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

// true = a extensao respondeu e vai se recarregar sozinha.
async function pedirRecarga(id) {
  try {
    const r = await Promise.race([
      chrome.runtime.sendMessage(id, { xm: 'recarregar' }),
      esperar(5000).then(() => null),
    ]);
    return !!(r && r.ok);
  } catch (e) {
    return false; // sem o gancho: "Receiving end does not exist"
  }
}

// Devolve { modo, abas }.
async function recarregarExtensao(r) {
  let modo = 'inteira';
  if (!(await pedirRecarga(r.id))) {
    await chrome.management.setEnabled(r.id, false);
    await chrome.management.setEnabled(r.id, true);
    modo = 'codigo';
    await esperar(1500);
    if (await pedirRecarga(r.id)) modo = 'inteira';
  }
  await esperar(ESPERA_ANTES_DO_F5_MS);
  const info = await chrome.management.get(r.id).catch(() => null);
  if (info && !info.enabled) {
    try { await chrome.management.setEnabled(r.id, true); modo += ', religada'; } catch (e) { modo += ', ficou desligada'; }
    await esperar(1000);
  }
  return { modo, abas: await darF5(r.matches) };
}

async function darF5(matches) {
  if (!matches.length) return 0;
  let abas = [];
  try {
    abas = await chrome.tabs.query({ url: matches });
  } catch (e) {
    // um padrao que o Chrome nao aceita: tenta um por um
    for (const m of matches) {
      try { abas = abas.concat(await chrome.tabs.query({ url: m })); } catch (e2) { /* ignora o padrao */ }
    }
  }
  const ids = [...new Set(abas.map((a) => a.id))];
  for (const id of ids) {
    try { await chrome.tabs.reload(id); } catch (e) { /* aba fechou no meio */ }
  }
  return ids.length;
}

async function olhar() {
  const estado = await lerEstado();
  if (!estado) return;
  const g = await guardado();
  const instaladas = await chrome.management.getAll();
  const d = R.decidir({ estado, instaladas, aplicados: g.aplicados, avisadas: g.avisadas, meuNome: MEU_NOME });
  let historico = g.historico;

  for (const r of d.recarregar) {
    try {
      const { modo, abas } = await recarregarExtensao(r);
      historico = anotar(historico, `${r.nome} ${r.versao}: recarregada (${modo})${abas ? `, F5 em ${abas} aba(s)` : ''}`);
    } catch (e) {
      historico = anotar(historico, `${r.nome} ${r.versao}: falhou ao recarregar (${e && e.message})`);
    }
  }

  const avisadas = Object.assign({}, g.avisadas);
  for (const e of d.novas) {
    avisadas[R.chave(e.nome)] = true;
    try {
      chrome.notifications.create('xm-nova-' + R.chave(e.nome), {
        type: 'basic',
        iconUrl: 'img/icone-128.png',
        title: 'Extensão XM nova neste computador',
        message: `${e.nome}: chrome://extensions > Carregar sem compactação > ${e.pasta || 'pasta "extensao" dela em C:\\Macros'}`,
        priority: 1,
      });
    } catch (err) { /* sem notificacao, segue */ }
    historico = anotar(historico, `${e.nome}: nova, ainda nao carregada neste Chrome`);
  }

  await chrome.storage.local.set({ aplicados: d.aplicados, avisadas, historico });
  if (d.euMesmo) chrome.runtime.reload();
}

// Um olhar por vez: o alarme e a abertura podem chegar juntos.
function olharUmaVez() {
  if (!_olhando) _olhando = olhar().catch(() => {}).finally(() => { _olhando = null; });
  return _olhando;
}

async function garantirAlarme() {
  // Criar de novo a cada vez que o fundo acorda reiniciaria a contagem: so cria se nao existe.
  const a = await chrome.alarms.get(ALARME);
  if (!a) await chrome.alarms.create(ALARME, { periodInMinutes: 1 });
}

async function anotarAoCarregar(todas) {
  const estado = await lerEstado();
  if (!estado) return;
  const g = await guardado();
  const aplicados = R.anotarCarregadas({ estado, aplicados: g.aplicados, meuNome: MEU_NOME, todas });
  await chrome.storage.local.set({ aplicados });
}

chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARME) olharUmaVez(); });

// Eu acabei de carregar (instalada ou recarregada): so o meu carimbo e o de agora.
chrome.runtime.onInstalled.addListener(async () => {
  await garantirAlarme();
  await anotarAoCarregar(false);
  olharUmaVez();
});

// O Chrome acabou de abrir: tudo veio do disco agora, nada para recarregar.
chrome.runtime.onStartup.addListener(async () => {
  await garantirAlarme();
  await anotarAoCarregar(true);
});

garantirAlarme();

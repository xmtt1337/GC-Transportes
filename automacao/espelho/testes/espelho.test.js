// XM Espelho (espelho.ps1) rodando de verdade no PowerShell, mas com a arvore e os arquivos
// numa pasta temporaria: sem GitHub, sem Chrome, sem vigia e sem Area de Trabalho de verdade.
// Dados de TESTE, inventados.
//   node --test automacao/espelho/testes/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { spawnSync, spawn } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'espelho.ps1');
const ehWindows = process.platform === 'win32';

function shaGit(conteudo) {
  const b = Buffer.from(conteudo, 'utf8');
  return crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex');
}

function montar() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xm-espelho-'));
  const d = {
    tmp,
    raiz: path.join(tmp, 'macros'),
    estado: path.join(tmp, 'estado'),
    kit: path.join(tmp, 'kit'),
    desktop: path.join(tmp, 'desktop'),
    fonte: path.join(tmp, 'fonte'),
    arvore: path.join(tmp, 'arvore.json'),
    chrome: path.join(tmp, 'chrome', 'copia-teste'),     // o Chrome carrega a XM - Teste A daqui tambem
    repo: path.join(tmp, 'repo', 'xm-teste', 'extensao'), // e daqui, que e um repositorio git
  };
  fs.mkdirSync(d.desktop, { recursive: true });
  return d;
}

const MANIFEST_A = (v) => JSON.stringify({
  manifest_version: 3, name: 'XM - Teste A', version: v,
  content_scripts: [{ matches: ['https://exemplo.com.br/*'], js: ['a.js'] }, { matches: ['https://exemplo.com.br/*', 'https://outro.exemplo/*'], js: ['b.js'] }],
});

// Escreve a "versao do GitHub": arquivos em fonte/ e a arvore com o sha do git de cada um.
function publicar(d, ref, arquivos) {
  fs.rmSync(d.fonte, { recursive: true, force: true });
  const itens = [];
  for (const [rel, conteudo] of Object.entries(arquivos)) {
    const f = path.join(d.fonte, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, conteudo);
    itens.push({ p: rel, s: shaGit(conteudo) });
  }
  const sha = crypto.createHash('sha1').update(JSON.stringify(itens)).digest('hex');
  fs.writeFileSync(d.arvore, JSON.stringify({ ref, sha, itens }));
}

function rodar(d, extra = []) {
  const r = spawnSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
    '-Raiz', d.raiz, '-Estado', d.estado, '-TesteArvore', d.arvore, '-TesteFonte', d.fonte,
    '-TesteKit', d.kit, '-TesteChrome', `${d.chrome}|${d.repo}`, '-TesteAtalhos', d.desktop, ...extra,
  ], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
  assert.ok(!/erro:/.test(r.stdout), r.stdout);
  return r.stdout;
}

const ler = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const existe = (...p) => fs.existsSync(path.join(...p));
const estadoAtualizador = (d) => JSON.parse(ler(d.raiz, 'xm-atualizador', 'extensao', 'xm-estado.json'));
const ext = (d, nome) => estadoAtualizador(d).extensoes.find((e) => e.nome === nome);

const V1 = {
  'xm-teste/extensao/manifest.json': MANIFEST_A('1.0'),
  'xm-teste/extensao/a.js': 'a v1',
  'xm-teste/extensao/b.js': 'b v1',
  'xm-teste/testes/a.test.js': 'teste nao vai',
  'xm-teste/LEIA-ME.txt': 'leia',
  'xm-atualizador/extensao/manifest.json': JSON.stringify({ manifest_version: 3, name: 'XM - Atualizador', version: '1.0' }),
  'xm-atualizador/extensao/fundo.js': 'fundo',
  'alimentacao/vigia_alimentacao.py': 'print(1)',
  'alimentacao/extensao-macros-spx/manifest.json': JSON.stringify({ manifest_version: 3, name: 'XM Macros SPX', version: '3.0' }),
  'onhold/xm-atalho.json': JSON.stringify({ nome: 'XM - OnHold', alvo: 'OnHold.bat' }),
  'onhold/OnHold.bat': '@echo off',
  'algo/__pycache__/x.pyc': 'lixo',
  'topo.txt': 'raiz',
};

test('espelho: novo, alterado, removido; nunca apaga o que nao colocou', { skip: !ehWindows && 'so no Windows' }, () => {
  const d = montar();
  try {
    // Ja havia coisa: uma versao velha (do atualizador antigo), um arquivo da pessoa, a copia que o
    // Chrome carrega e a pasta de desenvolvimento (dentro de um git).
    fs.mkdirSync(path.join(d.raiz, 'xm-teste', 'extensao'), { recursive: true });
    fs.writeFileSync(path.join(d.raiz, 'xm-teste', 'extensao', 'a.js'), 'a velho');
    fs.writeFileSync(path.join(d.raiz, 'xm-teste', 'extensao', 'usuario.txt'), 'meu');
    fs.mkdirSync(d.chrome, { recursive: true });
    fs.writeFileSync(path.join(d.chrome, 'manifest.json'), MANIFEST_A('0.9'));
    fs.writeFileSync(path.join(d.chrome, 'nota-da-pessoa.txt'), 'meu');
    fs.mkdirSync(d.repo, { recursive: true });
    fs.mkdirSync(path.join(d.tmp, 'repo', '.git'));
    fs.writeFileSync(path.join(d.repo, 'manifest.json'), MANIFEST_A('9.9'));
    fs.writeFileSync(path.join(d.repo, 'a.js'), 'a de desenvolvimento');

    // ---- 1a rodada
    publicar(d, '1111111111111111111111111111111111111111', V1);
    rodar(d);
    assert.strictEqual(ler(d.raiz, 'xm-teste', 'extensao', 'a.js'), 'a v1', 'versao velha e trocada');
    assert.strictEqual(ler(d.raiz, 'xm-teste', 'extensao', 'usuario.txt'), 'meu');
    assert.ok(existe(d.raiz, 'xm-teste', 'LEIA-ME.txt'));
    assert.ok(!existe(d.raiz, 'xm-teste', 'testes'), 'testes ficam de fora');
    assert.ok(!existe(d.raiz, 'algo'), '__pycache__ fica de fora');
    assert.ok(existe(d.raiz, 'topo.txt'));
    assert.ok(existe(d.kit, 'vigia_alimentacao.py'), 'alimentacao vai pro kit');
    assert.ok(existe(d.kit, 'extensao-macros-spx', 'manifest.json'));
    assert.ok(!existe(d.raiz, 'alimentacao'));
    // copia que o Chrome carrega: atualizada, sem perder o arquivo da pessoa
    assert.strictEqual(ler(d.chrome, 'a.js'), 'a v1');
    assert.strictEqual(JSON.parse(ler(d.chrome, 'manifest.json')).version, '1.0');
    assert.strictEqual(ler(d.chrome, 'nota-da-pessoa.txt'), 'meu');
    // pasta de desenvolvimento: intocada
    assert.strictEqual(ler(d.repo, 'a.js'), 'a de desenvolvimento');
    assert.strictEqual(JSON.parse(ler(d.repo, 'manifest.json')).version, '9.9');
    // atalho na Area de Trabalho
    assert.strictEqual(ler(d.desktop, 'XM - OnHold.lnk'), path.join(d.raiz, 'onhold', 'OnHold.bat'));
    // o que a XM - Atualizador le
    const e1 = estadoAtualizador(d);
    assert.deepStrictEqual(e1.extensoes.map((e) => e.nome).sort(), ['XM - Atualizador', 'XM - Teste A', 'XM Macros SPX']);
    const a1 = ext(d, 'XM - Teste A');
    assert.strictEqual(a1.versao, '1.0');
    assert.deepStrictEqual(a1.matches, ['https://exemplo.com.br/*', 'https://outro.exemplo/*']);
    assert.strictEqual(a1.pasta, path.join(d.raiz, 'xm-teste', 'extensao'));
    assert.strictEqual(a1.nova, false, 'na primeira vez nada e "nova"');
    assert.strictEqual(ext(d, 'XM Macros SPX').pasta, path.join(d.kit, 'extensao-macros-spx'));
    const carimboAtualizador = ext(d, 'XM - Atualizador').carimbo;

    // ---- mesma versao de novo: nada muda; atalho que a pessoa apagou nao volta
    fs.rmSync(path.join(d.desktop, 'XM - OnHold.lnk'));
    const saida = rodar(d, ['-Completo']);
    assert.match(saida, /tudo igual ao GitHub/);
    assert.ok(!existe(d.desktop, 'XM - OnHold.lnk'));
    fs.writeFileSync(path.join(d.desktop, 'XM - OnHold.lnk'), path.join(d.raiz, 'onhold', 'OnHold.bat'));

    // ---- 2a rodada: a.js muda, LEIA-ME sai, c.js entra, extensao nova, onhold sai
    const V2 = Object.assign({}, V1, {
      'xm-teste/extensao/a.js': 'a v2',
      'xm-teste/extensao/c.js': 'c novo',
      'xm-novo/extensao/manifest.json': JSON.stringify({ manifest_version: 3, name: 'XM - Novo', version: '1.0' }),
    });
    delete V2['xm-teste/LEIA-ME.txt'];
    delete V2['onhold/xm-atalho.json'];
    delete V2['onhold/OnHold.bat'];
    publicar(d, '2222222222222222222222222222222222222222', V2);
    const s2 = rodar(d);
    assert.match(s2, /2 novo\(s\), 1 alterado\(s\), 3 removido\(s\)/);
    assert.strictEqual(ler(d.raiz, 'xm-teste', 'extensao', 'a.js'), 'a v2');
    assert.strictEqual(ler(d.raiz, 'xm-teste', 'extensao', 'c.js'), 'c novo');
    assert.strictEqual(ler(d.chrome, 'a.js'), 'a v2');
    assert.strictEqual(ler(d.chrome, 'c.js'), 'c novo');
    assert.ok(!existe(d.raiz, 'xm-teste', 'LEIA-ME.txt'), 'saiu do repositorio, saiu daqui');
    assert.ok(existe(d.raiz, 'xm-teste', 'extensao', 'usuario.txt'), 'o da pessoa fica');
    assert.ok(!existe(d.raiz, 'onhold'), 'pasta que ficou vazia sai');
    assert.ok(!existe(d.desktop, 'XM - OnHold.lnk'), 'atalho do programa que saiu sai junto');
    assert.strictEqual(ler(d.repo, 'a.js'), 'a de desenvolvimento');
    assert.notStrictEqual(ext(d, 'XM - Teste A').carimbo, a1.carimbo, 'extensao mudou: carimbo muda');
    assert.strictEqual(ext(d, 'XM - Atualizador').carimbo, carimboAtualizador, 'quem nao mudou fica igual');
    assert.strictEqual(ext(d, 'XM - Novo').nova, true, 'extensao que apareceu depois e "nova"');

    // ---- alguem apagou um arquivo do espelho e pos um seu numa pasta do espelho
    fs.rmSync(path.join(d.raiz, 'topo.txt'));
    fs.writeFileSync(path.join(d.raiz, 'xm-novo', 'meu.txt'), 'meu');
    rodar(d, ['-Completo']);
    assert.ok(existe(d.raiz, 'topo.txt'), 'arquivo apagado na mao volta');
    assert.strictEqual(ext(d, 'XM - Novo').nova, false);

    // ---- 3a rodada: a extensao nova sai inteira; a pasta fica so por causa do arquivo da pessoa
    const V3 = Object.assign({}, V2);
    delete V3['xm-novo/extensao/manifest.json'];
    publicar(d, '3333333333333333333333333333333333333333', V3);
    rodar(d);
    assert.ok(!existe(d.raiz, 'xm-novo', 'extensao'));
    assert.strictEqual(ler(d.raiz, 'xm-novo', 'meu.txt'), 'meu');
    assert.ok(!estadoAtualizador(d).extensoes.some((e) => e.nome === 'XM - Novo'));
  } finally {
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

// Download de verdade por HTTP: um servidor local no lugar do raw.githubusercontent.com e da API.
// Foi o que faltou testar: na primeira instalacao real todo arquivo deu 404 (o endereco saia com
// a pasta do disco no lugar de "automacao/") e o espelho insistiu ate gastar o limite da API.
function servidorGitHub(d, ref) {
  const pedidos = [];
  const srv = { fora: false, pedidos };
  srv.http = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    pedidos.push(url);
    const prefixo = `/xmtt1337/GC-Transportes/${ref}/automacao/`;
    const f = url.startsWith(prefixo) ? path.join(d.fonte, ...url.slice(prefixo.length).split('/')) : null;
    if (srv.fora || !f || !fs.existsSync(f)) { res.statusCode = 404; res.end('404: Not Found'); return; }
    res.end(fs.readFileSync(f));
  });
  return new Promise((ok) => srv.http.listen(0, '127.0.0.1', () => { srv.base = `http://127.0.0.1:${srv.http.address().port}`; ok(srv); }));
}

// Como rodar(), mas sem travar o node (o servidor acima precisa responder enquanto o PowerShell roda).
function rodarAsync(d, extra = []) {
  return new Promise((ok, falha) => {
    const p = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
      '-Raiz', d.raiz, '-Estado', d.estado, '-TesteArvore', d.arvore, '-TesteFonte', path.join(d.tmp, 'nao-existe'),
      '-TesteKit', d.kit, '-TesteChrome', '', '-TesteAtalhos', d.desktop, ...extra,
    ]);
    let saida = '';
    p.stdout.on('data', (b) => { saida += b; });
    p.stderr.on('data', (b) => { saida += b; });
    p.on('error', falha);
    p.on('close', (codigo) => (codigo === 0 && !/^erro:/m.test(saida) ? ok(saida) : falha(new Error(saida))));
  });
}

test('espelho: baixa do raw pelo commit, no endereco certo (com espaco e acento)', { skip: !ehWindows && 'so no Windows' }, async () => {
  const d = montar();
  const ref = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const srv = await servidorGitHub(d, ref);
  try {
    publicar(d, ref, { 'x/um arquivo.txt': 'oi', 'x/conferências.js': 'js', 'alimentacao/rodar_vigia.bat': '@echo off' });
    await rodarAsync(d, ['-TesteRaw', srv.base]);
    assert.strictEqual(ler(d.raiz, 'x', 'um arquivo.txt'), 'oi');
    assert.strictEqual(ler(d.raiz, 'x', 'conferências.js'), 'js');
    assert.strictEqual(ler(d.kit, 'rodar_vigia.bat'), '@echo off');
    assert.ok(srv.pedidos.includes(`/xmtt1337/GC-Transportes/${ref}/automacao/x/um arquivo.txt`), srv.pedidos.join('\n'));
    assert.strictEqual(srv.pedidos.length, 3, 'um pedido por arquivo, sem tentar de novo');
  } finally {
    srv.http.close();
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

test('espelho: GitHub sem entregar arquivo para em 5 seguidos, nao apaga nada e completa na rodada seguinte', { skip: !ehWindows && 'so no Windows' }, async () => {
  const d = montar();
  const ref = 'cccccccccccccccccccccccccccccccccccccccc';
  const srv = await servidorGitHub(d, ref);
  try {
    const arquivos = {};
    for (let i = 0; i < 12; i++) arquivos[`lote/a${String(i).padStart(2, '0')}.txt`] = `conteudo ${i}`;
    publicar(d, ref, arquivos);
    fs.mkdirSync(path.join(d.raiz, 'lote'), { recursive: true });
    fs.writeFileSync(path.join(d.raiz, 'lote', 'a00.txt'), 'versao velha');

    srv.fora = true;
    const s1 = await rodarAsync(d, ['-TesteRaw', srv.base]);
    assert.match(s1, /nao entregou 5 arquivos seguidos: parei/);
    assert.ok(srv.pedidos.length <= 5 * 3, `parou cedo (${srv.pedidos.length} pedidos)`);
    assert.strictEqual((s1.match(/falhou /g) || []).length, 5, 'so as 5 primeiras falhas no registro');
    assert.strictEqual(ler(d.raiz, 'lote', 'a00.txt'), 'versao velha', 'nada some quando o download falha');
    assert.ok(!fs.readdirSync(path.join(d.raiz, 'lote')).some((n) => n.endsWith('.baixando')), 'sem arquivo pela metade');

    srv.fora = false;
    srv.pedidos.length = 0;
    await rodarAsync(d, ['-TesteRaw', srv.base]); // sem -Completo: a rodada que falhou ficou pendente
    for (let i = 0; i < 12; i++) assert.strictEqual(ler(d.raiz, 'lote', `a${String(i).padStart(2, '0')}.txt`), `conteudo ${i}`);
  } finally {
    srv.http.close();
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

// O programa e a linha de comando que -Instalar poe na tarefa do Agendador.
function acaoDaTarefa(raiz, estado, extra = []) {
  const r = spawnSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
    '-Raiz', raiz, '-Estado', estado, '-TesteMostrarTarefa', ...extra,
  ], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
  const [programa, argumento] = r.stdout.trim().split(/\r?\n/);
  // so a parte do PowerShell (sem o "--headless powershell.exe" do conhost)
  const m = /^(?:--headless "[^"]+" |-WindowStyle Hidden )(.*)$/.exec(argumento);
  assert.ok(m, argumento);
  return { programa, argumento, ps: m[1] };
}

// 23/12/2026: o Avast apagou o iniciar.ps1 que a tarefa chamava (IDP.HELU.PSD11), porque ele
// baixava o espelho.ps1 e rodava da memoria, com a politica de execucao desligada.
test('espelho: nada e baixado e rodado da memoria, nem com a politica de execucao desligada', () => {
  const codigo = fs.readFileSync(SCRIPT, 'utf8').split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.doesNotMatch(codigo, /scriptblock\]::Create/i);
  assert.doesNotMatch(codigo, /Invoke-Expression|\biex\b/i);
  assert.doesNotMatch(codigo, /ExecutionPolicy\s+Bypass/i);
});

test('espelho: a tarefa chama o espelho.ps1 direto e devolve os mesmos parametros', { skip: !ehWindows && 'so no Windows' }, () => {
  // caminho longo: o tmpdir pode vir com nome curto (RECEBI~1), que o GetFullPath expande
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'xm-espelho tarefa-')));
  try {
    const raiz = path.join(tmp, 'Macros com espaco');
    const estado = path.join(tmp, 'XM Espelho');
    const a = acaoDaTarefa(raiz + '\\', estado, ['-Tarefa', 'XM Espelho (teste)', '-Isolado']);
    assert.ok(a.ps.includes(`-File "${path.join(raiz, 'espelho', 'espelho.ps1')}"`), a.ps);
    assert.ok(a.ps.includes(`-Raiz "${raiz}"`), 'sem a barra do fim (\\" fecharia as aspas)');
    assert.ok(a.ps.includes(`-Estado "${estado}"`), a.ps);
    assert.ok(a.ps.includes('-Tarefa "XM Espelho (teste)"'), a.ps);
    assert.ok(/ -Isolado$/.test(a.ps), a.ps);
    assert.ok(a.ps.includes('-ExecutionPolicy RemoteSigned'), a.ps);
    assert.doesNotMatch(a.argumento, /iniciar\.ps1|Bypass/i);
    // O PowerShell le essa linha de comando e chega nos mesmos -Raiz, -Estado, -Tarefa e -Isolado.
    const r = spawnSync('powershell.exe', [`${a.ps.replace(/ -File "[^"]+"/, ` -File "${SCRIPT}"`)} -TesteMostrarTarefa`],
      { encoding: 'utf8', windowsVerbatimArguments: true });
    assert.strictEqual(r.status, 0, r.stderr || r.stdout);
    assert.strictEqual(r.stdout.trim().split(/\r?\n/)[1], a.argumento);
    // sem -Isolado e com a tarefa de verdade
    assert.ok(/-Tarefa "XM Espelho"$/.test(acaoDaTarefa(raiz, estado).ps));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// Rodada agendada presa (23/12/2026: o agendador mata o conhost no tempo limite e o PowerShell
// filho fica, segurando a trava): a rodada seguinte encerra a presa, so ela.
test('espelho: encerra a rodada agendada presa deste Espelho e nao toca em outro PowerShell', { skip: !ehWindows && 'so no Windows' }, async () => {
  const d = montar();
  const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  // a marca vai crua na linha de comando (com as aspas), como o Agendador poe
  const dormir = (marca) => spawn('powershell.exe', [`-NoProfile -NonInteractive -Command Start-Sleep -Seconds 120 # ${marca}`],
    { stdio: 'ignore', windowsVerbatimArguments: true });
  const preso = dormir(acaoDaTarefa(d.raiz, d.estado).argumento);
  const antigo = dormir(`-File "${path.join(d.estado, 'iniciar.ps1')}"`);   // instalacao de antes de 23/12
  const outro = dormir(acaoDaTarefa(d.raiz, path.join(d.tmp, 'outro-estado')).argumento);
  const outraTarefa = dormir(acaoDaTarefa(d.raiz, d.estado, ['-Tarefa', 'XM Espelho (teste)']).argumento);
  const naMao = dormir(`-File "${path.join(d.raiz, 'espelho', 'espelho.ps1')}" -Completo`);
  const todos = [preso, antigo, outro, outraTarefa, naMao];
  try {
    await new Promise((ok) => setTimeout(ok, 1500));
    assert.ok(todos.every((p) => vivo(p.pid)));
    publicar(d, 'dddddddddddddddddddddddddddddddddddddddd', { 'x/um.txt': 'um' });
    const s = rodar(d, ['-MinutosPreso', '0']);
    assert.match(s, /rodada anterior presa desde .*powershell\.exe/);
    await new Promise((ok) => setTimeout(ok, 500));
    assert.ok(!vivo(preso.pid), 'a presa foi encerrada');
    assert.ok(!vivo(antigo.pid), 'a presa da instalacao antiga (iniciar.ps1) tambem');
    assert.ok(vivo(outro.pid), 'o PowerShell de outra pasta de estado continua');
    assert.ok(vivo(outraTarefa.pid), 'o de outra tarefa (teste de ponta a ponta) continua');
    assert.ok(vivo(naMao.pid), 'o rodado na mao continua');
    assert.ok(existe(d.raiz, 'x', 'um.txt'), 'e a rodada seguiu');
    const s2 = rodar(d, ['-Completo']);
    assert.doesNotMatch(s2, /presa/, 'com o limite normal (10 min) nada e encerrado');
  } finally {
    for (const p of todos) { try { p.kill(); } catch { /* ja saiu */ } }
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

// Na LEANDROXM (com Avast) ha sempre uma rodada suspensa e recente segurando a trava: sem
// encerra-la, a instalacao esperava 2 minutos e saia calada.
test('espelho: instalar encerra a rodada agendada de qualquer idade, poe a tarefa nova e apaga o iniciar.ps1', { skip: !ehWindows && 'so no Windows' }, async () => {
  const d = montar();
  const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const dormir = (marca) => spawn('powershell.exe', [`-NoProfile -NonInteractive -Command Start-Sleep -Seconds 120 # ${marca}`],
    { stdio: 'ignore', windowsVerbatimArguments: true });
  const acao = acaoDaTarefa(d.raiz, d.estado);
  const recente = dormir(acao.argumento);
  const outro = dormir(acaoDaTarefa(d.raiz, path.join(d.tmp, 'outro-estado')).argumento);
  try {
    fs.mkdirSync(d.estado, { recursive: true });
    fs.writeFileSync(path.join(d.estado, 'iniciar.ps1'), '# antigo');
    await new Promise((ok) => setTimeout(ok, 1500));
    assert.ok(vivo(recente.pid) && vivo(outro.pid));
    publicar(d, 'ffffffffffffffffffffffffffffffffffffffff', { 'espelho/espelho.ps1': '# copia', 'x/um.txt': 'um' });
    const s = rodar(d, ['-Instalar']);   // -MinutosPreso fica no normal (10)
    await new Promise((ok) => setTimeout(ok, 500));
    assert.ok(!vivo(recente.pid), 'a rodada recente saiu');
    assert.ok(vivo(outro.pid), 'a de outra pasta de estado continua');
    assert.match(s, /instalado/);
    assert.ok(existe(d.raiz, 'x', 'um.txt'));
    assert.deepStrictEqual(ler(d.estado, 'tarefa-teste.txt').split('\n'), ['XM Espelho', acao.programa, acao.argumento]);
    assert.ok(!existe(d.estado, 'iniciar.ps1'), 'o lancador antigo sumiu');
  } finally {
    for (const p of [recente, outro]) { try { p.kill(); } catch { /* ja saiu */ } }
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

test('espelho: sem o espelho.ps1 baixado, instalar nao poe tarefa nenhuma e diz o que fazer', { skip: !ehWindows && 'so no Windows' }, () => {
  const d = montar();
  try {
    publicar(d, 'abababababababababababababababababababab', { 'x/um.txt': 'um' });
    const r = spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
      '-Raiz', d.raiz, '-Estado', d.estado, '-TesteArvore', d.arvore, '-TesteFonte', d.fonte,
      '-TesteKit', d.kit, '-TesteChrome', d.chrome, '-TesteAtalhos', d.desktop, '-Instalar',
    ], { encoding: 'utf8' });
    assert.match(r.stdout, /erro: nao consegui baixar .*espelho\.ps1.*rode o bloco de instalacao de novo/);
    assert.ok(!existe(d.estado, 'tarefa-teste.txt'));
  } finally {
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

test('espelho: o iniciar.ps1 de instalacao antiga fica para a rodada agendada trocar (o teste nao mexe no Agendador)', { skip: !ehWindows && 'so no Windows' }, () => {
  const d = montar();
  try {
    fs.mkdirSync(d.estado, { recursive: true });
    fs.writeFileSync(path.join(d.estado, 'iniciar.ps1'), '# antigo');
    publicar(d, 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', { 'x/um.txt': 'um' });
    const s = rodar(d);
    assert.doesNotMatch(s, /tarefa/);
    assert.ok(existe(d.estado, 'iniciar.ps1'));
  } finally {
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

test('espelho: o hash do disco e o mesmo do git (nao baixa de novo o que ja esta igual)', { skip: !ehWindows && 'so no Windows' }, () => {
  const d = montar();
  try {
    publicar(d, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', { 'x/um.txt': 'acentuação e linha\r\nnova', 'x/dois.bin': '\u0000\u0001' });
    rodar(d);
    // a fonte some: se ele tentasse baixar de novo, falharia
    fs.rmSync(d.fonte, { recursive: true, force: true });
    const s = rodar(d, ['-Completo']);
    assert.match(s, /tudo igual ao GitHub/);
  } finally {
    fs.rmSync(d.tmp, { recursive: true, force: true });
  }
});

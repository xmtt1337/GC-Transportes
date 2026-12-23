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
const { spawnSync } = require('node:child_process');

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

// Guarda: toda extensao XM do automacao/ carrega o gancho da XM - Atualizador (xm-recarregar.js),
// todas as copias sao iguais a de automacao/xm-atualizador/, e o id fixo do gancho e o da chave
// do manifest da Atualizador. Extensao nova sem o gancho = este teste falha.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const AUTOMACAO = path.join(__dirname, '..', '..');
const MESTRE = fs.readFileSync(path.join(__dirname, '..', 'xm-recarregar.js'), 'utf8');
const ATUALIZADOR = path.join(__dirname, '..', 'extensao');

function pastasDeExtensao(dir, achadas = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || ['node_modules', 'testes', '__pycache__', 'build', 'dist', '.git'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (fs.existsSync(path.join(p, 'manifest.json'))) achadas.push(p);
    else pastasDeExtensao(p, achadas);
  }
  return achadas;
}

const extensoes = pastasDeExtensao(AUTOMACAO).filter((p) => path.resolve(p) !== path.resolve(ATUALIZADOR));

test('acha as extensoes do automacao/', () => {
  assert.ok(extensoes.length >= 10, extensoes.join('\n'));
});

for (const p of extensoes) {
  const rel = path.relative(AUTOMACAO, p).replace(/\\/g, '/');
  test(`${rel}: tem o gancho igual ao mestre e carrega ele no fundo`, () => {
    const copia = path.join(p, 'xm-recarregar.js');
    assert.ok(fs.existsSync(copia), 'falta xm-recarregar.js (copie de automacao/xm-atualizador/)');
    assert.strictEqual(fs.readFileSync(copia, 'utf8').replace(/\r\n/g, '\n'), MESTRE.replace(/\r\n/g, '\n'), 'copia diferente do mestre');
    const man = JSON.parse(fs.readFileSync(path.join(p, 'manifest.json'), 'utf8'));
    const fundo = man.background && man.background.service_worker;
    assert.ok(fundo, 'sem service worker: ponha "background": { "service_worker": "xm-recarregar.js" }');
    if (fundo !== 'xm-recarregar.js') {
      const src = fs.readFileSync(path.join(p, fundo), 'utf8');
      assert.match(src, /importScripts\('xm-recarregar\.js'\)/, `${fundo} precisa de importScripts('xm-recarregar.js')`);
    }
  });
}

test('o id fixo do gancho e o da chave do manifest da XM - Atualizador', () => {
  const man = JSON.parse(fs.readFileSync(path.join(ATUALIZADOR, 'manifest.json'), 'utf8'));
  const hex = crypto.createHash('sha256').update(Buffer.from(man.key, 'base64')).digest('hex').slice(0, 32);
  const id = [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
  assert.match(MESTRE, new RegExp(`'${id}'`));
});

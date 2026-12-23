// XM - Atualizador: a decisao de quem recarregar (regras.js), sem Chrome. Dados de TESTE, inventados.
//   node --test automacao/xm-atualizador/testes/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const R = require('../extensao/regras.js');

const EU = 'XM - Atualizador';
const inst = (name, extra = {}) => Object.assign({ id: 'id-' + R.chave(name), name, version: '1.0', enabled: true, installType: 'development' }, extra);
const est = (...extensoes) => ({ extensoes });

test('chave: sem acento, espaco nem caixa', () => {
  assert.strictEqual(R.chave('XM - Conferências'), R.chave('xm-conferencias'));
  assert.strictEqual(R.chave('XM - Conferências'), 'xmconferencias');
});

test('matchesSeguros: nunca um padrao que pega qualquer site (daria F5 em tudo)', () => {
  assert.deepStrictEqual(
    R.matchesSeguros(['https://spx.shopee.com.br/*', '<all_urls>', '*://*/*', 'https://*/*', 'https://*.loggi.com/*', '', null]),
    ['https://spx.shopee.com.br/*', 'https://*.loggi.com/*'],
  );
});

test('extensao que mudou no disco e recarregada; a que nao mudou, nao', () => {
  const d = R.decidir({
    estado: est({ nome: 'XM - Ativos', versao: '5.15', carimbo: 'B', matches: ['https://spx.shopee.com.br/*'] },
      { nome: 'XM - Coletas Loggi', versao: '1.0.2', carimbo: 'C' }),
    instaladas: [inst('XM - Ativos'), inst('XM - Coletas Loggi')],
    aplicados: { xmativos: 'A', xmcoletasloggi: 'C' },
    meuNome: EU,
  });
  assert.deepStrictEqual(d.recarregar, [{ id: 'id-xmativos', nome: 'XM - Ativos', versao: '5.15', matches: ['https://spx.shopee.com.br/*'] }]);
  assert.strictEqual(d.aplicados.xmativos, 'B');
  assert.strictEqual(d.aplicados.xmcoletasloggi, 'C');
  assert.strictEqual(d.euMesmo, false);
});

test('primeira vez que vejo uma extensao: recarrego, para garantir que o Chrome roda o que esta no disco', () => {
  const d = R.decidir({ estado: est({ nome: 'XM - Ativos', carimbo: 'A' }), instaladas: [inst('XM - Ativos')], aplicados: {}, meuNome: EU });
  assert.strictEqual(d.recarregar.length, 1);
  assert.strictEqual(d.aplicados.xmativos, 'A');
});

test('so extensao "sem compactacao": uma da loja com o mesmo nome nao e nossa', () => {
  const d = R.decidir({ estado: est({ nome: 'XM - Ativos', carimbo: 'B' }), instaladas: [inst('XM - Ativos', { installType: 'normal' })], aplicados: { xmativos: 'A' }, meuNome: EU });
  assert.deepStrictEqual(d.recarregar, []);
});

test('desligada nao e religada (alguem desligou); so anota o carimbo', () => {
  const d = R.decidir({ estado: est({ nome: 'XM - Ativos', carimbo: 'B' }), instaladas: [inst('XM - Ativos', { enabled: false })], aplicados: { xmativos: 'A' }, meuNome: EU });
  assert.deepStrictEqual(d.recarregar, []);
  assert.strictEqual(d.aplicados.xmativos, 'B');
});

test('nome com acento diferente no Chrome e no disco ainda casa', () => {
  const d = R.decidir({ estado: est({ nome: 'XM - Conferências', carimbo: 'B' }), instaladas: [inst('XM - Conferencias')], aplicados: { xmconferencias: 'A' }, meuNome: EU });
  assert.strictEqual(d.recarregar.length, 1);
});

test('duas copias carregadas (duas pastas): as duas recarregam', () => {
  const d = R.decidir({
    estado: est({ nome: 'XM Macros SPX', carimbo: 'B' }),
    instaladas: [inst('XM Macros SPX', { id: 'um' }), inst('XM Macros SPX', { id: 'dois' })],
    aplicados: { xmmacrosspx: 'A' }, meuNome: EU,
  });
  assert.deepStrictEqual(d.recarregar.map((r) => r.id), ['um', 'dois']);
});

test('eu mesma: so me recarrego quando o meu carimbo muda depois de anotado', () => {
  const base = { estado: est({ nome: EU, carimbo: 'E2' }), instaladas: [inst(EU)], meuNome: EU };
  assert.strictEqual(R.decidir(Object.assign({ aplicados: {} }, base)).euMesmo, false);
  assert.strictEqual(R.decidir(Object.assign({ aplicados: { xmatualizador: 'E2' } }, base)).euMesmo, false);
  assert.strictEqual(R.decidir(Object.assign({ aplicados: { xmatualizador: 'E1' } }, base)).euMesmo, true);
  assert.deepStrictEqual(R.decidir(Object.assign({ aplicados: { xmatualizador: 'E1' } }, base)).recarregar, []);
});

test('extensao nova que nao esta no Chrome: avisa uma vez', () => {
  const e = est({ nome: 'XM - Nova', carimbo: 'N', nova: true, pasta: 'C:\\Macros\\xm-nova\\extensao' }, { nome: 'XM - Velha', carimbo: 'V', nova: false });
  assert.deepStrictEqual(R.decidir({ estado: e, instaladas: [], aplicados: {}, avisadas: {}, meuNome: EU }).novas.map((x) => x.nome), ['XM - Nova']);
  assert.deepStrictEqual(R.decidir({ estado: e, instaladas: [], aplicados: {}, avisadas: { xmnova: true }, meuNome: EU }).novas, []);
});

test('Chrome abrindo: anota tudo como aplicado (nada de F5 nas abas restauradas)', () => {
  const e = est({ nome: 'XM - Ativos', carimbo: 'B' }, { nome: EU, carimbo: 'E' });
  assert.deepStrictEqual(R.anotarCarregadas({ estado: e, aplicados: { xmativos: 'A' }, meuNome: EU, todas: true }), { xmativos: 'B', xmatualizador: 'E' });
  // eu recarregando: so o meu
  assert.deepStrictEqual(R.anotarCarregadas({ estado: e, aplicados: { xmativos: 'A' }, meuNome: EU, todas: false }), { xmativos: 'A', xmatualizador: 'E' });
});

test('estado vazio ou torto nao quebra', () => {
  for (const estado of [null, {}, { extensoes: null }, { extensoes: [null, {}, { nome: 'X' }] }]) {
    const d = R.decidir({ estado, instaladas: [], aplicados: {}, meuNome: EU });
    assert.deepStrictEqual(d.recarregar, []);
  }
});

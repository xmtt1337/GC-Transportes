// node --test automacao/xm-perdas-anjun/testes/pagina.test.js
// Rastreio da Anjun sem rede. Codigos e eventos inventados.
const test = require('node:test');
const assert = require('node:assert');
const { rastreio } = require('../extensao/pagina.js');

const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo });
const naoExiste = resposta(200, { code: 500, msg: 'Resource not found' });
const eventos = [{ dateTime: '01-12-2026 10:00:00', status: 'Evento de teste' }];

test('rastreio: a Anjun trocou /admin por /supplier; usa o que responde e lembra', async () => {
  const urls = [];
  const memoria = {};
  const buscar = async (url) => { urls.push(url); return url.startsWith('/admin/') ? naoExiste : resposta(200, { code: 200, data: eventos }); };
  const r = await rastreio('AJ100000000000001', { token: 't' }, buscar, memoria);
  assert.deepStrictEqual(r, { ok: true, eventos });
  assert.deepStrictEqual(urls, ['/supplier/track/AJ100000000000001']);
  assert.strictEqual(memoria.track, '/supplier/');
});

test('rastreio: se só o /admin existir, cai nele e passa a ir direto', async () => {
  const urls = [];
  const memoria = {};
  const buscar = async (url) => { urls.push(url); return url.startsWith('/supplier/') ? naoExiste : resposta(200, { code: 200, data: eventos }); };
  await rastreio('AJ1', { token: 't' }, buscar, memoria);
  await rastreio('AJ2', { token: 't' }, buscar, memoria);
  assert.deepStrictEqual(urls, ['/supplier/track/AJ1', '/admin/track/AJ1', '/admin/track/AJ2']);
});

test('rastreio: outra recusa ("frequente", sessão) não tenta o outro endereço', async () => {
  const urls = [];
  const buscar = async (url) => { urls.push(url); return resposta(200, { code: 500, msg: 'Operations too frequent' }); };
  const r = await rastreio('AJ1', { token: 't' }, buscar);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.frequente, true);
  assert.deepStrictEqual(urls, ['/supplier/track/AJ1']);
  const s = await rastreio('AJ1', { token: 't' }, async () => resposta(401, { code: 401, msg: 'token expirado' }));
  assert.strictEqual(s.sessao, true);
});

test('rastreio: nenhum dos dois existe → erro com a mensagem da Anjun; sem token nem chama', async () => {
  const r = await rastreio('AJ1', { token: 't' }, async () => naoExiste);
  assert.match(r.erro, /Resource not found/);
  let chamou = false;
  const s = await rastreio('AJ1', {}, async () => { chamou = true; });
  assert.strictEqual(s.semToken, true);
  assert.strictEqual(chamou, false);
});

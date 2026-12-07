/**
 * API do XMTT Nutri contra um Postgres de verdade (PGlite, em memória) e um correio falso.
 * Contas fictícias marcadas TESTE.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { migrar } from '../src/banco.js';
import { criarApp } from '../src/app.js';
import { criarLimites } from '../src/seguranca.js';

let servidor;
let base;
let pg;
const enviados = [];

before(async () => {
  pg = new PGlite();
  const db = { query: (sql, params = []) => pg.query(sql, params), exec: (sql) => pg.exec(sql) };
  await migrar(db);
  const correio = { enviar: async (m) => enviados.push(m) };
  servidor = http.createServer(criarApp({ db, correio, limites: criarLimites() }));
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  await new Promise((r) => servidor.close(r));
  await pg.close();
});

// cada chamada vem de um IP fictício diferente (o limite por IP tem teste próprio)
let ipSeq = 0;
const ipNovo = () => `198.51.100.${(ipSeq++ % 250) + 1}`;

async function api(metodo, caminho, corpo, token, ip = ipNovo()) {
  const res = await fetch(base + caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
  const texto = await res.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    json = texto;
  }
  return { status: res.status, json, headers: res.headers };
}

const perfil = { sexo: 'm', idade: 25, alturaCm: 180, pesoKg: 75, atividade: 'moderado', objetivo: 'ganhar', ritmo: 'moderado', refeicoes: 5, metas: { kcal: 3150, proteina: 150, carboidrato: 435, gordura: 90 } };

describe('contas', () => {
  let token;

  it('cria a conta e devolve um token', async () => {
    const r = await api('POST', '/v1/contas', { nome: '  Pessoa   TESTE ', email: 'Pessoa.Teste@Exemplo.invalid', senha: 'senha-teste-1' });
    assert.equal(r.status, 201);
    assert.equal(r.json.conta.email, 'pessoa.teste@exemplo.invalid');
    assert.equal(r.json.conta.nome, 'Pessoa TESTE');
    assert.equal(r.json.perfil, null);
    assert.ok(r.json.token.length >= 40);
    token = r.json.token;
  });

  it('não guarda senha nem token legíveis', async () => {
    const { rows } = await pg.query('SELECT senha_hash FROM nutri_contas');
    assert.match(rows[0].senha_hash, /^scrypt\$/);
    assert.ok(!rows[0].senha_hash.includes('senha-teste-1'));
    const s = await pg.query('SELECT token_hash FROM nutri_sessoes');
    assert.ok(s.rows.every((x) => x.token_hash !== token));
  });

  it('recusa e-mail repetido, e-mail inválido e senha curta', async () => {
    assert.equal((await api('POST', '/v1/contas', { nome: 'Outra TESTE', email: 'pessoa.teste@exemplo.invalid', senha: 'outra-senha-1' })).status, 409);
    const inv = await api('POST', '/v1/contas', { nome: 'X TESTE', email: 'sem-arroba', senha: 'senha-teste-1' });
    assert.equal(inv.status, 400);
    assert.equal(inv.json.campo, 'email');
    assert.equal((await api('POST', '/v1/contas', { nome: 'X TESTE', email: 'x@exemplo.invalid', senha: '1234' })).json.campo, 'senha');
  });

  it('entra com e-mail e senha; erro não diz se o e-mail existe', async () => {
    const ok = await api('POST', '/v1/sessoes', { email: 'PESSOA.TESTE@exemplo.invalid', senha: 'senha-teste-1' });
    assert.equal(ok.status, 200);
    const errada = await api('POST', '/v1/sessoes', { email: 'pessoa.teste@exemplo.invalid', senha: 'errada-123' });
    const inexistente = await api('POST', '/v1/sessoes', { email: 'ninguem@exemplo.invalid', senha: 'errada-123' });
    assert.equal(errada.status, 401);
    assert.equal(inexistente.status, 401);
    assert.equal(errada.json.erro, inexistente.json.erro);
  });

  it('salva e devolve o cadastro', async () => {
    const r = await api('PUT', '/v1/perfil', perfil, token);
    assert.equal(r.status, 200);
    assert.equal(r.json.perfil.pesoKg, 75);
    assert.equal(r.json.perfil.objetivo, 'ganhar');
    assert.match(r.json.perfil.idadeEm, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(r.json.perfil.metas, perfil.metas);
    const eu = await api('GET', '/v1/conta', undefined, token);
    assert.equal(eu.json.perfil.alturaCm, 180);
  });

  it('cadastro fora da faixa é recusado com o campo', async () => {
    const r = await api('PUT', '/v1/perfil', { ...perfil, idade: 12 }, token);
    assert.equal(r.status, 400);
    assert.equal(r.json.campo, 'idade');
    assert.equal((await api('PUT', '/v1/perfil', { ...perfil, objetivo: 'outro' }, token)).json.campo, 'objetivo');
  });

  it('sem token ou com token inventado: 401', async () => {
    assert.equal((await api('GET', '/v1/conta')).status, 401);
    assert.equal((await api('GET', '/v1/conta', undefined, 'inventado')).status, 401);
  });

  it('sair derruba só esta sessão', async () => {
    const outra = (await api('POST', '/v1/sessoes', { email: 'pessoa.teste@exemplo.invalid', senha: 'senha-teste-1' })).json.token;
    assert.equal((await api('DELETE', '/v1/sessoes', undefined, outra)).status, 204);
    assert.equal((await api('GET', '/v1/conta', undefined, outra)).status, 401);
    assert.equal((await api('GET', '/v1/conta', undefined, token)).status, 200);
  });

  it('trocar a senha pede a atual e derruba os outros aparelhos', async () => {
    const outro = (await api('POST', '/v1/sessoes', { email: 'pessoa.teste@exemplo.invalid', senha: 'senha-teste-1' })).json.token;
    assert.equal((await api('PUT', '/v1/senha', { atual: 'errada-123', nova: 'nova-senha-2' }, token)).status, 401);
    assert.equal((await api('PUT', '/v1/senha', { atual: 'senha-teste-1', nova: 'nova-senha-2' }, token)).status, 204);
    assert.equal((await api('GET', '/v1/conta', undefined, outro)).status, 401);
    assert.equal((await api('GET', '/v1/conta', undefined, token)).status, 200);
    assert.equal((await api('POST', '/v1/sessoes', { email: 'pessoa.teste@exemplo.invalid', senha: 'nova-senha-2' })).status, 200);
  });
});

describe('esqueci a senha', () => {
  it('envia código, aceita só o certo e uma vez só', async () => {
    await api('POST', '/v1/contas', { nome: 'Codigo TESTE', email: 'codigo@exemplo.invalid', senha: 'senha-teste-1' });
    const antes = (await api('POST', '/v1/sessoes', { email: 'codigo@exemplo.invalid', senha: 'senha-teste-1' })).json.token;
    const r = await api('POST', '/v1/senha/codigo', { email: 'codigo@exemplo.invalid' });
    assert.equal(r.status, 202);
    const msg = enviados.at(-1);
    assert.equal(msg.para, 'codigo@exemplo.invalid');
    const codigo = msg.assunto.match(/^(\d{6})/)[1];
    assert.match(msg.texto, new RegExp(codigo));

    assert.equal((await api('POST', '/v1/senha/redefinir', { email: 'codigo@exemplo.invalid', codigo: '000000' === codigo ? '111111' : '000000', nova: 'nova-senha-3' })).status, 400);
    const ok = await api('POST', '/v1/senha/redefinir', { email: 'codigo@exemplo.invalid', codigo, nova: 'nova-senha-3' });
    assert.equal(ok.status, 200);
    assert.ok(ok.json.token);
    assert.equal((await api('GET', '/v1/conta', undefined, antes)).status, 401, 'sessões antigas caem');
    assert.equal((await api('POST', '/v1/senha/redefinir', { email: 'codigo@exemplo.invalid', codigo, nova: 'outra-senha-4' })).status, 400, 'código não serve duas vezes');
  });

  it('mesma resposta para e-mail sem conta, e nenhum e-mail enviado', async () => {
    const n = enviados.length;
    const r = await api('POST', '/v1/senha/codigo', { email: 'sem-conta@exemplo.invalid' });
    assert.equal(r.status, 202);
    assert.equal(enviados.length, n);
  });

  it('5 códigos errados invalidam o código', async () => {
    await api('POST', '/v1/contas', { nome: 'Tentativas TESTE', email: 'tentativas@exemplo.invalid', senha: 'senha-teste-1' });
    await api('POST', '/v1/senha/codigo', { email: 'tentativas@exemplo.invalid' });
    const codigo = enviados.at(-1).assunto.slice(0, 6);
    const errado = codigo === '123456' ? '654321' : '123456';
    for (let i = 0; i < 5; i++) await api('POST', '/v1/senha/redefinir', { email: 'tentativas@exemplo.invalid', codigo: errado, nova: 'nova-senha-5' });
    assert.equal((await api('POST', '/v1/senha/redefinir', { email: 'tentativas@exemplo.invalid', codigo, nova: 'nova-senha-5' })).status, 400);
  });
});

describe('backup', () => {
  let token;
  before(async () => {
    token = (await api('POST', '/v1/contas', { nome: 'Backup TESTE', email: 'backup@exemplo.invalid', senha: 'senha-teste-1' })).json.token;
  });

  it('guarda compactado e devolve igual', async () => {
    const backup = { format: 'xmtt-nutri-backup', version: 1, exportedAt: '2026-12-07 10:00:00', app: 'XMTT Nutri TESTE', tables: { meals: [{ id: 1, name: 'Almoço' }], food_entries: Array.from({ length: 500 }, (_, i) => ({ id: i, name: 'Arroz TESTE', kcal: 128 })) } };
    const texto = JSON.stringify(backup);
    assert.equal((await api('GET', '/v1/backup', undefined, token)).status, 404);
    const r = await api('PUT', '/v1/backup', texto, token);
    assert.equal(r.status, 200);
    assert.equal(r.json.tamanho, Buffer.byteLength(texto));
    const { rows } = await pg.query('SELECT octet_length(dados) AS n FROM nutri_backups');
    assert.ok(rows[0].n < texto.length / 5, 'fica compactado');
    const volta = await api('GET', '/v1/backup', undefined, token);
    assert.deepEqual(volta.json, backup);
    assert.ok(volta.headers.get('x-atualizado-em'));
    assert.equal((await api('GET', '/v1/backup/info', undefined, token)).json.tamanho, Buffer.byteLength(texto));
  });

  it('recusa o que não é backup do app', async () => {
    assert.equal((await api('PUT', '/v1/backup', { format: 'outro' }, token)).status, 400);
    assert.equal((await api('PUT', '/v1/backup', 'não é json', token)).status, 400);
  });
});

describe('excluir conta', () => {
  it('no app: pede a senha e apaga tudo (cadastro, sessões, backup)', async () => {
    const r = await api('POST', '/v1/contas', { nome: 'Excluir TESTE', email: 'excluir@exemplo.invalid', senha: 'senha-teste-1' });
    const token = r.json.token;
    await api('PUT', '/v1/perfil', perfil, token);
    await api('PUT', '/v1/backup', { format: 'xmtt-nutri-backup', version: 1, tables: {} }, token);
    assert.equal((await api('DELETE', '/v1/conta', { senha: 'errada-123' }, token)).status, 401);
    assert.equal((await api('DELETE', '/v1/conta', { senha: 'senha-teste-1' }, token)).status, 204);
    const id = r.json.conta.id;
    for (const t of ['nutri_perfis', 'nutri_sessoes', 'nutri_backups']) {
      const { rows } = await pg.query(`SELECT count(*)::int AS n FROM ${t} WHERE conta_id = $1`, [id]);
      assert.equal(rows[0].n, 0, t);
    }
    assert.equal((await api('POST', '/v1/sessoes', { email: 'excluir@exemplo.invalid', senha: 'senha-teste-1' })).status, 401);
  });

  it('página pública: formulário e exclusão com e-mail e senha', async () => {
    await api('POST', '/v1/contas', { nome: 'Pagina TESTE', email: 'pagina@exemplo.invalid', senha: 'senha-teste-1' });
    const pagina = await fetch(`${base}/excluir-conta`);
    assert.equal(pagina.status, 200);
    assert.match(await pagina.text(), /<form method="post"/);
    const enviar = (senha) =>
      fetch(`${base}/excluir-conta`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': ipNovo() }, body: new URLSearchParams({ email: 'pagina@exemplo.invalid', senha }) });
    const errada = await enviar('errada-123');
    assert.equal(errada.status, 401);
    assert.match(await errada.text(), /incorretos/);
    const ok = await enviar('senha-teste-1');
    assert.equal(ok.status, 200);
    assert.match(await ok.text(), /Conta excluída/);
  });
});

describe('proteções', () => {
  it('limita tentativas de senha por e-mail', async () => {
    await api('POST', '/v1/contas', { nome: 'Limite TESTE', email: 'limite@exemplo.invalid', senha: 'senha-teste-1' });
    for (let i = 0; i < 8; i++) await api('POST', '/v1/sessoes', { email: 'limite@exemplo.invalid', senha: `errada-${i}xx` });
    const r = await api('POST', '/v1/sessoes', { email: 'limite@exemplo.invalid', senha: 'senha-teste-1' });
    assert.equal(r.status, 429);
  });

  it('limita cadastros por IP', async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await api('POST', '/v1/contas', { nome: 'Ip TESTE', email: `ip${i}@exemplo.invalid`, senha: 'senha-teste-1' }, undefined, '203.0.113.9')).status);
    }
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(201));
    assert.equal(statuses[10], 429);
  });

  it('pré-voo de CORS e rota desconhecida', async () => {
    const pre = await fetch(`${base}/v1/conta`, { method: 'OPTIONS' });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), '*');
    assert.equal((await api('GET', '/v1/nada')).status, 404);
  });

  it('JSON grande demais é recusado', async () => {
    const r = await api('POST', '/v1/sessoes', { email: 'x@exemplo.invalid', senha: 'x'.repeat(70 * 1024) });
    assert.equal(r.status, 413);
  });
});

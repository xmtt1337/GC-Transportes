/**
 * O cliente do app (src/lib/api.ts) conversando com este servidor de verdade (PGlite em
 * memória): garante que os dois lados falam o mesmo contrato. Contas fictícias (TESTE).
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { migrar } from '../src/banco.js';
import { criarApp } from '../src/app.js';
import { criarLimites } from '../src/seguranca.js';
import { ApiError, createApi } from '../../src/lib/api.ts';

let servidor;
let pg;
let api;
const enviados = [];
let ipSeq = 0;

before(async () => {
  pg = new PGlite();
  const db = { query: (sql, params = []) => pg.query(sql, params), exec: (sql) => pg.exec(sql) };
  await migrar(db);
  servidor = http.createServer(criarApp({ db, correio: { enviar: async (m) => enviados.push(m) }, limites: criarLimites() }));
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}/`;
  // cada chamada de um IP fictício diferente, para o limite por IP não interferir
  const fetchComIp = (url, init = {}) => fetch(url, { ...init, headers: { ...init.headers, 'x-forwarded-for': `203.0.113.${(ipSeq++ % 250) + 1}` } });
  api = createApi(base, fetchComIp, 'TESTE');
});

after(async () => {
  await new Promise((r) => servidor.close(r));
  await pg.close();
});

const perfil = {
  sexo: 'f',
  idade: 31,
  idadeEm: '2026-12-01',
  alturaCm: 164,
  pesoKg: 62.5,
  atividade: 'leve',
  objetivo: 'perder',
  ritmo: 'moderado',
  refeicoes: 4,
  metas: { kcal: 1650, proteina: 135, carboidrato: 160, gordura: 50 },
};

describe('cliente do app ↔ servidor', () => {
  const email = 'cliente.teste@exemplo.invalid';
  let token;

  it('cria a conta, salva o cadastro e lê de volta', async () => {
    const s = await api.criarConta('Cliente TESTE', email, 'senha-teste-1');
    assert.ok(s.token);
    assert.equal(s.conta.email, email);
    assert.equal(s.perfil, null);
    token = s.token;
    const p = await api.salvarPerfil(token, perfil);
    assert.equal(p.pesoKg, 62.5);
    assert.deepEqual(p.metas, perfil.metas);
    const eu = await api.eu(token);
    assert.equal(eu.conta.nome, 'Cliente TESTE');
    assert.equal(eu.perfil.idadeEm, '2026-12-01');
  });

  it('erro do servidor chega com mensagem e campo', async () => {
    await assert.rejects(api.criarConta('Outro TESTE', email, 'senha-teste-2'), (e) => e instanceof ApiError && e.status === 409 && e.field === 'email');
    await assert.rejects(api.entrar(email, 'senha-errada'), (e) => e instanceof ApiError && e.status === 401 && /senha/i.test(e.message));
  });

  it('backup: sem backup é null; envia, baixa com a data e mostra o tamanho', async () => {
    assert.equal(await api.baixarBackup(token), null);
    const json = JSON.stringify({ format: 'xmtt-nutri-backup', version: 2, app: 'XMTT Nutri TESTE', tables: { meals: [{ id: 1, name: 'Almoço' }] } });
    const enviado = await api.enviarBackup(token, json);
    assert.ok(enviado.atualizadoEm);
    const baixado = await api.baixarBackup(token);
    assert.equal(baixado.dados.tables.meals[0].name, 'Almoço');
    assert.ok(baixado.atualizadoEm);
    const info = await api.infoBackup(token);
    assert.equal(info.tamanho, Buffer.byteLength(json));
  });

  it('entrar devolve o cadastro; trocar a senha derruba os outros aparelhos', async () => {
    const outro = await api.entrar(email, 'senha-teste-1');
    assert.equal(outro.perfil.objetivo, 'perder');
    await api.trocarSenha(token, 'senha-teste-1', 'senha-teste-3');
    await assert.rejects(api.eu(outro.token), (e) => e.status === 401);
    assert.equal((await api.eu(token)).conta.email, email);
  });

  it('esqueci a senha: código por e-mail e sessão nova', async () => {
    await api.pedirCodigo(email);
    const codigo = enviados.at(-1).texto.match(/\b\d{6}\b/)[0];
    const s = await api.redefinirSenha(email, codigo, 'senha-teste-4');
    assert.ok(s.token);
    await assert.rejects(api.eu(token), (e) => e.status === 401);
    token = s.token;
  });

  it('excluir a conta apaga tudo e a sessão para de valer', async () => {
    await assert.rejects(api.excluirConta(token, 'errada'), (e) => e.status === 401);
    await api.excluirConta(token, 'senha-teste-4');
    await assert.rejects(api.eu(token), (e) => e.status === 401);
    await assert.rejects(api.entrar(email, 'senha-teste-4'), (e) => e.status === 401);
  });

  it('servidor fora do ar vira erro de conexão (status 0)', async () => {
    const off = createApi('http://127.0.0.1:9', undefined, 'TESTE');
    await assert.rejects(off.entrar(email, 'x'), (e) => e instanceof ApiError && e.status === 0 && /conexão/.test(e.message));
  });
});

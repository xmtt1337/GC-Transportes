/**
 * API do XMTT Nutri: contas, cadastro (perfil), sessões, recuperação de senha, backup do
 * diário e exclusão de conta. Sem framework: node:http + Postgres.
 *
 * Autenticação: Authorization: Bearer <token>. O token é aleatório e o banco guarda só o
 * hash (sair do app ou trocar a senha derruba a sessão).
 */
import { gunzipSync, gzipSync } from 'node:zlib';
import { conferirSenha, conferirSenhaFalsa, criarLimites, hashSenha, hashTexto, novoCodigo, novoToken } from './seguranca.js';
import { textoCodigo } from './email.js';
import { paginaExclusao } from './pagina.js';

const MB = 1024 * 1024;
const LIMITE_JSON = 64 * 1024;
const LIMITE_BACKUP = 20 * MB;
const MIN = 60 * 1000;

const ATIVIDADES = ['sedentario', 'leve', 'moderado', 'alto', 'muito_alto'];
const OBJETIVOS = ['ganhar', 'manter', 'perder'];
const RITMOS = ['devagar', 'moderado', 'rapido'];

class Erro extends Error {
  constructor(status, mensagem, campo) {
    super(mensagem);
    this.status = status;
    this.campo = campo;
  }
}

/* ---------- entrada ---------- */

function lerCorpo(req, limite) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let tamanho = 0;
    let excedeu = false;
    req.on('data', (c) => {
      if (excedeu) return; // descarta o resto (o 413 sai normalmente, sem derrubar a conexão)
      tamanho += c.length;
      if (tamanho > limite) {
        excedeu = true;
        partes.length = 0;
        reject(new Erro(413, 'Dados grandes demais.'));
        return;
      }
      partes.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

async function lerJson(req, limite = LIMITE_JSON) {
  const bruto = await lerCorpo(req, limite);
  if (!bruto.length) return {};
  try {
    const v = JSON.parse(bruto.toString('utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v;
  } catch {
    throw new Erro(400, 'JSON inválido.');
  }
}

const emailValido = (e) => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function lerEmail(v) {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!emailValido(e)) throw new Erro(400, 'Informe um e-mail válido.', 'email');
  return e;
}

function lerSenha(v, campo = 'senha') {
  if (typeof v !== 'string' || v.length < 8) throw new Erro(400, 'A senha precisa ter ao menos 8 caracteres.', campo);
  if (v.length > 200) throw new Erro(400, 'Senha longa demais.', campo);
  return v;
}

function lerNome(v) {
  const n = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!n || n.length > 60) throw new Erro(400, 'Informe seu nome (até 60 letras).', 'nome');
  return n;
}

function numeroEntre(v, min, max, campo, mensagem) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Erro(400, mensagem, campo);
  return n;
}

function lerPerfil(b, hoje) {
  if (b.sexo !== 'm' && b.sexo !== 'f') throw new Erro(400, 'Escolha o sexo.', 'sexo');
  const idade = Math.round(numeroEntre(b.idade, 16, 100, 'idade', 'Idade entre 16 e 100 anos.'));
  const idadeEm = typeof b.idadeEm === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.idadeEm) ? b.idadeEm : hoje;
  const alturaCm = Math.round(numeroEntre(b.alturaCm, 120, 230, 'alturaCm', 'Altura entre 120 e 230 cm.') * 10) / 10;
  const pesoKg = Math.round(numeroEntre(b.pesoKg, 30, 300, 'pesoKg', 'Peso entre 30 e 300 kg.') * 10) / 10;
  if (!ATIVIDADES.includes(b.atividade)) throw new Erro(400, 'Escolha o nível de atividade.', 'atividade');
  if (!OBJETIVOS.includes(b.objetivo)) throw new Erro(400, 'Escolha o objetivo.', 'objetivo');
  const ritmo = b.objetivo === 'manter' ? 'moderado' : b.ritmo;
  if (!RITMOS.includes(ritmo)) throw new Erro(400, 'Escolha o ritmo.', 'ritmo');
  const refeicoes = b.refeicoes == null ? null : Math.round(numeroEntre(b.refeicoes, 1, 10, 'refeicoes', 'Entre 1 e 10 refeições.'));
  let metas = null;
  if (b.metas != null) {
    const m = b.metas;
    metas = {
      kcal: numeroEntre(m.kcal, 800, 10000, 'metas', 'Metas inválidas.'),
      proteina: numeroEntre(m.proteina, 10, 600, 'metas', 'Metas inválidas.'),
      carboidrato: numeroEntre(m.carboidrato, 0, 1500, 'metas', 'Metas inválidas.'),
      gordura: numeroEntre(m.gordura, 10, 500, 'metas', 'Metas inválidas.'),
    };
  }
  return { sexo: b.sexo, idade, idadeEm, alturaCm, pesoKg, atividade: b.atividade, objetivo: b.objetivo, ritmo, refeicoes, metas };
}

/* ---------- saída ---------- */

const CABECALHOS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-expose-headers': 'x-atualizado-em',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

function json(res, status, corpo) {
  const dados = corpo === undefined ? '' : JSON.stringify(corpo);
  res.writeHead(status, { ...CABECALHOS, ...(dados ? { 'content-type': 'application/json; charset=utf-8' } : {}) });
  res.end(dados);
}

const contaJson = (r) => ({ id: r.id, email: r.email, nome: r.nome, criadaEm: new Date(r.criada_em).toISOString() });

const perfilJson = (r) =>
  r
    ? {
        sexo: r.sexo,
        idade: Number(r.idade),
        idadeEm: String(r.idade_em),
        alturaCm: Number(r.altura_cm),
        pesoKg: Number(r.peso_kg),
        atividade: r.atividade,
        objetivo: r.objetivo,
        ritmo: r.ritmo,
        refeicoes: r.refeicoes == null ? null : Number(r.refeicoes),
        metas: r.metas ?? null,
        atualizadoEm: new Date(r.atualizado_em).toISOString(),
      }
    : null;

/* ---------- app ---------- */

export function criarApp({ db, correio, agora = () => new Date(), limites = criarLimites() }) {
  const hoje = () => agora().toISOString().slice(0, 10);

  /** IP do cliente atrás do proxy do Render (que repassa o original no X-Forwarded-For). */
  function ipDe(req) {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf) return cf;
    const xf = req.headers['x-forwarded-for'];
    return (typeof xf === 'string' && xf.split(',')[0].trim()) || req.socket.remoteAddress || '?';
  }

  /** Limite por IP nas rotas de conta (cadastro, login, códigos). */
  function limitarIp(req, max = 30) {
    const chave = `ip:${ipDe(req)}`;
    if (limites.excedeu(chave, max, 10 * MIN)) throw new Erro(429, 'Muitas tentativas. Espere alguns minutos.');
    limites.registrar(chave);
  }

  async function criarSessao(contaId, aparelho) {
    const token = novoToken();
    await db.query('INSERT INTO nutri_sessoes (token_hash, conta_id, aparelho) VALUES ($1, $2, $3)', [hashTexto(token), contaId, aparelho]);
    return token;
  }

  const aparelhoDe = (b) => (typeof b.aparelho === 'string' ? b.aparelho.slice(0, 80) : null);

  async function autenticar(req) {
    const h = req.headers.authorization;
    const token = typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7).trim() : '';
    if (!token) throw new Erro(401, 'Entre na sua conta.');
    const th = hashTexto(token);
    const { rows } = await db.query(
      `SELECT c.id, c.email, c.nome, c.criada_em, c.senha_hash FROM nutri_sessoes s JOIN nutri_contas c ON c.id = s.conta_id WHERE s.token_hash = $1`,
      [th],
    );
    if (!rows[0]) throw new Erro(401, 'Sessão expirada. Entre de novo.');
    // marca o uso no máximo uma vez por hora (evita escrita a cada pedido)
    await db.query(`UPDATE nutri_sessoes SET usada_em = now() WHERE token_hash = $1 AND usada_em < now() - interval '1 hour'`, [th]);
    return { conta: rows[0], tokenHash: th };
  }

  async function perfilDe(contaId) {
    const { rows } = await db.query('SELECT *, idade_em::text AS idade_em FROM nutri_perfis WHERE conta_id = $1', [contaId]);
    return perfilJson(rows[0]);
  }

  async function excluirConta(contaId) {
    await db.query('DELETE FROM nutri_contas WHERE id = $1', [contaId]);
  }

  /** Confere e-mail + senha com limite de erros por e-mail. Devolve a conta ou lança 401/429. */
  async function conferirLogin(emailBruto, senha) {
    const e = lerEmail(emailBruto);
    const chave = `login:${e}`;
    if (limites.excedeu(chave, 8, 15 * MIN)) throw new Erro(429, 'Muitas tentativas com este e-mail. Espere 15 minutos.');
    const { rows } = await db.query('SELECT id, email, nome, criada_em, senha_hash FROM nutri_contas WHERE email = $1', [e]);
    const ok = rows[0] ? await conferirSenha(String(senha ?? ''), rows[0].senha_hash) : await conferirSenhaFalsa(String(senha ?? ''));
    if (!ok) {
      limites.registrar(chave);
      throw new Erro(401, 'E-mail ou senha incorretos.');
    }
    limites.zerar(chave);
    return rows[0];
  }

  const rotas = {
    'GET /saude': async (req, res) => json(res, 200, { ok: true }),

    'POST /v1/contas': async (req, res) => {
      limitarIp(req, 10);
      const b = await lerJson(req);
      const nome = lerNome(b.nome);
      const e = lerEmail(b.email);
      const senha = lerSenha(b.senha);
      const hash = await hashSenha(senha);
      const { rows } = await db.query(
        `INSERT INTO nutri_contas (email, nome, senha_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id, email, nome, criada_em`,
        [e, nome, hash],
      );
      if (!rows[0]) throw new Erro(409, 'Já existe uma conta com este e-mail. Entre ou recupere a senha.', 'email');
      const token = await criarSessao(rows[0].id, aparelhoDe(b));
      json(res, 201, { token, conta: contaJson(rows[0]), perfil: null });
    },

    'POST /v1/sessoes': async (req, res) => {
      limitarIp(req);
      const b = await lerJson(req);
      const conta = await conferirLogin(b.email, b.senha);
      const token = await criarSessao(conta.id, aparelhoDe(b));
      json(res, 200, { token, conta: contaJson(conta), perfil: await perfilDe(conta.id) });
    },

    'DELETE /v1/sessoes': async (req, res) => {
      const { tokenHash } = await autenticar(req);
      await db.query('DELETE FROM nutri_sessoes WHERE token_hash = $1', [tokenHash]);
      json(res, 204);
    },

    'GET /v1/conta': async (req, res) => {
      const { conta } = await autenticar(req);
      json(res, 200, { conta: contaJson(conta), perfil: await perfilDe(conta.id) });
    },

    'PUT /v1/conta': async (req, res) => {
      const { conta } = await autenticar(req);
      const b = await lerJson(req);
      const nome = lerNome(b.nome);
      const { rows } = await db.query('UPDATE nutri_contas SET nome = $2, atualizada_em = now() WHERE id = $1 RETURNING id, email, nome, criada_em', [conta.id, nome]);
      json(res, 200, { conta: contaJson(rows[0]) });
    },

    'DELETE /v1/conta': async (req, res) => {
      const { conta } = await autenticar(req);
      const b = await lerJson(req);
      if (!(await conferirSenha(String(b.senha ?? ''), conta.senha_hash))) throw new Erro(401, 'Senha incorreta.', 'senha');
      await excluirConta(conta.id);
      json(res, 204);
    },

    'PUT /v1/perfil': async (req, res) => {
      const { conta } = await autenticar(req);
      const p = lerPerfil(await lerJson(req), hoje());
      await db.query(
        `INSERT INTO nutri_perfis (conta_id, sexo, idade, idade_em, altura_cm, peso_kg, atividade, objetivo, ritmo, refeicoes, metas, atualizado_em)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
         ON CONFLICT (conta_id) DO UPDATE SET sexo = $2, idade = $3, idade_em = $4, altura_cm = $5, peso_kg = $6, atividade = $7,
           objetivo = $8, ritmo = $9, refeicoes = $10, metas = $11, atualizado_em = now()`,
        [conta.id, p.sexo, p.idade, p.idadeEm, p.alturaCm, p.pesoKg, p.atividade, p.objetivo, p.ritmo, p.refeicoes, p.metas ? JSON.stringify(p.metas) : null],
      );
      json(res, 200, { perfil: await perfilDe(conta.id) });
    },

    'PUT /v1/senha': async (req, res) => {
      const { conta, tokenHash } = await autenticar(req);
      const b = await lerJson(req);
      if (!(await conferirSenha(String(b.atual ?? ''), conta.senha_hash))) throw new Erro(401, 'Senha atual incorreta.', 'atual');
      const nova = lerSenha(b.nova, 'nova');
      await db.query('UPDATE nutri_contas SET senha_hash = $2, atualizada_em = now() WHERE id = $1', [conta.id, await hashSenha(nova)]);
      // outros aparelhos saem; este continua
      await db.query('DELETE FROM nutri_sessoes WHERE conta_id = $1 AND token_hash <> $2', [conta.id, tokenHash]);
      json(res, 204);
    },

    'POST /v1/senha/codigo': async (req, res) => {
      limitarIp(req, 10);
      const b = await lerJson(req);
      const e = lerEmail(b.email);
      if (!correio) throw new Erro(503, 'Recuperação por e-mail indisponível no momento.');
      const chave = `codigo:${e}`;
      if (limites.excedeu(chave, 3, 60 * MIN)) throw new Erro(429, 'Já enviamos códigos demais para este e-mail. Espere uma hora.');
      limites.registrar(chave);
      const { rows } = await db.query('SELECT id, nome FROM nutri_contas WHERE email = $1', [e]);
      if (rows[0]) {
        const codigo = novoCodigo();
        await db.query(
          `INSERT INTO nutri_codigos (conta_id, codigo_hash, expira_em, tentativas) VALUES ($1, $2, now() + interval '15 minutes', 0)
           ON CONFLICT (conta_id) DO UPDATE SET codigo_hash = $2, expira_em = now() + interval '15 minutes', tentativas = 0`,
          [rows[0].id, hashTexto(`${rows[0].id}:${codigo}`)],
        );
        await correio.enviar({ para: e, assunto: `${codigo} é seu código do XMTT Nutri`, texto: textoCodigo(rows[0].nome, codigo) });
      }
      // mesma resposta com ou sem conta: não revela quem tem cadastro
      json(res, 202, { mensagem: 'Se houver uma conta com este e-mail, o código chega em instantes.' });
    },

    'POST /v1/senha/redefinir': async (req, res) => {
      limitarIp(req);
      const b = await lerJson(req);
      const e = lerEmail(b.email);
      const codigo = String(b.codigo ?? '').replace(/\D/g, '');
      const nova = lerSenha(b.nova, 'nova');
      const invalido = new Erro(400, 'Código inválido ou vencido. Peça um novo.', 'codigo');
      const { rows } = await db.query(
        `SELECT c.id, c.email, c.nome, c.criada_em, k.codigo_hash, k.tentativas, k.expira_em > now() AS valido
           FROM nutri_contas c JOIN nutri_codigos k ON k.conta_id = c.id WHERE c.email = $1`,
        [e],
      );
      const r = rows[0];
      if (!r || !r.valido || r.tentativas >= 5) throw invalido;
      if (hashTexto(`${r.id}:${codigo}`) !== r.codigo_hash) {
        await db.query('UPDATE nutri_codigos SET tentativas = tentativas + 1 WHERE conta_id = $1', [r.id]);
        throw invalido;
      }
      await db.query('DELETE FROM nutri_codigos WHERE conta_id = $1', [r.id]);
      await db.query('UPDATE nutri_contas SET senha_hash = $2, atualizada_em = now() WHERE id = $1', [r.id, await hashSenha(nova)]);
      await db.query('DELETE FROM nutri_sessoes WHERE conta_id = $1', [r.id]);
      const token = await criarSessao(r.id, aparelhoDe(b));
      json(res, 200, { token, conta: contaJson(r), perfil: await perfilDe(r.id) });
    },

    'PUT /v1/backup': async (req, res) => {
      const { conta } = await autenticar(req);
      const bruto = await lerCorpo(req, LIMITE_BACKUP);
      let dados;
      try {
        dados = JSON.parse(bruto.toString('utf8'));
      } catch {
        throw new Erro(400, 'Backup inválido.');
      }
      if (dados?.format !== 'xmtt-nutri-backup' || typeof dados.tables !== 'object') throw new Erro(400, 'Backup inválido.');
      const gz = gzipSync(bruto);
      const versao = typeof dados.app === 'string' ? dados.app.slice(0, 40) : null;
      const { rows } = await db.query(
        `INSERT INTO nutri_backups (conta_id, dados, tamanho, versao_app, atualizado_em) VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (conta_id) DO UPDATE SET dados = $2, tamanho = $3, versao_app = $4, atualizado_em = now()
         RETURNING atualizado_em, tamanho`,
        [conta.id, gz, bruto.length, versao],
      );
      json(res, 200, { atualizadoEm: new Date(rows[0].atualizado_em).toISOString(), tamanho: Number(rows[0].tamanho) });
    },

    'GET /v1/backup': async (req, res) => {
      const { conta } = await autenticar(req);
      const { rows } = await db.query('SELECT dados, atualizado_em FROM nutri_backups WHERE conta_id = $1', [conta.id]);
      if (!rows[0]) throw new Erro(404, 'Nenhum backup nesta conta.');
      const corpo = gunzipSync(Buffer.from(rows[0].dados));
      res.writeHead(200, { ...CABECALHOS, 'content-type': 'application/json; charset=utf-8', 'x-atualizado-em': new Date(rows[0].atualizado_em).toISOString() });
      res.end(corpo);
    },

    'GET /v1/backup/info': async (req, res) => {
      const { conta } = await autenticar(req);
      const { rows } = await db.query('SELECT atualizado_em, tamanho FROM nutri_backups WHERE conta_id = $1', [conta.id]);
      json(res, 200, rows[0] ? { atualizadoEm: new Date(rows[0].atualizado_em).toISOString(), tamanho: Number(rows[0].tamanho) } : { atualizadoEm: null, tamanho: 0 });
    },

    // página pública para pedir a exclusão sem o app (exigência da Play Store)
    'GET /excluir-conta': async (req, res) => html(res, 200, paginaExclusao()),

    'POST /excluir-conta': async (req, res) => {
      limitarIp(req, 10);
      const form = new URLSearchParams((await lerCorpo(req, LIMITE_JSON)).toString('utf8'));
      try {
        const conta = await conferirLogin(form.get('email'), form.get('senha'));
        await excluirConta(conta.id);
        html(res, 200, paginaExclusao({ ok: true }));
      } catch (e) {
        if (!(e instanceof Erro)) throw e;
        html(res, e.status, paginaExclusao({ erro: e.message }));
      }
    },
  };

  function html(res, status, corpo) {
    res.writeHead(status, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
      'referrer-policy': 'no-referrer',
    });
    res.end(corpo);
  }

  return async function tratar(req, res) {
    const url = new URL(req.url ?? '/', 'http://local');
    if (req.method === 'OPTIONS') return json(res, 204);
    const rota = rotas[`${req.method} ${url.pathname.replace(/\/+$/, '') || '/'}`];
    try {
      if (!rota) throw new Erro(404, 'Rota não encontrada.');
      await rota(req, res);
    } catch (e) {
      if (e instanceof Erro) return json(res, e.status, { erro: e.message, ...(e.campo ? { campo: e.campo } : {}) });
      console.error(`${req.method} ${url.pathname}:`, e);
      if (!res.headersSent) json(res, 500, { erro: 'Erro no servidor. Tente de novo em instantes.' });
    }
  };
}

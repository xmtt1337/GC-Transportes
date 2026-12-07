/**
 * Senhas (scrypt do próprio Node), tokens de sessão e códigos de recuperação.
 * O banco guarda só hashes: nem a senha, nem o token, nem o código ficam legíveis.
 */
import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 64;

function scrypt(senha, salt, keylen, params) {
  return new Promise((resolve, reject) => {
    scryptCb(senha.normalize('NFKC'), salt, keylen, params, (e, key) => (e ? reject(e) : resolve(key)));
  });
}

export async function hashSenha(senha) {
  const salt = randomBytes(16);
  const hash = await scrypt(senha, salt, KEYLEN, PARAMS);
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function conferirSenha(senha, guardado) {
  const [alg, n, r, p, saltB64, hashB64] = String(guardado).split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const esperado = Buffer.from(hashB64, 'base64');
  const hash = await scrypt(senha, Buffer.from(saltB64, 'base64'), esperado.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: PARAMS.maxmem });
  return hash.length === esperado.length && timingSafeEqual(hash, esperado);
}

/** Hash de uma senha qualquer: e-mail inexistente gasta o mesmo tempo que senha errada. */
let hashFalso = null;
export async function conferirSenhaFalsa(senha) {
  hashFalso ??= await hashSenha(randomBytes(12).toString('base64'));
  await conferirSenha(senha, hashFalso);
  return false;
}

export const novoToken = () => randomBytes(32).toString('base64url');
export const hashTexto = (t) => createHash('sha256').update(String(t)).digest('hex');
export const novoCodigo = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * Limite de tentativas em memória (por instância): no máximo `max` eventos por chave em
 * `janelaMs`. Serve para login, cadastro e códigos por e-mail.
 */
export function criarLimites(agora = () => Date.now()) {
  const eventos = new Map();
  const limpar = (chave, janelaMs) => {
    const t = agora();
    const lista = (eventos.get(chave) ?? []).filter((x) => t - x < janelaMs);
    if (lista.length) eventos.set(chave, lista);
    else eventos.delete(chave);
    return lista;
  };
  return {
    excedeu(chave, max, janelaMs) {
      return limpar(chave, janelaMs).length >= max;
    },
    registrar(chave) {
      eventos.set(chave, [...(eventos.get(chave) ?? []), agora()]);
    },
    zerar(chave) {
      eventos.delete(chave);
    },
  };
}

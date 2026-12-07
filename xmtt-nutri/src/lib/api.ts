/**
 * Cliente da API do XMTT Nutri (servidor em xmtt-nutri/servidor). Sem dependência do
 * Expo: recebe o endereço e o fetch, para rodar igual no app e nos testes.
 */
import type { Goals } from './types.ts';
import type { Activity, Objective, Pace, Sex } from './plan.ts';

export interface Conta {
  id: number;
  email: string;
  nome: string;
  criadaEm: string;
}

/** Cadastro como o servidor guarda (o nome fica na conta). */
export interface PerfilServidor {
  sexo: Sex;
  idade: number;
  idadeEm: string;
  alturaCm: number;
  pesoKg: number;
  atividade: Activity;
  objetivo: Objective;
  ritmo: Pace;
  refeicoes: number | null;
  metas: { kcal: number; proteina: number; carboidrato: number; gordura: number } | null;
  atualizadoEm?: string;
}

export interface Sessao {
  token: string;
  conta: Conta;
  perfil: PerfilServidor | null;
}

export interface BackupInfo {
  atualizadoEm: string | null;
  tamanho: number;
}

export class ApiError extends Error {
  /** 0 = sem conexão / tempo esgotado. */
  status: number;
  field: string | null;
  constructor(status: number, message: string, field: string | null = null) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** O servidor no plano grátis do Render dorme sem uso e leva até ~1 min para acordar. */
const TIMEOUT_MS = 65_000;
/** Backup grande em internet lenta: mais tempo. */
const TIMEOUT_BACKUP_MS = 90_000;

export function metasDe(g: Goals): PerfilServidor['metas'] {
  return { kcal: g.kcal, proteina: g.protein, carboidrato: g.carbs, gordura: g.fat };
}

export function goalsDe(m: NonNullable<PerfilServidor['metas']>): Goals {
  return { kcal: m.kcal, protein: m.proteina, carbs: m.carboidrato, fat: m.gordura };
}

export function createApi(baseUrl: string, fetchImpl: Fetch = (u, i) => fetch(u, i), device = 'app') {
  const base = baseUrl.replace(/\/+$/, '');

  async function call<T>(method: string, path: string, opts: { token?: string | null; body?: unknown; timeout?: number; rawBody?: string } = {}): Promise<{ data: T; headers: Headers }> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          ...(opts.body !== undefined || opts.rawBody !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        },
        body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
        signal: ctrl.signal,
      });
    } catch (e) {
      const aborted = e instanceof Error && e.name === 'AbortError';
      throw new ApiError(0, aborted ? 'O servidor demorou para responder. Tente de novo.' : 'Sem conexão com o servidor. Confira a internet.');
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    let data: any = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      const msg = data && typeof data.erro === 'string' ? data.erro : res.status >= 500 ? 'Erro no servidor. Tente de novo em instantes.' : `Erro ${res.status}.`;
      throw new ApiError(res.status, msg, data && typeof data.campo === 'string' ? data.campo : null);
    }
    return { data: data as T, headers: res.headers };
  }

  return {
    /** Acorda o servidor enquanto a pessoa ainda digita; nunca falha. */
    async acordar(): Promise<boolean> {
      try {
        await call('GET', '/saude', { timeout: 90_000 });
        return true;
      } catch {
        return false;
      }
    },
    async criarConta(nome: string, email: string, senha: string): Promise<Sessao> {
      return (await call<Sessao>('POST', '/v1/contas', { body: { nome, email, senha, aparelho: device } })).data;
    },
    async entrar(email: string, senha: string): Promise<Sessao> {
      return (await call<Sessao>('POST', '/v1/sessoes', { body: { email, senha, aparelho: device } })).data;
    },
    async sair(token: string): Promise<void> {
      await call('DELETE', '/v1/sessoes', { token });
    },
    async eu(token: string): Promise<{ conta: Conta; perfil: PerfilServidor | null }> {
      return (await call<{ conta: Conta; perfil: PerfilServidor | null }>('GET', '/v1/conta', { token })).data;
    },
    async renomear(token: string, nome: string): Promise<Conta> {
      return (await call<{ conta: Conta }>('PUT', '/v1/conta', { token, body: { nome } })).data.conta;
    },
    async salvarPerfil(token: string, perfil: Omit<PerfilServidor, 'atualizadoEm'>): Promise<PerfilServidor> {
      return (await call<{ perfil: PerfilServidor }>('PUT', '/v1/perfil', { token, body: perfil })).data.perfil;
    },
    async trocarSenha(token: string, atual: string, nova: string): Promise<void> {
      await call('PUT', '/v1/senha', { token, body: { atual, nova } });
    },
    async pedirCodigo(email: string): Promise<string> {
      return (await call<{ mensagem: string }>('POST', '/v1/senha/codigo', { body: { email } })).data.mensagem;
    },
    async redefinirSenha(email: string, codigo: string, nova: string): Promise<Sessao> {
      return (await call<Sessao>('POST', '/v1/senha/redefinir', { body: { email, codigo, nova, aparelho: device } })).data;
    },
    async excluirConta(token: string, senha: string): Promise<void> {
      await call('DELETE', '/v1/conta', { token, body: { senha } });
    },
    async enviarBackup(token: string, json: string): Promise<BackupInfo> {
      return (await call<BackupInfo>('PUT', '/v1/backup', { token, rawBody: json, timeout: TIMEOUT_BACKUP_MS })).data;
    },
    /** null quando a conta ainda não tem backup. */
    async baixarBackup(token: string): Promise<{ dados: unknown; atualizadoEm: string | null } | null> {
      try {
        const r = await call<unknown>('GET', '/v1/backup', { token, timeout: TIMEOUT_BACKUP_MS });
        return { dados: r.data, atualizadoEm: r.headers.get('x-atualizado-em') };
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    async infoBackup(token: string): Promise<BackupInfo> {
      return (await call<BackupInfo>('GET', '/v1/backup/info', { token })).data;
    },
  };
}

export type Api = ReturnType<typeof createApi>;

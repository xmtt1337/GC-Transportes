/**
 * Conta online (opcional): sessão guardada no armazenamento seguro do aparelho e cópia
 * automática do diário para a conta. O app continua 100% funcional sem conta e sem
 * internet; a conta só guarda o cadastro e um backup para trocar de aparelho.
 *
 * Sincronização: depois de cada alteração, espera alguns segundos sem mudanças e envia o
 * backup completo (e o cadastro). Ao ir para segundo plano, envia na hora o que faltar.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { ApiError, createApi, type Api, type Conta, type Sessao } from '../lib/api';
import { todayISO } from '../lib/dates';
import { exportBackup, restoreBackup } from '../db/backup';
import { applyServerProfile, hasDiary, profileForServer } from '../db/cloud';
import { getProfile, getSetting, setSetting } from '../db/profile';
import { useData } from './data';

const API_URL = String((Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? '').trim();
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
/** Sem endereço do servidor no build, o app esconde tudo de conta. */
export const accountsEnabled = API_URL.length > 0;
/** Página pública de exclusão de conta (link exigido pela Play Store). */
export const DELETE_PAGE_URL = accountsEnabled ? `${API_URL.replace(/\/+$/, '')}/excluir-conta` : '';

const api = createApi(API_URL, undefined, `${Platform.OS === 'android' ? 'Android' : Platform.OS} · app ${APP_VERSION}`);

let lastWake = 0;
/** Chamar ao abrir as telas de conta: o servidor acorda enquanto a pessoa digita. */
export function wakeServer(): void {
  if (!accountsEnabled || Date.now() - lastWake < 60_000) return;
  lastWake = Date.now();
  void api.acordar();
}

const TOKEN_KEY = 'xmtt_nutri_sessao';
const SYNC_DELAY_MS = 8_000;

const tokenStore =
  Platform.OS === 'web'
    ? {
        get: async () => globalThis.localStorage?.getItem(TOKEN_KEY) ?? null,
        set: async (v: string) => globalThis.localStorage?.setItem(TOKEN_KEY, v),
        del: async () => globalThis.localStorage?.removeItem(TOKEN_KEY),
      }
    : {
        get: () => SecureStore.getItemAsync(TOKEN_KEY),
        set: (v: string) => SecureStore.setItemAsync(TOKEN_KEY, v),
        del: () => SecureStore.deleteItemAsync(TOKEN_KEY),
      };

export type LoginOutcome =
  /** Backup da conta restaurado no aparelho. */
  | { kind: 'restored' }
  /** Aparelho já tem diário e a conta tem backup: a pessoa escolhe qual fica. */
  | { kind: 'choose'; backupDate: string | null }
  /** Pronto para usar (cadastro do aparelho ou da conta). */
  | { kind: 'ready' }
  /** Falta o cadastro. */
  | { kind: 'cadastro' };

interface AccountValue {
  enabled: boolean;
  ready: boolean;
  conta: Pick<Conta, 'email' | 'nome'> | null;
  /** A sessão foi encerrada pelo servidor (senha trocada em outro aparelho, conta excluída). */
  expired: boolean;
  syncing: boolean;
  lastBackup: string | null;
  syncError: string | null;
  api: Api;
  token: () => string | null;
  /** Depois de entrar ou criar conta: guarda a sessão e decide o que fazer com os dados. */
  finishLogin: (s: Sessao) => Promise<LoginOutcome>;
  /** Resposta à escolha do finishLogin. */
  resolveChoice: (useCloud: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  /** Esquece a conta só no aparelho (depois de excluir a conta). */
  forget: () => Promise<void>;
  backupNow: () => Promise<void>;
  restoreFromCloud: () => Promise<boolean>;
}

const AccountContext = createContext<AccountValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const { db, revision, invalidate } = useData();
  const [ready, setReady] = useState(!accountsEnabled);
  const [conta, setConta] = useState<AccountValue['conta']>(null);
  const [expired, setExpired] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const dirty = useRef(false);
  const skipRevision = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<void> | null>(null);

  const clearLocal = useCallback(async () => {
    tokenRef.current = null;
    await tokenStore.del().catch(() => {});
    await setSetting(db, 'account_email', '');
    await setSetting(db, 'account_name', '');
    setConta(null);
  }, [db]);

  // sessão salva: entra direto (funciona offline); confere com o servidor em segundo plano
  useEffect(() => {
    if (!accountsEnabled) return;
    let alive = true;
    (async () => {
      const [token, email, nome, last] = await Promise.all([
        tokenStore.get().catch(() => null),
        getSetting(db, 'account_email'),
        getSetting(db, 'account_name'),
        getSetting(db, 'cloud_last_upload'),
      ]);
      if (!alive) return;
      setLastBackup(last || null);
      if (token && email) {
        tokenRef.current = token;
        setConta({ email, nome: nome ?? '' });
        api.eu(token).then(
          async (r) => {
            if (!alive) return;
            setConta({ email: r.conta.email, nome: r.conta.nome });
            await setSetting(db, 'account_name', r.conta.nome);
          },
          async (e) => {
            if (alive && e instanceof ApiError && e.status === 401) {
              await clearLocal();
              setExpired(true);
            }
          },
        );
      }
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [db, clearLocal]);

  const sync = useCallback(async () => {
    const token = tokenRef.current;
    if (!token || !dirty.current) return;
    if (running.current) return running.current;
    // sem cadastro (dados apagados, cadastro pela metade) não há o que guardar: não sobrescreve o backup
    if (!(await getProfile(db))) return;
    dirty.current = false;
    setSyncing(true);
    const job = (async () => {
      try {
        const perfil = await profileForServer(db, todayISO());
        if (perfil) await api.salvarPerfil(token, perfil);
        const backup = await exportBackup(db, APP_VERSION);
        const info = await api.enviarBackup(token, JSON.stringify(backup));
        if (info.atualizadoEm) {
          await setSetting(db, 'cloud_last_upload', info.atualizadoEm);
          setLastBackup(info.atualizadoEm);
        }
        setSyncError(null);
      } catch (e) {
        dirty.current = true;
        if (e instanceof ApiError && e.status === 401) {
          await clearLocal();
          setExpired(true);
        } else {
          setSyncError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        running.current = null;
        setSyncing(false);
      }
    })();
    running.current = job;
    return job;
  }, [db, clearLocal]);

  // cada alteração marca para enviar; espera um pouco sem mudanças
  const firstRevision = useRef(revision);
  useEffect(() => {
    if (revision === firstRevision.current || revision === skipRevision.current) return;
    if (!tokenRef.current) return;
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void sync(), SYNC_DELAY_MS);
  }, [revision, sync]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' && dirty.current) {
        if (timer.current) clearTimeout(timer.current);
        void sync();
      }
    });
    return () => sub.remove();
  }, [sync]);

  const pendingBackup = useRef<unknown>(null);

  const restore = useCallback(
    async (dados: unknown) => {
      await restoreBackup(db, dados);
      // a restauração não precisa voltar para a conta
      skipRevision.current = revision + 1;
      invalidate();
    },
    [db, revision, invalidate],
  );

  const finishLogin = useCallback(
    async (s: Sessao): Promise<LoginOutcome> => {
      tokenRef.current = s.token;
      await tokenStore.set(s.token);
      await setSetting(db, 'account_email', s.conta.email);
      await setSetting(db, 'account_name', s.conta.nome);
      setConta({ email: s.conta.email, nome: s.conta.nome });
      setExpired(false);

      const cloud = await api.baixarBackup(s.token).catch(() => null);
      if (cloud) {
        if (await hasDiary(db)) {
          pendingBackup.current = cloud.dados;
          return { kind: 'choose', backupDate: cloud.atualizadoEm };
        }
        await restore(cloud.dados);
        if (cloud.atualizadoEm) {
          await setSetting(db, 'cloud_last_upload', cloud.atualizadoEm);
          setLastBackup(cloud.atualizadoEm);
        }
        if (await getProfile(db)) return { kind: 'restored' };
      }
      if (await getProfile(db)) {
        // dados deste aparelho vão para a conta
        dirty.current = true;
        void sync();
        invalidate();
        return { kind: 'ready' };
      }
      if (s.perfil) {
        await applyServerProfile(db, s.conta.nome, s.perfil, todayISO());
        invalidate();
        return { kind: 'ready' };
      }
      return { kind: 'cadastro' };
    },
    [db, restore, sync, invalidate],
  );

  const resolveChoice = useCallback(
    async (useCloud: boolean) => {
      const dados = pendingBackup.current;
      pendingBackup.current = null;
      if (useCloud && dados) await restore(dados);
      else {
        dirty.current = true;
        await sync();
      }
      invalidate();
    },
    [restore, sync, invalidate],
  );

  const signOut = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    if (dirty.current) await sync().catch(() => {});
    const token = tokenRef.current;
    if (token) await api.sair(token).catch(() => {});
    await clearLocal();
  }, [sync, clearLocal]);

  const backupNow = useCallback(async () => {
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    await sync();
  }, [sync]);

  const restoreFromCloud = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return false;
    const cloud = await api.baixarBackup(token);
    if (!cloud) return false;
    await restore(cloud.dados);
    return true;
  }, [restore]);

  const value = useMemo<AccountValue>(
    () => ({
      enabled: accountsEnabled,
      ready,
      conta,
      expired,
      syncing,
      lastBackup,
      syncError,
      api,
      token: () => tokenRef.current,
      finishLogin,
      resolveChoice,
      signOut,
      forget: clearLocal,
      backupNow,
      restoreFromCloud,
    }),
    [ready, conta, expired, syncing, lastBackup, syncError, finishLogin, resolveChoice, signOut, clearLocal, backupNow, restoreFromCloud],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountValue {
  const v = useContext(AccountContext);
  if (!v) throw new Error('AccountProvider ausente');
  return v;
}

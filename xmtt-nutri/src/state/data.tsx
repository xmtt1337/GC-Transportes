/**
 * Banco aberto uma vez na inicialização + "revisão" global: toda escrita chama
 * `invalidate()` e as consultas ativas recarregam (SQLite local responde em ms).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type DependencyList, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { migrate } from '../db/schema';
import type { Db } from '../db/types';
import { todayISO } from '../lib/dates';

interface DataValue {
  db: Db;
  revision: number;
  invalidate: () => void;
}

const DataContext = createContext<DataValue | null>(null);

async function openRaw(): Promise<SQLite.SQLiteDatabase> {
  // No navegador o arquivo fica no OPFS: ao recarregar, a aba anterior pode levar
  // alguns instantes para soltar o arquivo. Tenta de novo antes de desistir.
  for (let attempt = 0; ; attempt++) {
    try {
      return await SQLite.openDatabaseAsync('xmtt-nutri.db');
    } catch (e) {
      const busy = Platform.OS === 'web' && /Access Handle|NoModificationAllowed|locked/i.test(String(e));
      if (!busy || attempt >= 20) {
        if (busy) throw new Error('O XMTT Nutri já está aberto em outra aba. Feche a outra aba e recarregue.');
        throw e;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

export async function openAppDb(): Promise<Db> {
  const raw = await openRaw();
  if (Platform.OS !== 'web') {
    await raw.execAsync('PRAGMA journal_mode = WAL;');
  }
  const db = raw as unknown as Db;
  await migrate(db);
  return db;
}

export function DataProvider({ db, children }: { db: Db; children: ReactNode }) {
  const [revision, setRevision] = useState(0);
  const invalidate = useCallback(() => setRevision((r) => r + 1), []);
  const value = useMemo(() => ({ db, revision, invalidate }), [db, revision, invalidate]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataValue {
  const v = useContext(DataContext);
  if (!v) throw new Error('DataProvider ausente');
  return v;
}

/**
 * Executa uma escrita e atualiza as telas. Erros voltam como mensagem.
 */
export function useMutation() {
  const { db, invalidate } = useData();
  return useCallback(
    async <T,>(fn: (db: Db) => Promise<T>): Promise<T> => {
      const r = await fn(db);
      invalidate();
      return r;
    },
    [db, invalidate],
  );
}

export interface QueryState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
}

/** Consulta que recarrega quando os dados mudam. Mantém o resultado anterior enquanto recarrega. */
export function useQuery<T>(fn: (db: Db) => Promise<T>, deps: DependencyList): QueryState<T> {
  const { db, revision } = useData();
  const [state, setState] = useState<QueryState<T>>({ data: undefined, loading: true, error: null });
  const seq = useRef(0);
  useEffect(() => {
    const my = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    fn(db).then(
      (data) => {
        if (my === seq.current) setState({ data, loading: false, error: null });
      },
      (error) => {
        if (my === seq.current) setState((s) => ({ ...s, loading: false, error }));
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, revision, ...deps]);
  return state;
}

/* ---------- Data selecionada no diário ---------- */

interface DateValue {
  date: string;
  setDate: (d: string) => void;
}

const DateContext = createContext<DateValue>({ date: todayISO(), setDate: () => {} });

export function DateProvider({ children }: { children: ReactNode }) {
  const [date, setDate] = useState(todayISO());
  // virada do dia com o app aberto: se estava em "hoje", acompanha
  const lastToday = useRef(todayISO());
  useEffect(() => {
    const t = setInterval(() => {
      const now = todayISO();
      if (now !== lastToday.current) {
        setDate((d) => (d === lastToday.current ? now : d));
        lastToday.current = now;
      }
    }, 60_000);
    return () => clearInterval(t);
  }, []);
  const value = useMemo(() => ({ date, setDate }), [date]);
  return <DateContext.Provider value={value}>{children}</DateContext.Provider>;
}

export function useSelectedDate() {
  return useContext(DateContext);
}

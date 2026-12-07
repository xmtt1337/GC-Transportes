import { useEffect, useRef, useState } from 'react';
import { OffError, searchOff, type OffProduct } from '@/lib/off';

export interface OffSearchState {
  status: 'idle' | 'loading' | 'done' | 'error';
  results: OffProduct[];
  error: string | null;
  offline: boolean;
}

const cache = new Map<string, OffProduct[]>();

/**
 * Busca no Open Food Facts com espera de digitação (o serviço limita a ~10 buscas
 * por minuto), cancelamento da busca anterior e cache por termo.
 */
export function useOffSearch(query: string, enabled: boolean, delay = 700): OffSearchState & { retry: () => void } {
  const [state, setState] = useState<OffSearchState>({ status: 'idle', results: [], error: null, offline: false });
  const [nonce, setNonce] = useState(0);
  const ctrl = useRef<AbortController | null>(null);
  const q = query.trim();

  useEffect(() => {
    ctrl.current?.abort();
    if (!enabled || q.length < 3) {
      setState({ status: 'idle', results: [], error: null, offline: false });
      return;
    }
    const key = q.toLowerCase();
    const cached = cache.get(key);
    if (cached) {
      setState({ status: 'done', results: cached, error: null, offline: false });
      return;
    }
    setState((s) => ({ ...s, status: 'loading', error: null }));
    const timer = setTimeout(() => {
      const c = new AbortController();
      ctrl.current = c;
      searchOff(q, c.signal).then(
        (results) => {
          if (c.signal.aborted) return;
          cache.set(key, results);
          setState({ status: 'done', results, error: null, offline: false });
        },
        (e) => {
          if (c.signal.aborted) return;
          const offline = e instanceof OffError && e.kind === 'offline';
          setState({ status: 'error', results: [], error: e?.message ?? 'Falha na busca online.', offline });
        },
      );
    }, delay);
    return () => clearTimeout(timer);
  }, [q, enabled, delay, nonce]);

  useEffect(() => () => ctrl.current?.abort(), []);

  return { ...state, retry: () => setNonce((n) => n + 1) };
}

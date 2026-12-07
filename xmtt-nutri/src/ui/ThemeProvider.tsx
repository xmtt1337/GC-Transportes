import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { dark, light, type Palette } from './theme';

export type ThemeMode = 'dark' | 'light' | 'system';

interface ThemeValue {
  colors: Palette;
  scheme: 'dark' | 'light';
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeValue>({ colors: dark, scheme: 'dark', mode: 'dark', setMode: () => {} });

export function ThemeProvider({ mode, setMode, children }: { mode: ThemeMode; setMode: (m: ThemeMode) => void; children: ReactNode }) {
  const system = useColorScheme();
  const scheme: 'dark' | 'light' = mode === 'system' ? (system === 'light' ? 'light' : 'dark') : mode;
  const value = useMemo(() => ({ colors: scheme === 'dark' ? dark : light, scheme, mode, setMode }), [scheme, mode, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function useColors() {
  return useContext(ThemeContext).colors;
}

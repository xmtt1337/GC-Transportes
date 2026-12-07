import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Stack, ThemeProvider as NavThemeProvider, DarkTheme, DefaultTheme, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from '@expo-google-fonts/geist/useFonts';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { DataProvider, DateProvider, openAppDb, useQuery } from '@/state/data';
import { AccountProvider } from '@/state/account';
import { GateContext } from '@/state/gate';
import { getProfile, getSetting, setSetting } from '@/db/profile';
import type { Db } from '@/db/types';
import { ThemeProvider, useTheme, type ThemeMode } from '@/ui/ThemeProvider';
import { ToastProvider } from '@/ui/Toast';
import { Text } from '@/ui/Text';
import { dark } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
SystemUI.setBackgroundColorAsync(dark.bg).catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold });
  const [db, setDb] = useState<Db | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [mode, setModeState] = useState<ThemeMode>('dark');

  useEffect(() => {
    openAppDb()
      .then(async (opened) => {
        const saved = await getSetting(opened, 'theme');
        if (saved === 'dark' || saved === 'light' || saved === 'system') setModeState(saved);
        setDb(opened);
      })
      .catch((e) => setDbError(e instanceof Error ? e.message : String(e)));
  }, []);

  const setMode = useCallback(
    (m: ThemeMode) => {
      setModeState(m);
      if (db) setSetting(db, 'theme', m).catch(() => {});
    },
    [db],
  );

  const ready = (fontsLoaded || fontError) && (db || dbError);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  if (!db) {
    return (
      <View style={{ flex: 1, backgroundColor: dark.bg, padding: 24, justifyContent: 'center' }}>
        <Text variant="headline">Não foi possível abrir os dados do app.</Text>
        <Text variant="callout" tone="secondary" style={{ marginTop: 8 }}>
          {dbError}
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={mode} setMode={setMode}>
        <DataProvider db={db}>
          <AccountProvider>
            <DateProvider>
              <ToastProvider>
                <AppStack />
              </ToastProvider>
            </DateProvider>
          </AccountProvider>
        </DataProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function AppStack() {
  const { colors, scheme } = useTheme();
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, [colors.bg]);

  // sem cadastro, só boas-vindas, conta e cadastro
  const profile = useQuery((db) => getProfile(db), []);
  const hasProfile = !!profile.data;
  // pedido para ir ao diário: espera o portão liberar (a consulta do cadastro recarregar)
  const wantEnter = useRef(false);
  useEffect(() => {
    if (hasProfile && wantEnter.current) {
      wantEnter.current = false;
      router.replace('/');
    }
  }, [hasProfile]);
  const gate = useMemo(
    () => ({
      hasProfile,
      enterApp: () => {
        if (hasProfile) router.replace('/');
        else wantEnter.current = true;
      },
    }),
    [hasProfile],
  );

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: colors.bg, card: colors.bg, text: colors.text, border: colors.line, primary: colors.accent },
  };

  return (
    <GateContext.Provider value={gate}>
    <NavThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {profile.data === undefined ? null : (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
          <Stack.Protected guard={hasProfile} redirectTo="/boas-vindas">
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="adicionar" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="scanner" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="copiar" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="alimento/[id]" />
            <Stack.Screen name="favorita/[id]" />
            <Stack.Screen name="metas" />
            <Stack.Screen name="refeicoes" />
            <Stack.Screen name="peso" />
            <Stack.Screen name="dados" />
            <Stack.Screen name="conta/index" />
            <Stack.Screen name="conta/senha" />
            <Stack.Screen name="conta/excluir" />
          </Stack.Protected>
          <Stack.Protected guard={!hasProfile} redirectTo="/">
            <Stack.Screen name="boas-vindas" options={{ animation: 'fade' }} />
          </Stack.Protected>
          <Stack.Screen name="cadastro" />
          <Stack.Screen name="conta/entrar" />
          <Stack.Screen name="conta/criar" />
          <Stack.Screen name="conta/esqueci" />
          <Stack.Screen name="sobre" />
        </Stack>
      )}
    </NavThemeProvider>
    </GateContext.Provider>
  );
}

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

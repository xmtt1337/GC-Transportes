import { Pressable, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { hairline } from '@/ui/theme';

const TAB_META: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Diário', icon: 'notebook' },
  historico: { label: 'Histórico', icon: 'history' },
  alimentos: { label: 'Alimentos', icon: 'apple' },
  perfil: { label: 'Perfil', icon: 'user' },
};

/**
 * Barra inferior discreta: ícone + rótulo, verde só no item ativo.
 * No Expo Router 58 a barra recebe `emitter` e `navigateToTab` (não existe mais `navigation`).
 */
function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { backgroundColor: c.bg, borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, 6) }]}>
      {state.routes.map((route, i) => {
        const meta = TAB_META[route.name];
        if (!meta) return null;
        const focused = state.index === i;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={meta.label}
            onPress={onPress}
            style={styles.item}
          >
            <Icon name={meta.icon} size={21} color={focused ? c.accent : c.textTertiary} strokeWidth={focused ? 2 : 1.75} />
            <Text variant="caption" style={{ fontSize: 11, lineHeight: 14, color: focused ? c.text : c.textTertiary }}>
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg }, animation: 'none' }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="historico" />
      <Tabs.Screen name="alimentos" />
      <Tabs.Screen name="perfil" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: hairline, paddingTop: 8 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 44 },
});

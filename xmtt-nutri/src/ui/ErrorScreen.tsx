/**
 * Tela mostrada quando uma tela quebra ao desenhar: em vez de o app fechar, aparece o erro
 * e as saídas. Funciona fora dos providers (o tema tem valor padrão).
 */
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, type ErrorBoundaryProps } from 'expo-router';
import { Button } from './controls';
import { Text } from './Text';
import { useColors } from './ThemeProvider';
import { gutter, radius, space } from './theme';

export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const c = useColors();
  const detail = [`${error?.name ?? 'Erro'}: ${error?.message ?? String(error)}`, ...String(error?.stack ?? '').split('\n').slice(1, 7)]
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={styles.body}>
      <Text variant="title">Algo deu errado nesta tela</Text>
      <Text variant="callout" tone="secondary" style={{ marginTop: space[2] }}>
        Seus dados continuam salvos no aparelho. Tente de novo ou volte ao diário.
      </Text>
      <View style={styles.actions}>
        <Button label="Tentar de novo" onPress={() => retry()} />
        <Button label="Voltar ao diário" variant="secondary" onPress={() => router.replace('/')} />
      </View>
      <Text variant="label" tone="tertiary" style={{ marginTop: space[8] }}>
        Detalhe técnico
      </Text>
      <View style={[styles.detail, { backgroundColor: c.raised }]}>
        <Text variant="footnote" tone="secondary" selectable>
          {detail}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: gutter, paddingTop: 72, paddingBottom: space[10] },
  actions: { flexDirection: 'row', gap: space[2], marginTop: space[5] },
  detail: { marginTop: space[2], padding: space[3], borderRadius: radius.md },
});

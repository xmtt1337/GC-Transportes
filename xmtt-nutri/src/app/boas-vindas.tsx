/**
 * Primeira abertura: o que o app faz e como começar (criar conta, entrar ou usar sem conta).
 */
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feature } from '@/features/account/FormParts';
import { useAccount, wakeServer } from '@/state/account';
import { ProductLockup, XmttSignature } from '@/ui/Brand';
import { Button } from '@/ui/controls';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, space } from '@/ui/theme';

export default function WelcomeScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { enabled } = useAccount();
  useEffect(wakeServer, []);

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.brand}>
          <ProductLockup size="lg" />
        </View>
        <Text variant="display" style={{ marginTop: space[8] }}>
          Coma com um plano feito para você.
        </Text>
        <Text variant="body" tone="secondary" style={{ marginTop: space[3] }}>
          Conte um pouco sobre você e o app calcula suas metas de calorias e macros. Depois é só registrar o que comeu.
        </Text>
        <View style={styles.features}>
          <Feature icon="target" title="Metas pelo seu cadastro" detail="Peso, altura, idade, rotina e objetivo: ganhar massa, manter ou perder gordura." />
          <Feature icon="utensils" title="Sugestões que fazem sentido" detail="Se a meta não vai fechar, mostra em qual refeição acrescentar ou reduzir, com porções reais." />
          <Feature icon="database" title="Seus dados com você" detail={enabled ? 'Funciona sem internet. Com conta, o diário fica salvo para trocar de celular.' : 'Funciona sem internet; tudo fica no aparelho.'} />
        </View>
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, space[3]) }]}>
        {enabled ? (
          <>
            <Button label="Criar conta" onPress={() => router.push('/conta/criar')} full />
            <Button label="Já tenho conta" variant="secondary" onPress={() => router.push('/conta/entrar')} full />
            <Button label="Usar sem conta" variant="ghost" onPress={() => router.push('/cadastro')} full />
          </>
        ) : (
          <Button label="Começar" onPress={() => router.push('/cadastro')} full />
        )}
        <View style={styles.sign}>
          <XmttSignature />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { paddingHorizontal: gutter, paddingTop: space[8], paddingBottom: space[6] },
  brand: { alignItems: 'flex-start' },
  features: { marginTop: space[8], gap: space[5] },
  footer: { paddingHorizontal: gutter, paddingTop: space[3], borderTopWidth: hairline, gap: space[2] },
  sign: { alignItems: 'center', marginTop: space[2] },
});

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

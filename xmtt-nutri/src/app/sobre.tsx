/**
 * Sobre: versão, de onde vêm os dados nutricionais, licenças e a XMTT Systems.
 */
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ListRow, SectionLabel, StackHeader } from '@/ui/blocks';
import { ProductLockup, XMMark, XmttSignature } from '@/ui/Brand';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';

const VERSION = Constants.expoConfig?.version ?? '1.0.0';

const SOURCES = [
  {
    title: 'TACO — Tabela Brasileira de Composição de Alimentos',
    detail: 'NEPA/UNICAMP, 4ª edição revisada e ampliada (2011). 597 alimentos incluídos no app, consulta offline. Valores por 100 g da parte comestível.',
    url: 'https://nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/taco_4_edicao_ampliada_e_revisada.pdf',
  },
  {
    title: 'TBCA — Tabela Brasileira de Composição de Alimentos',
    detail: 'FoRC/USP. Usada para itens que a TACO não traz (pão de forma, leite UHT, pasta de amendoim, batata-doce assada).',
    url: 'https://www.tbca.net.br/',
  },
  {
    title: 'Open Food Facts',
    detail: 'Base colaborativa de produtos com código de barras (licença ODbL). Os dados vêm de voluntários: o app marca o que está incompleto ou inconsistente.',
    url: 'https://br.openfoodfacts.org/',
  },
  {
    title: 'Rótulos',
    detail: 'Alimentos que você cadastra pelo rótulo usam a tabela nutricional da embalagem. Confira com o seu lote.',
  },
];

export default function AboutScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title="Sobre" />
      <ScrollView contentContainerStyle={{ paddingBottom: space[10] }}>
        <View style={styles.hero}>
          <ProductLockup size="lg" />
          <Text variant="callout" tone="secondary" style={{ marginTop: space[3] }}>
            Diário alimentar para quem precisa bater as metas do dia.
          </Text>
          <Text variant="footnote" tone="tertiary" num style={{ marginTop: space[1] }}>
            {`Versão ${VERSION}`}
          </Text>
        </View>

        <SectionLabel>Como os números são calculados</SectionLabel>
        <Text variant="callout" tone="secondary" style={styles.para}>
          Cada registro guarda uma cópia dos valores do alimento naquele momento: editar um cadastro não muda o passado. As contas usam
          precisão total e só arredondam na tela. Valor que a fonte não informa fica como desconhecido, nunca como zero, e o óleo do
          preparo só entra quando você informa a quantidade.
        </Text>

        <SectionLabel>Fontes dos dados</SectionLabel>
        {SOURCES.map((s) => (
          <ListRow key={s.title} title={s.title} subtitle={s.detail} subtitleLines={0} chevron={!!s.url} onPress={s.url ? () => Linking.openURL(s.url!) : undefined} />
        ))}

        <SectionLabel>Software</SectionLabel>
        <Text variant="footnote" tone="secondary" style={styles.para}>
          Feito com Expo e React Native. Ícones Lucide (licença ISC). Fonte Geist (SIL Open Font License). Banco de dados SQLite no
          próprio aparelho.
        </Text>

        <View style={[styles.company, { borderTopColor: c.line }]}>
          <XMMark height={22} color={c.textSecondary} />
          <View style={{ height: space[3] }} />
          <XmttSignature tone="secondary" />
          <Text variant="footnote" tone="tertiary" align="center" style={{ marginTop: space[2], maxWidth: 300 }}>
            O XMTT Nutri é um produto da XMTT Systems. Seus dados ficam só neste aparelho; nada é enviado sem você exportar.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hero: { paddingHorizontal: gutter, paddingTop: space[4], paddingBottom: space[2] },
  para: { paddingHorizontal: gutter },
  company: { alignItems: 'center', marginTop: space[10], paddingTop: space[8], borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: gutter },
});

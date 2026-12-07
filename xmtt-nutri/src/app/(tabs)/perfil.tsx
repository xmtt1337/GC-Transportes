/**
 * Perfil e configurações: peso, metas, refeições, aparência, dados e sobre.
 */
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getGoals, latestWeights } from '@/db/profile';
import { listMeals } from '@/db/meals';
import { formatShort, relativeDayLabel, todayISO } from '@/lib/dates';
import { fmtKcal, fmtNumber, plural } from '@/lib/format';
import { useQuery } from '@/state/data';
import { ListRow, SectionLabel, TabHeader } from '@/ui/blocks';
import { Segmented } from '@/ui/controls';
import { Icon, type IconName } from '@/ui/Icon';
import { ProductLockup, XmttSignature } from '@/ui/Brand';
import { Text } from '@/ui/Text';
import { useColors, useTheme, type ThemeMode } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';

function RowIcon({ name }: { name: IconName }) {
  const c = useColors();
  return <Icon name={name} size={19} color={c.textSecondary} />;
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { mode, setMode } = useTheme();
  const today = todayISO();
  const q = useQuery(
    async (db) => {
      const [goals, weights, meals] = await Promise.all([getGoals(db, today), latestWeights(db, 2), listMeals(db)]);
      return { goals, weights, meals };
    },
    [today],
  );
  const g = q.data?.goals;
  const w = q.data?.weights[0];
  const prev = q.data?.weights[1];
  const delta = w && prev ? w.weightKg - prev.weightKg : null;
  const rel = w ? relativeDayLabel(w.date) : '';

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <TabHeader title="Perfil" />
      <ScrollView contentContainerStyle={{ paddingBottom: space[10] }}>
        <ListRow
          title={w ? `${fmtNumber(w.weightKg, 1, false)} kg` : 'Registrar peso'}
          subtitle={
            w
              ? `${['Hoje', 'Ontem'].includes(rel) ? rel.toLowerCase() : formatShort(w.date)}${delta != null ? ` · ${delta >= 0 ? '+' : '−'}${fmtNumber(Math.abs(delta), 1, false)} kg desde a pesagem anterior` : ''}`
              : 'Acompanhe a evolução do bulking'
          }
          leading={<RowIcon name="scale" />}
          chevron
          onPress={() => router.push('/peso')}
        />

        <SectionLabel>Plano</SectionLabel>
        <ListRow
          title="Metas diárias"
          subtitle={g ? `${fmtKcal(g.kcal)} kcal · P ${fmtNumber(g.protein)} · C ${fmtNumber(g.carbs)} · G ${fmtNumber(g.fat)} g` : undefined}
          leading={<RowIcon name="target" />}
          chevron
          onPress={() => router.push('/metas')}
        />
        <ListRow
          title="Refeições e horários"
          subtitle={q.data ? plural(q.data.meals.length, 'refeição', 'refeições') : undefined}
          leading={<RowIcon name="clock" />}
          chevron
          onPress={() => router.push('/refeicoes')}
        />

        <SectionLabel>Aparência</SectionLabel>
        <View style={styles.block}>
          <Segmented<ThemeMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'dark', label: 'Escuro' },
              { value: 'light', label: 'Claro' },
              { value: 'system', label: 'Do sistema' },
            ]}
          />
        </View>

        <SectionLabel>Dados</SectionLabel>
        <ListRow
          title="Exportar e backup"
          subtitle="Planilha do diário, cópia completa e restauração"
          leading={<RowIcon name="database" />}
          chevron
          onPress={() => router.push('/dados')}
        />
        <ListRow
          title="Meus alimentos"
          subtitle="Cadastrar, editar e arquivar"
          leading={<RowIcon name="apple" />}
          chevron
          onPress={() => router.navigate('/alimentos')}
        />

        <SectionLabel>Aplicativo</SectionLabel>
        <ListRow title="Sobre o XMTT Nutri" subtitle="Versão, fontes dos dados e licenças" leading={<RowIcon name="info" />} chevron onPress={() => router.push('/sobre')} />

        <View style={styles.brand}>
          <ProductLockup size="sm" />
          <View style={{ height: space[2] }} />
          <XmttSignature />
          <Text variant="caption" tone="tertiary" style={{ marginTop: space[1] }}>
            Seus dados ficam só neste aparelho.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: gutter },
  brand: { alignItems: 'center', marginTop: space[10] },
});

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

/**
 * Perfil e configurações: cadastro, peso, metas, refeições, conta, aparência, dados e sobre.
 */
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getGoals, getProfile, latestWeights } from '@/db/profile';
import { listMeals } from '@/db/meals';
import { formatShort, relativeDayLabel, todayISO } from '@/lib/dates';
import { fmtKcal, fmtNumber, plural } from '@/lib/format';
import { ACTIVITY, OBJECTIVE, ageOn } from '@/lib/plan';
import { backupLabel } from '@/features/account/backupLabel';
import { useAccount } from '@/state/account';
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
  const account = useAccount();
  const today = todayISO();
  const q = useQuery(
    async (db) => {
      const [goals, weights, meals, profile] = await Promise.all([getGoals(db, today), latestWeights(db, 2), listMeals(db), getProfile(db)]);
      return { goals, weights, meals, profile };
    },
    [today],
  );
  const g = q.data?.goals;
  const w = q.data?.weights[0];
  const prev = q.data?.weights[1];
  const delta = w && prev ? w.weightKg - prev.weightKg : null;
  const rel = w ? relativeDayLabel(w.date) : '';
  const p = q.data?.profile;

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <TabHeader title="Perfil" />
      <ScrollView contentContainerStyle={{ paddingBottom: space[10] }}>
        {p ? (
          <ListRow
            title={p.name}
            subtitle={`${OBJECTIVE[p.objective].label} · ${ageOn(p.age, p.ageSetOn, today)} anos · ${fmtNumber(p.heightCm, 0)} cm · ${ACTIVITY[p.activity].label}`}
            leading={<RowIcon name="user" />}
            chevron
            onPress={() => router.push('/cadastro')}
            accessibilityLabel={`Cadastro de ${p.name}. Editar`}
          />
        ) : null}
        <ListRow
          title={w ? `${fmtNumber(w.weightKg, 1, false)} kg` : 'Registrar peso'}
          subtitle={
            w
              ? `${['Hoje', 'Ontem'].includes(rel) ? rel.toLowerCase() : formatShort(w.date)}${delta != null ? ` · ${delta >= 0 ? '+' : '−'}${fmtNumber(Math.abs(delta), 1, false)} kg desde a pesagem anterior` : ''}`
              : 'Registre para acompanhar a evolução'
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

        {account.enabled ? (
          <>
            <SectionLabel>Conta</SectionLabel>
            {account.conta ? (
              <ListRow
                title={account.conta.email}
                subtitle={account.syncing ? 'Enviando backup…' : account.syncError ? 'Backup pendente: sem conexão' : `Backup: ${backupLabel(account.lastBackup).toLowerCase()}`}
                leading={<RowIcon name="user" />}
                chevron
                onPress={() => router.push('/conta')}
              />
            ) : (
              <ListRow
                title="Entrar ou criar conta"
                subtitle={account.expired ? 'A sessão terminou: entre de novo para continuar o backup' : 'Guarda o cadastro e uma cópia do diário para trocar de celular'}
                leading={<RowIcon name="user" />}
                chevron
                onPress={() => router.push('/conta/entrar')}
              />
            )}
          </>
        ) : null}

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
            {account.conta ? 'Seus dados ficam no aparelho, com cópia na sua conta.' : 'Seus dados ficam só neste aparelho.'}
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

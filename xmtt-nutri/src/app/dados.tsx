/**
 * Exportar (planilhas CSV), cópia de segurança completa (JSON) e restauração.
 * Restaurar substitui tudo, numa transação: se o arquivo tiver problema, nada muda.
 */
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { exportBackup, exportEntriesCsv, exportWeightsCsv, restoreBackup, validateBackup, wipeAll } from '@/db/backup';
import { useAccount } from '@/state/account';
import { formatFull, toISODate } from '@/lib/dates';
import { plural } from '@/lib/format';
import { useData, useMutation, useQuery } from '@/state/data';
import { pickTextFile, saveAndShare, stampedName } from '@/features/data/files';
import { ListRow, SectionLabel, StackHeader } from '@/ui/blocks';
import { ConfirmSheet } from '@/ui/dialogs';
import { Icon, type IconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

export default function DataScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { db } = useData();
  const mutate = useMutation();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const account = useAccount();
  const [wipe, setWipe] = useState(false);
  const [pending, setPending] = useState<{ name: string; data: unknown; entries: number; foods: number; exportedAt: string } | null>(null);

  const counts = useQuery(async (db) => {
    const r = await db.getFirstAsync<{ e: number; f: number; w: number; d: number }>(
      `SELECT (SELECT COUNT(*) FROM food_entries) AS e, (SELECT COUNT(*) FROM foods WHERE archived = 0) AS f,
              (SELECT COUNT(*) FROM weight_records) AS w, (SELECT COUNT(DISTINCT date) FROM food_entries) AS d`,
      [],
    );
    return r ?? { e: 0, f: 0, w: 0, d: 0 };
  }, []);

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : 'Algo deu errado.' });
    } finally {
      setBusy(null);
    }
  };

  const exportDiary = () =>
    run('diario', async () => {
      const csv = await exportEntriesCsv(db);
      const how = await saveAndShare(stampedName('xmtt-nutri-diario', 'csv'), csv, 'text/csv', 'Exportar diário');
      if (how === 'downloaded') toast({ message: 'Planilha do diário baixada' });
    });

  const exportWeights = () =>
    run('peso', async () => {
      const csv = await exportWeightsCsv(db);
      const how = await saveAndShare(stampedName('xmtt-nutri-peso', 'csv'), csv, 'text/csv', 'Exportar pesagens');
      if (how === 'downloaded') toast({ message: 'Planilha de peso baixada' });
    });

  const backup = () =>
    run('backup', async () => {
      const data = await exportBackup(db, APP_VERSION);
      const how = await saveAndShare(stampedName('xmtt-nutri-backup', 'json'), JSON.stringify(data), 'application/json', 'Salvar backup');
      if (how === 'downloaded') toast({ message: 'Backup baixado' });
    });

  const chooseRestore = () =>
    run('restaurar', async () => {
      const file = await pickTextFile();
      if (!file) return;
      let data: unknown;
      try {
        data = JSON.parse(file.text);
      } catch {
        throw new Error('O arquivo não é um backup válido (JSON ilegível).');
      }
      const err = validateBackup(data);
      if (err) throw new Error(err);
      const t = (data as { tables: Record<string, unknown[]>; exportedAt: string }).tables;
      setPending({
        name: file.name,
        data,
        entries: t.food_entries.length,
        foods: t.foods.length,
        exportedAt: (data as { exportedAt: string }).exportedAt,
      });
    });

  const restore = async () => {
    if (!pending) return;
    const r = await mutate((db) => restoreBackup(db, pending.data));
    setPending(null);
    toast({ message: `Backup restaurado: ${plural(r.entries, 'registro', 'registros')}, ${plural(r.foods, 'alimento', 'alimentos')}` });
  };

  const action = (key: string, title: string, subtitle: string, icon: IconName, onPress: () => void) => (
    <ListRow
      title={title}
      subtitle={subtitle}
      leading={<Icon name={icon} size={19} color={c.textSecondary} />}
      trailing={busy === key ? <ActivityIndicator size="small" color={c.textTertiary} /> : undefined}
      onPress={onPress}
    />
  );

  const n = counts.data;

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title="Exportar e backup" />
      <ScrollView contentContainerStyle={{ paddingBottom: space[10] }}>
        {n ? (
          <Text variant="footnote" tone="secondary" num style={styles.note}>
            {`Neste aparelho: ${plural(n.e, 'registro', 'registros')} em ${plural(n.d, 'dia', 'dias')}, ${plural(n.f, 'alimento', 'alimentos')} e ${plural(n.w, 'pesagem', 'pesagens')}.`}
          </Text>
        ) : null}

        <SectionLabel>Planilhas</SectionLabel>
        {action('diario', 'Diário completo (CSV)', 'Cada alimento registrado, com quantidade, calorias e macros', 'share', exportDiary)}
        {action('peso', 'Pesagens (CSV)', 'Data e peso', 'share', exportWeights)}
        <Text variant="footnote" tone="tertiary" style={styles.note}>
          Abre direto no Excel e no Google Planilhas (separador ponto e vírgula, vírgula decimal).
        </Text>

        <SectionLabel>Cópia de segurança</SectionLabel>
        {action('backup', 'Fazer backup', 'Tudo: diário, alimentos, favoritas, metas, refeições e peso', 'arrow-down-to-line', backup)}
        {action('restaurar', 'Restaurar backup', 'Substitui os dados deste aparelho pelos do arquivo', 'file-up', chooseRestore)}
        <Text variant="footnote" tone="tertiary" style={styles.note}>
          {account.conta
            ? 'Com a conta, uma cópia vai sozinha para o servidor. O arquivo é uma cópia extra, que você guarda onde quiser.'
            : 'Sem conta, o app não envia nada para a internet. Guarde o backup no Drive ou em outro lugar seguro e restaure ao trocar de celular.'}
        </Text>

        <SectionLabel>Apagar</SectionLabel>
        <ListRow
          title="Apagar todos os dados deste aparelho"
          subtitle={account.conta ? 'Diário, alimentos, cadastro e peso. Sai da conta; o backup da conta não é apagado.' : 'Diário, alimentos, cadastro e peso. Volta à tela inicial.'}
          titleTone="danger"
          leading={<Icon name="trash" size={19} color={c.danger} />}
          onPress={() => setWipe(true)}
        />
      </ScrollView>

      <ConfirmSheet
        visible={wipe}
        onClose={() => setWipe(false)}
        title="Apagar todos os dados?"
        message="Tudo o que está neste aparelho é apagado e não dá para desfazer. Se quiser guardar, faça um backup antes."
        confirmLabel="Apagar tudo"
        danger
        onConfirm={async () => {
          if (account.conta) await account.signOut();
          await mutate((db) => wipeAll(db));
          setWipe(false);
        }}
      />

      <ConfirmSheet
        visible={!!pending}
        onClose={() => setPending(null)}
        title="Restaurar este backup?"
        message={
          pending
            ? `${pending.name}\nFeito em ${formatFull(toISODate(new Date(pending.exportedAt)))}: ${plural(pending.entries, 'registro', 'registros')} e ${plural(pending.foods, 'alimento', 'alimentos')}.\n\nTudo o que está neste aparelho será substituído. Se quiser guardar o atual, faça um backup antes.`
            : undefined
        }
        confirmLabel="Restaurar"
        danger
        onConfirm={restore}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  note: { paddingHorizontal: gutter, paddingTop: space[2] },
});

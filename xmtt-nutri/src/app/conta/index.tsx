/**
 * Conta: backup na nuvem, senha, sair e excluir.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backupLabel } from '@/features/account/backupLabel';
import { useAccount } from '@/state/account';
import { goBack } from '@/state/nav';
import { ListRow, SectionLabel, StackHeader } from '@/ui/blocks';
import { Button } from '@/ui/controls';
import { ConfirmSheet } from '@/ui/dialogs';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';

export default function AccountScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const account = useAccount();
  const [confirmOut, setConfirmOut] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [sending, setSending] = useState(false);

  if (!account.conta) {
    return (
      <View style={[styles.fill, { paddingTop: insets.top }]}>
        <StackHeader title="Conta" />
        <View style={{ padding: gutter, gap: space[3] }}>
          <Text variant="body" tone="secondary">
            {account.expired ? 'A sessão terminou (senha trocada ou conta excluída em outro aparelho). Entre de novo para continuar com o backup.' : 'Você não está numa conta.'}
          </Text>
          <Button label="Entrar" onPress={() => router.replace('/conta/entrar')} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title="Conta" subtitle={account.conta.email} />
      <ScrollView contentContainerStyle={{ paddingBottom: space[10] }}>
        <SectionLabel>Backup na conta</SectionLabel>
        <View style={styles.block}>
          <Text variant="body">{account.syncing ? 'Enviando…' : backupLabel(account.lastBackup)}</Text>
          <Text variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
            Cada alteração no diário é enviada sozinha em alguns segundos, quando houver internet.
          </Text>
          {account.syncError ? (
            <Text variant="footnote" tone="danger" style={{ marginTop: space[1] }}>
              {`Último envio falhou: ${account.syncError}`}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Enviar agora"
              variant="secondary"
              size="sm"
              loading={sending}
              onPress={async () => {
                setSending(true);
                try {
                  await account.backupNow();
                  toast({ message: 'Backup enviado para a conta' });
                } finally {
                  setSending(false);
                }
              }}
            />
            <Button label="Restaurar da conta" variant="ghost" size="sm" onPress={() => setConfirmRestore(true)} />
          </View>
        </View>

        <SectionLabel>Segurança</SectionLabel>
        <ListRow title="Trocar senha" leading={<Icon name="settings" size={19} color={c.textSecondary} />} chevron onPress={() => router.push('/conta/senha')} />
        <ListRow title="Sair da conta" subtitle="Os dados continuam neste aparelho" leading={<Icon name="arrow-down-to-line" size={19} color={c.textSecondary} />} onPress={() => setConfirmOut(true)} />
        <ListRow
          title="Excluir conta"
          subtitle="Apaga a conta, o cadastro e o backup guardados no servidor"
          titleTone="danger"
          leading={<Icon name="trash" size={19} color={c.danger} />}
          chevron
          onPress={() => router.push('/conta/excluir')}
        />
      </ScrollView>

      <ConfirmSheet
        visible={confirmOut}
        onClose={() => setConfirmOut(false)}
        title="Sair da conta?"
        message="O diário continua neste aparelho, mas deixa de ser copiado para a conta."
        confirmLabel="Sair"
        onConfirm={async () => {
          await account.signOut();
          setConfirmOut(false);
          toast({ message: 'Você saiu da conta' });
          goBack();
        }}
      />
      <ConfirmSheet
        visible={confirmRestore}
        onClose={() => setConfirmRestore(false)}
        title="Restaurar o backup da conta?"
        message="Os dados deste aparelho são substituídos pelos do último backup enviado."
        confirmLabel="Restaurar"
        danger
        onConfirm={async () => {
          try {
            const ok = await account.restoreFromCloud();
            toast({ message: ok ? 'Backup restaurado' : 'A conta ainda não tem backup' });
          } catch (e) {
            toast({ message: e instanceof Error ? e.message : 'Não foi possível restaurar.' });
          }
          setConfirmRestore(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: gutter },
  actions: { flexDirection: 'row', gap: space[2], marginTop: space[3], marginLeft: -2 },
});

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

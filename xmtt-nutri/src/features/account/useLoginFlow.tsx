/**
 * O que acontece depois de entrar, criar conta ou redefinir a senha: restaura o backup da
 * conta, pergunta qual diário fica (se os dois existirem) ou segue para o cadastro.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import type { Sessao } from '@/lib/api';
import { useAccount } from '@/state/account';
import { useGate } from '@/state/gate';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/controls';
import { Text } from '@/ui/Text';
import { gutter, space } from '@/ui/theme';

function when(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return ` (enviado em ${p(d.getDate())}/${p(d.getMonth() + 1)} às ${p(d.getHours())}:${p(d.getMinutes())})`;
}

export function useLoginFlow() {
  const account = useAccount();
  const { enterApp } = useGate();
  const [choice, setChoice] = useState<{ backupDate: string | null } | null>(null);
  const [busy, setBusy] = useState<'cloud' | 'local' | null>(null);

  const complete = async (s: Sessao) => {
    const o = await account.finishLogin(s);
    if (o.kind === 'choose') setChoice({ backupDate: o.backupDate });
    else if (o.kind === 'cadastro') router.replace({ pathname: '/cadastro', params: { nome: s.conta.nome } });
    else enterApp();
  };

  const decide = async (useCloud: boolean) => {
    setBusy(useCloud ? 'cloud' : 'local');
    try {
      await account.resolveChoice(useCloud);
      setChoice(null);
      enterApp();
    } finally {
      setBusy(null);
    }
  };

  const sheet = (
    <Sheet visible={!!choice} onClose={() => {}} title="Qual diário fica neste aparelho?">
      <View style={{ paddingHorizontal: gutter, paddingBottom: space[4], gap: space[3] }}>
        <Text variant="callout" tone="secondary">
          {`A conta já tem um backup${when(choice?.backupDate ?? null)} e este aparelho também tem registros. Escolha qual vale; o outro é substituído.`}
        </Text>
        <Button label="Usar o backup da conta" loading={busy === 'cloud'} disabled={!!busy} onPress={() => decide(true)} full />
        <Button label="Manter os dados deste aparelho" variant="secondary" loading={busy === 'local'} disabled={!!busy} onPress={() => decide(false)} full />
      </View>
    </Sheet>
  );

  return { complete, sheet };
}

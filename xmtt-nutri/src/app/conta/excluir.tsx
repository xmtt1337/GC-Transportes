/**
 * Excluir conta: apaga no servidor a conta, o cadastro, as sessões e o backup. O diário
 * deste aparelho continua (dá para apagar em Perfil › Exportar e backup).
 */
import { useState } from 'react';
import { router } from 'expo-router';
import { ApiError } from '@/lib/api';
import { FormError, FormScreen, Lead, PasswordField } from '@/features/account/FormParts';
import { useAccount } from '@/state/account';
import { Button } from '@/ui/controls';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';

export default function DeleteAccountScreen() {
  const account = useAccount();
  const toast = useToast();
  const [senha, setSenha] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setError(null);
    if (!senha) {
      setError('Confirme com a sua senha.');
      return;
    }
    const token = account.token();
    if (!token) return;
    setBusy(true);
    try {
      await account.api.excluirConta(token, senha);
      await account.forget();
      toast({ message: 'Conta excluída' });
      router.replace('/perfil');
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title="Excluir conta" footer={<Button label="Excluir conta" variant="destructive" onPress={remove} loading={busy} full />}>
      <Lead>Apaga do servidor a conta, o cadastro (peso, idade, objetivo), o backup do diário e as sessões em todos os aparelhos. Não dá para desfazer.</Lead>
      <Text variant="callout" tone="secondary">
        O diário que está neste celular continua aqui. Para apagá-lo também, use Perfil › Exportar e backup › Apagar todos os dados.
      </Text>
      <PasswordField label="Senha" value={senha} onChangeText={setSenha} autoComplete="current-password" />
      <FormError message={error} />
    </FormScreen>
  );
}

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

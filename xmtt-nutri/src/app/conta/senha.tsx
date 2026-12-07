/**
 * Trocar senha (os outros aparelhos saem da conta; este continua).
 */
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { FormError, FormScreen, PasswordField } from '@/features/account/FormParts';
import { useAccount } from '@/state/account';
import { goBack } from '@/state/nav';
import { Button } from '@/ui/controls';
import { useToast } from '@/ui/Toast';

export default function ChangePasswordScreen() {
  const account = useAccount();
  const toast = useToast();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setGeneral(null);
    const e: Record<string, string> = {};
    if (!atual) e.atual = 'Informe a senha atual.';
    if (nova.length < 8) e.nova = 'A senha nova precisa ter ao menos 8 caracteres.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const token = account.token();
    if (!token) return;
    setBusy(true);
    try {
      await account.api.trocarSenha(token, atual, nova);
      toast({ message: 'Senha trocada' });
      goBack();
    } catch (err) {
      if (err instanceof ApiError && err.field) setErrors({ [err.field]: err.message });
      else setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title="Trocar senha" footer={<Button label="Salvar" onPress={save} loading={busy} full />}>
      <PasswordField label="Senha atual" value={atual} onChangeText={setAtual} autoComplete="current-password" error={errors.atual} />
      <PasswordField label="Senha nova" value={nova} onChangeText={setNova} autoComplete="new-password" hint="Ao menos 8 caracteres. Os outros aparelhos saem da conta." error={errors.nova} />
      <FormError message={general} />
    </FormScreen>
  );
}

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

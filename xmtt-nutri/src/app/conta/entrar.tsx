/**
 * Entrar: e-mail e senha. Restaura o backup da conta (ou pergunta qual diário fica).
 */
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ApiError } from '@/lib/api';
import { FormError, FormScreen, Lead, PasswordField, SlowHint } from '@/features/account/FormParts';
import { useLoginFlow } from '@/features/account/useLoginFlow';
import { useAccount, wakeServer } from '@/state/account';
import { Button, Field } from '@/ui/controls';

export default function SignInScreen() {
  const { api } = useAccount();
  const flow = useLoginFlow();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(wakeServer, []);

  const submit = async () => {
    setError(null);
    if (!email.trim() || !senha) {
      setError('Informe o e-mail e a senha.');
      return;
    }
    setBusy(true);
    try {
      const s = await api.entrar(email.trim().toLowerCase(), senha);
      await flow.complete(s);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen
      title="Entrar"
      footer={
        <>
          <Button label="Entrar" onPress={submit} loading={busy} full />
          <Button label="Criar conta" variant="ghost" onPress={() => router.replace('/conta/criar')} full />
        </>
      }
    >
      <Lead>Entre para trazer seu cadastro e o diário guardados na conta.</Lead>
      <Field
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
      />
      <PasswordField label="Senha" value={senha} onChangeText={setSenha} autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <SlowHint active={busy} />
      <FormError message={error} />
      <Button label="Esqueci a senha" variant="ghost" size="sm" onPress={() => router.push({ pathname: '/conta/esqueci', params: { email: email.trim() } })} style={{ alignSelf: 'flex-start', marginLeft: -8 }} />
      {flow.sheet}
    </FormScreen>
  );
}

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

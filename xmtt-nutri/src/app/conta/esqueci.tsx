/**
 * Esqueci a senha: código de 6 dígitos por e-mail (vale 15 minutos) e senha nova.
 */
import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ApiError } from '@/lib/api';
import { FormError, FormScreen, Lead, PasswordField, SlowHint } from '@/features/account/FormParts';
import { useLoginFlow } from '@/features/account/useLoginFlow';
import { useAccount, wakeServer } from '@/state/account';
import { Button, Field } from '@/ui/controls';
import { Text } from '@/ui/Text';

export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { api } = useAccount();
  const flow = useLoginFlow();
  const [email, setEmail] = useState(params.email ?? '');
  const [sent, setSent] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [nova, setNova] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(wakeServer, []);

  const send = async () => {
    setError(null);
    if (!email.trim()) {
      setError('Informe o e-mail da conta.');
      return;
    }
    setBusy(true);
    try {
      setSent(await api.pedirCodigo(email.trim().toLowerCase()));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError(null);
    if (!/^\d{6}$/.test(codigo.trim())) {
      setError('O código tem 6 números.');
      return;
    }
    if (nova.length < 8) {
      setError('A senha nova precisa ter ao menos 8 caracteres.');
      return;
    }
    setBusy(true);
    try {
      const s = await api.redefinirSenha(email.trim().toLowerCase(), codigo.trim(), nova);
      await flow.complete(s);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen
      title="Redefinir senha"
      footer={sent ? <Button label="Salvar senha nova" onPress={reset} loading={busy} full /> : <Button label="Enviar código" onPress={send} loading={busy} full />}
    >
      {!sent ? (
        <>
          <Lead>Enviamos um código para o e-mail da conta. Com ele, você cria uma senha nova.</Lead>
          <Field
            label="E-mail"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
          />
        </>
      ) : (
        <>
          <Lead>{`${sent} Confira também a caixa de spam. O código vale 15 minutos.`}</Lead>
          <Field label="Código" value={codigo} onChangeText={setCodigo} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" />
          <PasswordField label="Senha nova" value={nova} onChangeText={setNova} autoComplete="new-password" hint="Ao menos 8 caracteres. Os outros aparelhos saem da conta." />
          <Button label="Reenviar código" variant="ghost" size="sm" onPress={send} disabled={busy} style={{ alignSelf: 'flex-start', marginLeft: -8 }} />
        </>
      )}
      <SlowHint active={busy} />
      <FormError message={error} />
      {!sent ? (
        <Text variant="footnote" tone="tertiary">
          Por segurança, a resposta é a mesma exista ou não uma conta com este e-mail.
        </Text>
      ) : null}
      {flow.sheet}
    </FormScreen>
  );
}

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

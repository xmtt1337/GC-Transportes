/**
 * Criar conta: nome, e-mail e senha. Depois segue para o cadastro (ou direto para o
 * diário, se o aparelho já tem cadastro — os dados dele vão para a conta).
 */
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ApiError } from '@/lib/api';
import { FormError, FormScreen, Lead, PasswordField, SlowHint } from '@/features/account/FormParts';
import { useLoginFlow } from '@/features/account/useLoginFlow';
import { useAccount, wakeServer } from '@/state/account';
import { Button, Field } from '@/ui/controls';
import { Text } from '@/ui/Text';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CreateAccountScreen() {
  const { api } = useAccount();
  const flow = useLoginFlow();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(wakeServer, []);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!nome.trim()) e.nome = 'Informe seu nome.';
    if (!EMAIL.test(email.trim())) e.email = 'Informe um e-mail válido.';
    if (senha.length < 8) e.senha = 'A senha precisa ter ao menos 8 caracteres.';
    setErrors(e);
    setGeneral(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const s = await api.criarConta(nome.trim(), email.trim().toLowerCase(), senha);
      await flow.complete(s);
    } catch (err) {
      if (err instanceof ApiError && err.field) setErrors({ [err.field]: err.message });
      else setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen
      title="Criar conta"
      footer={
        <>
          <Button label="Criar conta" onPress={submit} loading={busy} full />
          <Button label="Já tenho conta" variant="ghost" onPress={() => router.replace('/conta/entrar')} full />
        </>
      }
    >
      <Lead>Com a conta, seu cadastro e uma cópia do diário ficam guardados para você trocar de celular sem perder nada.</Lead>
      <Field label="Nome" value={nome} onChangeText={setNome} autoComplete="name" textContentType="name" maxLength={60} error={errors.nome} returnKeyType="next" />
      <Field
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        error={errors.email}
      />
      <PasswordField label="Senha" value={senha} onChangeText={setSenha} autoComplete="new-password" textContentType="newPassword" hint="Ao menos 8 caracteres." error={errors.senha} />
      <SlowHint active={busy} />
      <FormError message={general} />
      <Text variant="footnote" tone="tertiary">
        Você pode excluir a conta e tudo o que está guardado nela quando quiser, pelo app (Perfil › Conta) ou pela página de exclusão.
      </Text>
      {flow.sheet}
    </FormScreen>
  );
}

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

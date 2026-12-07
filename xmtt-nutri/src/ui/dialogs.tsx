/**
 * Confirmação e pergunta de texto no mesmo visual dos painéis (funciona igual em
 * Android e na versão web usada nos testes).
 */
import { useEffect, useRef, useState } from 'react';
import { View , type TextInputInstance } from 'react-native';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { Button, Field } from './controls';
import { gutter, space } from './theme';

export function ConfirmSheet({
  visible,
  onClose,
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) setBusy(false);
  }, [visible]);
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View style={{ paddingHorizontal: gutter }}>
        {message ? (
          <Text variant="callout" tone="secondary">
            {message}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space[3], marginTop: space[5] }}>
          <Button label="Cancelar" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button
            label={confirmLabel}
            loading={busy}
            style={{ flex: 1 }}
            variant={danger ? 'destructive' : 'primary'}
            onPress={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      </View>
    </Sheet>
  );
}

export function PromptSheet({
  visible,
  onClose,
  title,
  label,
  initial = '',
  placeholder,
  confirmLabel = 'Salvar',
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  label?: string;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
  onConfirm: (value: string) => Promise<void> | void;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<TextInputInstance>(null);
  useEffect(() => {
    if (!visible) return;
    setValue(initial);
    setError(null);
    setBusy(false);
    const t = setTimeout(() => ref.current?.focus(), 260);
    return () => clearTimeout(t);
  }, [visible, initial]);
  const submit = async () => {
    if (!value.trim()) {
      setError('Preencha este campo.');
      return;
    }
    setBusy(true);
    try {
      await onConfirm(value.trim());
    } catch (e: any) {
      setError(e?.message ?? 'Não foi possível salvar.');
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View style={{ paddingHorizontal: gutter }}>
        <Field
          ref={ref}
          label={label}
          value={value}
          onChangeText={(t) => {
            setValue(t);
            setError(null);
          }}
          placeholder={placeholder}
          selectTextOnFocus
          error={error}
          returnKeyType="done"
          onSubmitEditing={submit}
          autoCapitalize="sentences"
        />
        <Button label={confirmLabel} onPress={submit} loading={busy} style={{ marginTop: space[4] }} />
      </View>
    </Sheet>
  );
}

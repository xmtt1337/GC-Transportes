/**
 * Peças das telas de conta e cadastro: moldura com rodapé fixo, campo de senha e lista de
 * opções de escolha única.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StackHeader } from '@/ui/blocks';
import { Field, type FieldProps } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, space } from '@/ui/theme';

export function FormScreen({
  title,
  subtitle,
  onBack,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title={title} subtitle={subtitle} onBack={onBack} />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          {children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, space[3]) }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

export function Lead({ children }: { children: ReactNode }) {
  return (
    <Text variant="body" tone="secondary" style={{ marginBottom: space[1] }}>
      {children}
    </Text>
  );
}

export function PasswordField(props: FieldProps) {
  const c = useColors();
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      trailing={
        <Pressable accessibilityRole="button" onPress={() => setVisible((v) => !v)} hitSlop={10} style={{ marginLeft: space[2] }}>
          <Text variant="calloutMedium" style={{ color: c.accent }}>
            {visible ? 'Ocultar' : 'Mostrar'}
          </Text>
        </Pressable>
      }
    />
  );
}

export interface Option<T extends string | number> {
  value: T;
  label: string;
  detail?: string;
}

/** Opções de escolha única, uma por linha (rótulo + explicação). */
export function OptionList<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: Option<T>[];
  value: T | null;
  onChange: (v: T) => void;
  label?: string;
}) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.options, { borderColor: c.line }]}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={o.detail ? `${o.label}. ${o.detail}` : o.label}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [styles.option, i > 0 && { borderTopWidth: hairline, borderTopColor: c.line }, pressed && { backgroundColor: c.raised }]}
          >
            <View style={[styles.radio, { borderColor: selected ? c.accent : c.lineStrong }]}>
              {selected ? <View style={[styles.radioDot, { backgroundColor: c.accent }]} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text variant={selected ? 'bodyMedium' : 'body'}>{o.label}</Text>
              {o.detail ? (
                <Text variant="footnote" tone="secondary" num>
                  {o.detail}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Linha de destaque com ícone (boas-vindas). */
export function Feature({ icon, title, detail }: { icon: Parameters<typeof Icon>[0]['name']; title: string; detail: string }) {
  const c = useColors();
  return (
    <View style={styles.feature}>
      <Icon name={icon} size={20} color={c.accent} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyMedium">{title}</Text>
        <Text variant="footnote" tone="secondary">
          {detail}
        </Text>
      </View>
    </View>
  );
}

/** Depois de alguns segundos esperando o servidor, explica a demora (servidor acordando). */
export function SlowHint({ active }: { active: boolean }) {
  const [slow, setSlow] = useState(false);
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    setPrevActive(active);
    if (!active) setSlow(false);
  }
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setSlow(true), 5_000);
    return () => clearTimeout(t);
  }, [active]);
  if (!active || !slow) return null;
  return (
    <Text variant="footnote" tone="secondary" accessibilityLiveRegion="polite">
      Conectando ao servidor… quando ele fica um tempo sem uso, a primeira resposta leva até 1 minuto.
    </Text>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text variant="footnote" tone="danger" accessibilityLiveRegion="polite">
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[8], gap: space[4] },
  footer: { paddingHorizontal: gutter, paddingTop: space[3], borderTopWidth: hairline, gap: space[2] },
  options: { borderTopWidth: hairline, borderBottomWidth: hairline, marginHorizontal: -gutter },
  option: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: gutter, paddingVertical: space[3], minHeight: 56 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
});

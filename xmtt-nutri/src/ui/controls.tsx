/**
 * Controles básicos: botões, campos, segmentado, chip, divisor, barra de progresso.
 */
import { forwardRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useColors } from './ThemeProvider';
import { font, hairline, radius, space, tabular, type as typeScale } from './theme';

/* ---------- Botão ---------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'destructive';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  icon?: IconName;
  loading?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, variant = 'primary', size = 'md', icon, loading, full, disabled, style, ...rest }: ButtonProps) {
  const c = useColors();
  const bg: Record<ButtonVariant, [string, string]> = {
    primary: [c.accent, c.accentPressed],
    secondary: [c.raised, c.raised2],
    ghost: ['transparent', c.raised],
    danger: ['transparent', c.raised],
    destructive: [c.raised, c.raised2],
  };
  const fg: Record<ButtonVariant, string> = { primary: c.onAccent, secondary: c.text, ghost: c.accent, danger: c.danger, destructive: c.danger };
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={off}
      {...rest}
      style={({ pressed }) => [
        styles.btn,
        size === 'sm' ? styles.btnSm : styles.btnMd,
        { backgroundColor: bg[variant][pressed ? 1 : 0] },
        variant === 'ghost' || variant === 'danger' ? { paddingHorizontal: size === 'sm' ? space[2] : space[3] } : null,
        full && { alignSelf: 'stretch' },
        off && { opacity: 0.45 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg[variant]} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={size === 'sm' ? 16 : 18} color={fg[variant]} /> : null}
          <Text variant={size === 'sm' ? 'calloutMedium' : 'bodyMedium'} style={{ color: fg[variant], fontFamily: font.semibold }}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/* ---------- Botão de ícone ---------- */

export interface IconButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  icon: IconName;
  label: string;
  color?: string;
  size?: number;
  tone?: 'default' | 'accent';
  style?: StyleProp<ViewStyle>;
  filled?: boolean;
}

export function IconButton({ icon, label, color, size = 20, tone = 'default', style, filled, ...rest }: IconButtonProps) {
  const c = useColors();
  const tint = color ?? (tone === 'accent' ? c.accent : c.text);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      {...rest}
      style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: c.raised }, rest.disabled && { opacity: 0.4 }, style]}
    >
      <Icon name={icon} size={size} color={tint} fill={filled ? tint : undefined} />
    </Pressable>
  );
}

/* ---------- Toque com realce (linhas, itens) ---------- */

export function Touchable({ style, children, ...rest }: PressableProps & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const c = useColors();
  return (
    <Pressable {...rest} style={({ pressed }) => [style, pressed && { backgroundColor: c.raised }]}>
      {children}
    </Pressable>
  );
}

/* ---------- Campo de texto ---------- */

export interface FieldProps extends TextInputProps {
  label?: string;
  suffix?: string;
  hint?: string;
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
  large?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export const Field = forwardRef<TextInputInstance, FieldProps>(function Field(
  { label, suffix, hint, error, containerStyle, large, leading, trailing, style, onFocus, onBlur, ...rest },
  ref,
) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={containerStyle}>
      {label ? (
        <Text variant="caption" tone="secondary" style={styles.fieldLabel}>
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.input,
          large && styles.inputLarge,
          { backgroundColor: c.raised, borderColor: error ? c.danger : focused ? c.accent : 'transparent' },
        ]}
      >
        {leading}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={c.textTertiary}
          selectionColor={c.accent}
          cursorColor={c.accent}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
          style={[
            large ? typeScale.title : typeScale.body,
            styles.inputText,
            { color: c.text },
            rest.keyboardType === 'decimal-pad' || rest.keyboardType === 'number-pad' ? tabular : null,
            leading ? { marginLeft: space[2] } : null,
            style,
          ]}
        />
        {suffix ? (
          <Text variant={large ? 'bodyMedium' : 'callout'} tone="tertiary" style={{ marginLeft: space[2] }}>
            {suffix}
          </Text>
        ) : null}
        {trailing}
      </View>
      {error ? (
        <Text variant="footnote" tone="danger" style={styles.fieldNote}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="footnote" tone="tertiary" style={styles.fieldNote}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

/* ---------- Segmentado ---------- */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
  size = 'md',
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
  size?: 'md' | 'sm';
}) {
  const c = useColors();
  return (
    <View style={[styles.segment, { backgroundColor: c.raised }, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, size === 'sm' && { height: 28 }, on && { backgroundColor: c.raised2 }]}
          >
            <Text variant={size === 'sm' ? 'caption' : 'calloutMedium'} tone={on ? 'primary' : 'secondary'} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------- Chip ---------- */

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { borderColor: selected ? c.accent : c.lineStrong, backgroundColor: selected ? c.accentSoft : pressed ? c.raised : 'transparent' },
      ]}
    >
      {icon ? <Icon name={icon} size={14} color={selected ? c.accent : c.textSecondary} /> : null}
      <Text variant="calloutMedium" num tone={selected ? 'accent' : 'primary'}>
        {label}
      </Text>
    </Pressable>
  );
}

/* ---------- Divisor ---------- */

export function Divider({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ height: hairline, backgroundColor: c.line, marginLeft: inset }, style]} />;
}

/* ---------- Barra de progresso ---------- */

export function ProgressBar({ value, color, height = 4, style }: { value: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: c.line, overflow: 'hidden' }, style]}>
      <View style={{ width: `${v * 100}%`, height: '100%', borderRadius: height / 2, backgroundColor: color ?? c.accent }} />
    </View>
  );
}

/* ---------- Interruptor simples (linha com check) ---------- */

export function CheckRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.checkRow, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.checkBox, { borderColor: value ? c.accent : c.lineStrong, backgroundColor: value ? c.accent : 'transparent' }]}>
        {value ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.5} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="body">{label}</Text>
        {hint ? (
          <Text variant="footnote" tone="tertiary">
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    borderRadius: radius.md,
  },
  btnMd: { height: 48, paddingHorizontal: space[5] },
  btnSm: { height: 36, paddingHorizontal: space[4] },
  iconBtn: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { marginBottom: 6 },
  fieldNote: { marginTop: 6 },
  input: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[3],
  },
  inputLarge: { minHeight: 56 },
  inputText: { flex: 1, paddingVertical: 10, paddingHorizontal: 0, outlineStyle: 'none' as any, minWidth: 0 },
  segment: { flexDirection: 'row', borderRadius: radius.md, padding: 2 },
  segmentItem: { flex: 1, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2] },
  chip: {
    height: 32,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[2] },
  checkBox: { width: 20, height: 20, borderRadius: radius.xs, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});

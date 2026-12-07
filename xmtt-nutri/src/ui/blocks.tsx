/**
 * Blocos de tela: cabeçalhos, linhas de lista, rótulos de seção, estados vazio e de carregamento.
 */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Button, IconButton } from './controls';
import { useColors } from './ThemeProvider';
import { gutter, radius, space } from './theme';

/** Cabeçalho de telas empilhadas (voltar/fechar + título + ações). */
export function StackHeader({
  title,
  subtitle,
  close,
  right,
  onBack,
}: {
  title: string;
  subtitle?: string;
  close?: boolean;
  right?: ReactNode;
  onBack?: () => void;
}) {
  return (
    <View style={styles.stackHeader}>
      <IconButton
        icon={close ? 'x' : 'chevron-left'}
        label={close ? 'Fechar' : 'Voltar'}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        size={22}
        style={{ marginLeft: -8 }}
      />
      <View style={{ flex: 1, marginLeft: space[1] }}>
        <Text variant="headline" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" tone="secondary" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

/** Título de tela principal (abas). */
export function TabHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.tabHeader}>
      <Text variant="title" style={{ flex: 1 }}>
        {title}
      </Text>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

export function SectionLabel({ children, right, style }: { children: string; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.sectionLabel, style]}>
      <Text variant="label" tone="tertiary" style={{ flex: 1 }}>
        {children}
      </Text>
      {right}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  chevron,
  style,
  titleTone,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  style?: StyleProp<ViewStyle>;
  titleTone?: 'primary' | 'danger' | 'accent';
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const content = (
    <>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="body" tone={titleTone ?? 'primary'} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" tone="secondary" numberOfLines={2} style={{ marginTop: 1 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {chevron ? <Icon name="chevron-right" size={18} color={c.textTertiary} /> : null}
    </>
  );
  if (!onPress) return <View style={[styles.row, style]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, style, pressed && { backgroundColor: c.raised }]}
    >
      {content}
    </Pressable>
  );
}

/** Ícone do alimento em um quadrado discreto; foto do produto quando houver. */
export function FoodIcon({ icon, imageUrl, size = 34 }: { icon: string; imageUrl?: string | null; size?: number }) {
  const c = useColors();
  return (
    <View style={[styles.foodIcon, { width: size, height: size, backgroundColor: c.raised }]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={{ width: size, height: size }} contentFit="cover" cachePolicy="disk" transition={120} />
      ) : (
        <Icon name={icon} size={Math.round(size * 0.5)} color={c.textSecondary} />
      )}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  action,
  compact,
}: {
  icon: IconName;
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void; icon?: IconName };
  compact?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.empty, compact && { paddingVertical: space[6] }]}>
      <Icon name={icon} size={22} color={c.textTertiary} />
      <Text variant="headline" align="center" style={{ marginTop: space[3] }}>
        {title}
      </Text>
      {message ? (
        <Text variant="callout" tone="secondary" align="center" style={{ marginTop: space[1], maxWidth: 300 }}>
          {message}
        </Text>
      ) : null}
      {action ? (
        <Button label={action.label} icon={action.icon} variant="secondary" size="sm" onPress={action.onPress} style={{ marginTop: space[4] }} />
      ) : null}
    </View>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const c = useColors();
  return (
    <View style={styles.loading}>
      <ActivityIndicator size="small" color={c.textTertiary} />
      {label ? (
        <Text variant="footnote" tone="tertiary">
          {label}
        </Text>
      ) : null}
    </View>
  );
}

/** Rótulo pequeno de origem do dado (TACO, Rótulo, Estimado...). */
export function SourceTag({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'warning' }) {
  const c = useColors();
  return (
    <View style={[styles.tag, { borderColor: tone === 'warning' ? c.warning : c.lineStrong }]}>
      <Text variant="caption" style={{ fontSize: 10.5, lineHeight: 13, color: tone === 'warning' ? c.warning : c.textSecondary }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: gutter,
    height: 56,
  },
  tabHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: gutter,
    paddingTop: space[2],
    height: 56,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', marginRight: -8 },
  sectionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: gutter,
    paddingTop: space[6],
    paddingBottom: space[2],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: 54,
    paddingHorizontal: gutter,
    paddingVertical: space[2],
  },
  foodIcon: {
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  empty: { alignItems: 'center', paddingVertical: space[10], paddingHorizontal: gutter },
  loading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingVertical: space[6] },
  tag: {
    borderWidth: 1,
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
});

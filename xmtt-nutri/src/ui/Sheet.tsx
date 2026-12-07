/**
 * Painel inferior (bottom sheet) usado para quantidade, confirmações e escolhas rápidas.
 * Animação curta (200 ms), fecha tocando fora ou no voltar do Android.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { IconButton } from './controls';
import { useColors } from './ThemeProvider';
import { gutter, motion, radius, space } from './theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /** conteúdo longo rola dentro do painel */
  scroll?: boolean;
  footer?: ReactNode;
}

export function Sheet({ visible, onClose, title, subtitle, children, scroll, footer }: SheetProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      anim.setValue(0);
      Animated.timing(anim, { toValue: 1, duration: motion.base, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(anim, { toValue: 0, duration: motion.fast, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(
        ({ finished }) => finished && setMounted(false),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!mounted) return null;

  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [320, 0] });
  const body = scroll ? (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: space[2] }}>
      {children}
    </ScrollView>
  ) : (
    children
  );

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay, opacity: anim }]}>
          <Pressable style={styles.fill} onPress={onClose} accessibilityLabel="Fechar" />
        </Animated.View>
        <View style={styles.fill} pointerEvents="box-none" />
        <Animated.View
          style={[
            styles.panel,
            { backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, space[3]) + space[2], transform: [{ translateY }] },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: c.raised2 }]} />
          {title ? (
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text variant="headline">{title}</Text>
                {subtitle ? (
                  <Text variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <IconButton icon="x" label="Fechar" onPress={onClose} size={20} style={{ marginRight: -8 }} />
            </View>
          ) : null}
          {body}
          {footer}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Lista de ações (menu) dentro de um Sheet. */
export function SheetAction({
  label,
  icon,
  onPress,
  danger,
  hint,
}: {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  danger?: boolean;
  hint?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { backgroundColor: c.raised }]}
    >
      {icon}
      <View style={{ flex: 1 }}>
        <Text variant="body" tone={danger ? 'danger' : 'primary'}>
          {label}
        </Text>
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
  fill: { flex: 1 },
  panel: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: space[2],
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: space[2] },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: gutter,
    paddingTop: space[1],
    paddingBottom: space[3],
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: 52,
    paddingHorizontal: gutter,
  },
});

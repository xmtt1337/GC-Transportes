/**
 * Escolha de ícone e de categoria do alimento (painéis inferiores).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { CATEGORIES, ICON_KEYS } from '@/lib/categories';
import { Sheet } from '@/ui/Sheet';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, radius, space } from '@/ui/theme';

export function IconPickerSheet({
  visible,
  onClose,
  value,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  value: string;
  onPick: (icon: string) => void;
}) {
  const c = useColors();
  return (
    <Sheet visible={visible} onClose={onClose} title="Ícone" scroll>
      <View style={styles.grid}>
        {ICON_KEYS.map((k) => {
          const on = k === value;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={`Ícone ${k}`}
              accessibilityState={{ selected: on }}
              onPress={() => {
                onPick(k);
                onClose();
              }}
              style={({ pressed }) => [
                styles.cell,
                { backgroundColor: on ? c.accentSoft : pressed ? c.raised2 : c.raised, borderColor: on ? c.accent : 'transparent' },
              ]}
            >
              <Icon name={k} size={22} color={on ? c.accent : c.textSecondary} />
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

export function CategoryPickerSheet({
  visible,
  onClose,
  value,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  value: string;
  onPick: (key: string) => void;
}) {
  const c = useColors();
  return (
    <Sheet visible={visible} onClose={onClose} title="Categoria" scroll>
      {CATEGORIES.map((cat) => {
        const on = cat.key === value;
        return (
          <Pressable
            key={cat.key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => {
              onPick(cat.key);
              onClose();
            }}
            style={({ pressed }) => [styles.catRow, pressed && { backgroundColor: c.raised }]}
          >
            <Icon name={cat.icon} size={18} color={on ? c.accent : c.textSecondary} />
            <Text variant="body" tone={on ? 'accent' : 'primary'} style={{ flex: 1 }}>
              {cat.label}
            </Text>
            {on ? <Icon name="check" size={18} color={c.accent} /> : null}
          </Pressable>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], paddingHorizontal: gutter, paddingBottom: space[2] },
  cell: { width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: gutter, minHeight: 48 },
});

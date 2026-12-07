/**
 * Uma refeição no diário: horário em coluna fixa, nome, totais e os alimentos em linhas.
 */
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { fmtGrams, fmtKcal } from '@/lib/format';
import { sumNutrients } from '@/lib/nutrition';
import type { Entry, Meal } from '@/lib/types';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/controls';
import { FoodIcon } from '@/ui/blocks';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, space } from '@/ui/theme';
import { quantityText } from '../food/labels';

export const TIME_COL = 52;

interface Props {
  meal: Meal;
  entries: Entry[];
  onAdd: (meal: Meal) => void;
  onMenu: (meal: Meal) => void;
  onEntry: (entry: Entry) => void;
}

export const MealSection = memo(function MealSection({ meal, entries, onAdd, onMenu, onEntry }: Props) {
  const c = useColors();
  const t = entries.length ? sumNutrients(entries.map((e) => e.total)) : null;

  return (
    <View style={[styles.section, { borderTopColor: c.line }, entries.length > 0 && { paddingBottom: space[2] }]}>
      <View style={styles.header}>
        <Text variant="footnote" tone="tertiary" num style={styles.time}>
          {meal.time}
        </Text>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline" numberOfLines={1}>
            {meal.name}
          </Text>
          {t ? (
            <Text variant="footnote" tone="secondary" num numberOfLines={1} style={{ marginTop: 1 }}>
              {`P ${fmtGrams(t.protein)} · C ${fmtGrams(t.carbs)} · G ${fmtGrams(t.fat)}`}
            </Text>
          ) : null}
        </View>
        <Text variant="bodyMedium" num tone={t ? 'primary' : 'tertiary'} style={{ marginLeft: space[2] }}>
          {t ? fmtKcal(t.kcal) : '—'}
        </Text>
        <IconButton icon="ellipsis" label={`Opções de ${meal.name}`} onPress={() => onMenu(meal)} size={18} color={c.textTertiary} style={{ marginLeft: 2 }} />
        <IconButton icon="plus" label={`Adicionar alimento em ${meal.name}`} tone="accent" onPress={() => onAdd(meal)} size={22} style={{ marginRight: -8 }} />
      </View>

      {entries.map((e) => (
        <Pressable
          key={e.id}
          accessibilityRole="button"
          accessibilityLabel={`${e.name}, ${quantityText(e)}, ${fmtKcal(e.total.kcal)} quilocalorias. Editar`}
          onPress={() => onEntry(e)}
          style={({ pressed }) => [styles.entry, pressed && { backgroundColor: c.raised }]}
        >
          <View style={{ width: TIME_COL - space[3] }} />
          <FoodIcon icon={e.icon} size={30} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="body" numberOfLines={1}>
              {e.name}
            </Text>
            <Text variant="footnote" tone="secondary" num numberOfLines={1}>
              {quantityText(e)}
            </Text>
          </View>
          <Text variant="callout" num tone={e.total.kcal == null ? 'tertiary' : 'primary'}>
            {fmtKcal(e.total.kcal)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  section: { borderTopWidth: hairline },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: gutter,
    paddingRight: gutter,
    paddingTop: space[3],
    paddingBottom: space[2],
    minHeight: 56,
  },
  time: { width: TIME_COL, paddingTop: 1 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingLeft: gutter,
    paddingRight: gutter,
    minHeight: 52,
    paddingVertical: 6,
  },
});

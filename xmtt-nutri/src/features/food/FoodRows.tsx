/**
 * Linhas de resultado de alimento (meus alimentos, TACO, Open Food Facts).
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { fmtGrams, fmtKcal, fmtNumber, plural } from '@/lib/format';
import type { Food, Nutrients } from '@/lib/types';
import type { RefFood } from '@/lib/reference';
import type { OffProduct } from '@/lib/off';
import { suggestIcon } from '@/lib/categories';
import { Text } from '@/ui/Text';
import { FoodIcon, SourceTag } from '@/ui/blocks';
import { IconButton } from '@/ui/controls';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';
import { basisLabel, pluralize, shortSource } from './labels';

function macroLine(n: Nutrients): string {
  return `${fmtKcal(n.kcal)} kcal · P ${fmtGrams(n.protein)} · C ${fmtGrams(n.carbs)} · G ${fmtGrams(n.fat)}`;
}

function Row({
  icon,
  imageUrl,
  title,
  line1,
  line2,
  tags,
  onPress,
  quickAdd,
  accessibilityLabel,
}: {
  icon: string;
  imageUrl?: string | null;
  title: string;
  line1?: string | null;
  line2: string;
  tags?: { label: string; warn?: boolean }[];
  onPress: () => void;
  quickAdd?: { label: string; onPress: () => void };
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const [pressed, setPressed] = useState(false);
  return (
    <View style={[styles.row, pressed && { backgroundColor: c.raised }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        onPress={onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={styles.main}
      >
        <FoodIcon icon={icon} imageUrl={imageUrl} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="body" numberOfLines={2}>
            {title}
          </Text>
          {line1 || tags?.length ? (
            <View style={styles.meta}>
              {line1 ? (
                <Text variant="footnote" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {line1}
                </Text>
              ) : null}
              {tags?.map((t) => <SourceTag key={t.label} label={t.label} tone={t.warn ? 'warning' : 'neutral'} />)}
            </View>
          ) : null}
          <Text variant="footnote" tone="tertiary" num numberOfLines={1} style={{ marginTop: 2 }}>
            {line2}
          </Text>
        </View>
      </Pressable>
      {quickAdd ? (
        <IconButton icon="plus" label={quickAdd.label} tone="accent" onPress={quickAdd.onPress} style={{ marginRight: -8 }} />
      ) : null}
    </View>
  );
}

export function LocalFoodRow({
  food,
  onPress,
  quickAdd,
  detail,
}: {
  food: Food;
  onPress: () => void;
  quickAdd?: { label: string; onPress: () => void };
  detail?: string;
}) {
  const tags: { label: string; warn?: boolean }[] = [{ label: shortSource(food.source) }];
  if (food.isEstimate) tags.push({ label: 'Estimado', warn: true });
  return (
    <Row
      icon={food.icon}
      imageUrl={food.imageUrl}
      title={food.name}
      line1={detail ?? food.brand}
      line2={`${macroLine(food)} ${basisLabel(food)}`}
      tags={tags}
      onPress={onPress}
      quickAdd={quickAdd}
    />
  );
}

export function TacoRow({ item, onPress }: { item: RefFood; onPress: () => void }) {
  return (
    <Row
      icon={suggestIcon(item.name, item.category)}
      title={item.name}
      line2={`${macroLine(item)} por 100 g`}
      tags={item.kcal == null ? [{ label: 'Sem dados', warn: true }] : undefined}
      onPress={onPress}
    />
  );
}

export function OffRow({ product, onPress }: { product: OffProduct; onPress: () => void }) {
  const tags: { label: string; warn?: boolean }[] = [];
  if (product.quality === 'incompleto') tags.push({ label: 'Incompleto', warn: true });
  if (product.quality === 'inconsistente') tags.push({ label: 'Conferir', warn: true });
  if (product.quality === 'duvidoso') tags.push({ label: 'Duvidoso', warn: true });
  const extra = [product.brand, product.quantityText, product.variants ? `+${plural(product.variants, 'embalagem', 'embalagens')}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Row
      icon={suggestIcon(product.name, 'industrializados')}
      imageUrl={product.imageUrl}
      title={product.name}
      line1={extra || null}
      line2={`${macroLine(product.per100)} por 100 ${product.refUnit}`}
      tags={tags}
      onPress={onPress}
    />
  );
}

export function recentDetail(q: number, unit: string, measureCount: number | null, measureLabel: string | null): string {
  if (measureCount != null && measureLabel) return `Último: ${fmtNumber(measureCount, 2)} ${pluralize(measureLabel, measureCount)}`;
  return `Último: ${fmtNumber(q, 1)} ${unit}`;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: gutter },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 10, minHeight: 60 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
});

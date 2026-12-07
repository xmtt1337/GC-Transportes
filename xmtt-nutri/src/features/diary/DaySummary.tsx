/**
 * Resumo do dia: calorias (consumido / meta / restante), os três macros em colunas
 * e uma linha com a distribuição de energia e quantas refeições têm registro.
 */
import { StyleSheet, View } from 'react-native';
import { fmtGrams, fmtKcal, fmtPercent, plural } from '@/lib/format';
import { macroSplit, progress } from '@/lib/nutrition';
import type { Goals, Totals } from '@/lib/types';
import { Text } from '@/ui/Text';
import { ProgressBar } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';

export function DaySummary({ totals, goals, mealsWithFood, mealCount }: { totals: Totals; goals: Goals; mealsWithFood: number; mealCount: number }) {
  const c = useColors();
  const left = goals.kcal - totals.kcal;
  const split = macroSplit(totals);
  const unknown = Math.max(totals.unknown.kcal, totals.unknown.protein, totals.unknown.carbs, totals.unknown.fat);

  return (
    <View style={styles.wrap}>
      <View style={styles.kcalRow}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', flexShrink: 1 }}>
          <Text variant="display" num accessibilityLabel={`${fmtKcal(totals.kcal)} quilocalorias consumidas`}>
            {fmtKcal(totals.kcal)}
          </Text>
          <Text variant="callout" tone="secondary" num style={{ marginLeft: 6 }}>
            / {fmtKcal(goals.kcal)} kcal
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="caption" tone="tertiary">
            {left >= 0 ? 'Restam' : 'Acima da meta'}
          </Text>
          <Text variant="headline" num tone={left >= 0 ? 'primary' : 'secondary'}>
            {left >= 0 ? fmtKcal(left) : `+${fmtKcal(-left)}`}
          </Text>
        </View>
      </View>
      <ProgressBar value={progress(totals.kcal, goals.kcal)} style={{ marginTop: space[3] }} />

      <View style={styles.macros}>
        <MacroColumn label="Proteína" value={totals.protein} goal={goals.protein} color={c.protein} />
        <MacroColumn label="Carboidratos" value={totals.carbs} goal={goals.carbs} color={c.carbs} />
        <MacroColumn label="Gorduras" value={totals.fat} goal={goals.fat} color={c.fat} />
      </View>

      <View style={styles.meta}>
        <View style={styles.split}>
          {split ? (
            <>
              <View style={styles.splitBar}>
                <View style={{ flex: split.protein, backgroundColor: c.protein }} />
                <View style={{ flex: split.carbs, backgroundColor: c.carbs }} />
                <View style={{ flex: split.fat, backgroundColor: c.fat }} />
              </View>
              <Text variant="footnote" tone="secondary" num>
                {`P ${fmtPercent(split.protein)} · C ${fmtPercent(split.carbs)} · G ${fmtPercent(split.fat)}`}
              </Text>
            </>
          ) : (
            <Text variant="footnote" tone="tertiary" numberOfLines={1}>
              Nada registrado ainda
            </Text>
          )}
        </View>
        <Text variant="footnote" tone="secondary" num numberOfLines={1}>
          {`${mealsWithFood} de ${mealCount} refeições`}
        </Text>
      </View>

      {unknown > 0 ? (
        <View style={styles.warn}>
          <Icon name="alert" size={14} color={c.warning} />
          <Text variant="footnote" tone="warning" style={{ flex: 1 }}>
            {`${plural(unknown, 'item tem', 'itens têm')} valores desconhecidos, que não entram nos totais.`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function MacroColumn({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  const left = goal - value;
  return (
    <View style={styles.col}>
      <Text variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 3 }}>
        <Text variant="bodyMedium" num>
          {fmtGrams(value)}
        </Text>
        <Text variant="footnote" tone="tertiary" num>
          {` / ${fmtGrams(goal)} g`}
        </Text>
      </View>
      <ProgressBar value={progress(value, goal)} color={color} height={3} style={{ marginTop: 6 }} />
      <Text variant="footnote" tone={left > 0 ? 'tertiary' : 'accent'} num style={{ marginTop: 5 }}>
        {left > 0 ? `faltam ${fmtGrams(left)} g` : left === 0 ? 'meta atingida' : `+${fmtGrams(-left)} g`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[4] },
  kcalRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space[3] },
  macros: { flexDirection: 'row', gap: space[5], marginTop: space[5] },
  col: { flex: 1, minWidth: 0 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space[4], gap: space[3] },
  split: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexShrink: 1 },
  splitBar: { flexDirection: 'row', width: 44, height: 6, borderRadius: 1, overflow: 'hidden' },
  warn: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: space[3] },
});

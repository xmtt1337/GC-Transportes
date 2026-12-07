/**
 * Recomendação do dia, logo abaixo do resumo: só aparece quando a meta não fecha (nem
 * contando o que a pessoa costuma comer nas próximas refeições). Sugere alimentos que fazem
 * sentido em cada refeição, com porções realistas; num toque, registra a sugestão.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { foodForSuggestion, loadCoach } from '@/db/coach';
import { addEntry, deleteEntry } from '@/db/entries';
import type { CoachSuggestion } from '@/lib/coach';
import { todayISO } from '@/lib/dates';
import { fmtNumber } from '@/lib/format';
import { useMutation, useQuery } from '@/state/data';
import { Button, IconButton } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, space } from '@/ui/theme';

const MACRO_LABEL = { protein: 'proteína', carbs: 'carboidrato', fat: 'gordura', kcal: 'calorias' } as const;

function addsLine(s: Extract<CoachSuggestion, { kind: 'add' }>): string {
  const parts = [`+${fmtNumber(s.adds.kcal, 0)} kcal`];
  if (s.adds.protein >= 3) parts.unshift(`+${fmtNumber(s.adds.protein, 0)} g de proteína`);
  else if (s.reason !== 'kcal') parts.unshift(`+${fmtNumber(s.adds[s.reason], 0)} g de ${MACRO_LABEL[s.reason]}`);
  return parts.join(' · ');
}

export function DayCoach({ date }: { date: string }) {
  const c = useColors();
  const mutate = useMutation();
  const toast = useToast();
  const today = todayISO();
  const q = useQuery((db) => loadCoach(db, date, new Date(), today), [date, today]);
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const advice = q.data?.advice;
  if (!advice || hiddenFor === `${date}|${advice.title}`) return null;

  const add = async (s: Extract<CoachSuggestion, { kind: 'add' }>, i: number) => {
    setBusy(i);
    try {
      const entryId = await mutate(async (db) => {
        const food = await foodForSuggestion(db, s.food);
        if (!food) throw new Error('Alimento não encontrado.');
        const measureCount = s.food.piece && food.measureAmount === s.food.piece.amount ? s.amount / s.food.piece.amount : null;
        return addEntry(db, { date, mealId: s.mealId, food, quantity: s.amount, measureCount });
      });
      toast({
        message: `${s.text} em ${s.mealName}`,
        action: { label: 'Desfazer', onPress: () => mutate((db) => deleteEntry(db, entryId)) },
      });
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : 'Não foi possível adicionar.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.wrap, { borderColor: c.line }]} accessibilityRole="summary">
      <View style={styles.head}>
        <Icon name={advice.tone === 'over' ? 'warning' : 'target'} size={17} color={c.warning} />
        <View style={{ flex: 1 }}>
          <Text variant="calloutMedium">{advice.title}</Text>
          <Text variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
            {advice.detail}
          </Text>
        </View>
        <IconButton icon="x" label="Ocultar sugestão" size={16} onPress={() => setHiddenFor(`${date}|${advice.title}`)} style={{ marginRight: -8, marginTop: -6 }} />
      </View>
      {advice.suggestions.map((s, i) => (
        <View key={`${s.kind}-${s.mealId}-${i}`} style={[styles.row, { borderTopColor: c.line }]}>
          <View style={{ flex: 1 }}>
            <Text variant="caption" tone="tertiary">
              {s.mealName}
            </Text>
            <Text variant="callout" style={{ marginTop: 1 }}>
              {s.text}
            </Text>
            {s.kind === 'add' ? (
              <Text variant="footnote" tone="secondary" num style={{ marginTop: 1 }}>
                {addsLine(s)}
              </Text>
            ) : null}
          </View>
          {s.kind === 'add' && !advice.forNextDays ? (
            <Button label="Adicionar" variant="ghost" size="sm" loading={busy === i} onPress={() => add(s, i)} accessibilityLabel={`Adicionar ${s.text} em ${s.mealName}`} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space[2], marginBottom: space[2], borderTopWidth: hairline, borderBottomWidth: hairline, paddingHorizontal: gutter, paddingVertical: space[3] },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[3], paddingTop: space[3], borderTopWidth: hairline, marginLeft: 25 },
});

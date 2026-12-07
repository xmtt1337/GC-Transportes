/**
 * Metas diárias. Cada alteração vale a partir de uma data: os dias anteriores
 * continuam comparados com a meta que valia na época.
 */
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { goBack } from '@/state/nav';
import { bodyOf, getGoals, getProfile, goalTimeline, latestWeights, setGoals } from '@/db/profile';
import { GOALS_EPOCH } from '@/db/schema';
import { calculatePlan } from '@/lib/plan';
import { formatFull, formatShort, todayISO } from '@/lib/dates';
import { fmtKcal, fmtNumber, parseDecimal, toInputText } from '@/lib/format';
import { atwaterKcal, macroSplit } from '@/lib/nutrition';
import { useMutation, useQuery } from '@/state/data';
import { CalendarSheet } from '@/features/calendar/CalendarSheet';
import { SectionLabel, StackHeader } from '@/ui/blocks';
import { Button, Chip, Field } from '@/ui/controls';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, space } from '@/ui/theme';

const FIELDS = [
  { key: 'kcal', label: 'Calorias', unit: 'kcal' },
  { key: 'protein', label: 'Proteína', unit: 'g' },
  { key: 'carbs', label: 'Carboidratos', unit: 'g' },
  { key: 'fat', label: 'Gorduras', unit: 'g' },
] as const;
type Key = (typeof FIELDS)[number]['key'];

export default function GoalsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const mutate = useMutation();
  const toast = useToast();
  const today = todayISO();
  const q = useQuery(
    async (db) => {
      const [goals, timeline, profile, weights] = await Promise.all([getGoals(db, today), goalTimeline(db), getProfile(db), latestWeights(db, 1)]);
      const plan = profile && weights[0] ? calculatePlan(bodyOf(profile, weights[0].weightKg, today)) : null;
      return { goals, timeline, plan, weightKg: weights[0]?.weightKg ?? null };
    },
    [today],
  );
  const [text, setText] = useState<Record<Key, string> | null>(null);
  const [from, setFrom] = useState(today);
  const [calendar, setCalendar] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.data && !text) {
      const g = q.data.goals;
      setText({ kcal: toInputText(g.kcal, 0), protein: toInputText(g.protein, 1), carbs: toInputText(g.carbs, 1), fat: toInputText(g.fat, 1) });
    }
  }, [q.data, text]);

  const values = text
    ? (Object.fromEntries(FIELDS.map((f) => [f.key, parseDecimal(text[f.key])])) as Record<Key, number | null>)
    : null;
  const errors: Partial<Record<Key, string>> = {};
  if (values) {
    for (const f of FIELDS) {
      const v = values[f.key];
      if (v == null || !(v > 0)) errors[f.key] = 'Informe um valor maior que zero.';
      else if (f.key === 'kcal' && v > 15000) errors[f.key] = 'Valor alto demais.';
      else if (f.key !== 'kcal' && v > 2000) errors[f.key] = 'Valor alto demais.';
    }
  }
  const valid = values && !Object.keys(errors).length;
  const fromMacros = values && values.protein != null && values.carbs != null && values.fat != null ? atwaterKcal(values) : null;
  const split = values && valid ? macroSplit({ protein: values.protein!, carbs: values.carbs!, fat: values.fat! }) : null;
  const gap = fromMacros != null && values?.kcal != null ? fromMacros - values.kcal : null;

  const save = async () => {
    setShowErrors(true);
    if (!valid || !values) return;
    setBusy(true);
    try {
      await mutate((db) => setGoals(db, { kcal: values.kcal!, protein: values.protein!, carbs: values.carbs!, fat: values.fat! }, from));
      toast({ message: from === today ? 'Metas salvas a partir de hoje' : `Metas salvas a partir de ${formatShort(from)}` });
      goBack();
    } finally {
      setBusy(false);
    }
  };

  const periods = [...(q.data?.timeline ?? [])].reverse();

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title="Metas diárias" />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space[8] }}>
          {text ? (
            <View style={[styles.table, { borderColor: c.line }]}>
              {FIELDS.map((f, i) => (
                <View key={f.key} style={[styles.row, i > 0 && { borderTopWidth: hairline, borderTopColor: c.line }]}>
                  <View style={{ flex: 1 }}>
                    <Text variant="body">{f.label}</Text>
                    {showErrors && errors[f.key] ? (
                      <Text variant="footnote" tone="danger">
                        {errors[f.key]}
                      </Text>
                    ) : null}
                  </View>
                  <Field
                    containerStyle={{ width: 140 }}
                    keyboardType="decimal-pad"
                    value={text[f.key]}
                    onChangeText={(t) => setText({ ...text, [f.key]: t })}
                    suffix={f.unit}
                    style={{ textAlign: 'right' }}
                    accessibilityLabel={`${f.label} em ${f.unit}`}
                  />
                </View>
              ))}
            </View>
          ) : null}

          {split ? (
            <Text variant="footnote" tone="secondary" num style={styles.note}>
              {`Distribuição pelos macros: P ${fmtNumber(split.protein * 100, 0)}% · C ${fmtNumber(split.carbs * 100, 0)}% · G ${fmtNumber(split.fat * 100, 0)}%`}
            </Text>
          ) : null}
          {gap != null && Math.abs(gap) >= 50 ? (
            <Text variant="footnote" tone="tertiary" num style={styles.noteTight}>
              {`Os macros somam ≈ ${fmtKcal(fromMacros)} kcal (${gap > 0 ? '+' : '−'}${fmtKcal(Math.abs(gap))} em relação à meta de calorias).`}
            </Text>
          ) : null}

          <SectionLabel>Vale a partir de</SectionLabel>
          <View style={styles.chips}>
            <Chip label="Hoje" selected={from === today} onPress={() => setFrom(today)} />
            <Chip label={from !== today ? formatShort(from) : 'Outra data'} icon="calendar" selected={from !== today} onPress={() => setCalendar(true)} />
          </View>
          <Text variant="footnote" tone="tertiary" style={styles.note}>
            Dias anteriores continuam comparados com a meta que valia na época.
          </Text>

          {q.data?.plan ? (
            <View style={styles.actions}>
              <Button
                label="Recalcular pelo cadastro"
                variant="ghost"
                size="sm"
                onPress={() => {
                  const p = q.data!.plan!;
                  setText({ kcal: String(p.kcal), protein: String(p.protein), carbs: String(p.carbs), fat: String(p.fat) });
                  toast({ message: `Calculado com ${fmtNumber(q.data!.weightKg!, 1)} kg. Confira e salve.` });
                }}
              />
              <Button label="Editar cadastro" variant="ghost" size="sm" onPress={() => router.push('/cadastro')} />
            </View>
          ) : null}

          {periods.length > 1 ? (
            <>
              <SectionLabel>Histórico de metas</SectionLabel>
              {periods.map((p) => (
                <View key={p.startDate} style={styles.period}>
                  <Text variant="callout" tone="secondary" style={{ width: 112 }}>
                    {p.startDate === GOALS_EPOCH ? 'Início' : `desde ${formatFull(p.startDate)}`}
                  </Text>
                  <Text variant="callout" num style={{ flex: 1 }}>
                    {`${fmtKcal(p.kcal)} kcal · ${fmtNumber(p.protein)} / ${fmtNumber(p.carbs)} / ${fmtNumber(p.fat)} g`}
                  </Text>
                </View>
              ))}
            </>
          ) : null}
        </ScrollView>
        <View style={[styles.footer, { borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, space[3]) }]}>
          <Button label="Salvar metas" onPress={save} loading={busy} full />
        </View>
      </KeyboardAvoidingView>
      <CalendarSheet
        visible={calendar}
        onClose={() => setCalendar(false)}
        value={from}
        title="Metas valem a partir de"
        onSelect={(d) => {
          setFrom(d);
          setCalendar(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  table: { marginTop: space[2], borderTopWidth: hairline, borderBottomWidth: hairline },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: gutter, paddingVertical: space[2], minHeight: 60 },
  note: { paddingHorizontal: gutter, marginTop: space[3] },
  noteTight: { paddingHorizontal: gutter, marginTop: space[1] },
  chips: { flexDirection: 'row', gap: space[2], paddingHorizontal: gutter },
  actions: { flexDirection: 'row', paddingHorizontal: gutter - 8, marginTop: space[4] },
  period: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, paddingVertical: space[2] },
  footer: { paddingHorizontal: gutter, paddingTop: space[3], borderTopWidth: hairline },
});

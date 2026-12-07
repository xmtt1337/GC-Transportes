/**
 * Registro de peso: um valor por dia (registrar de novo no mesmo dia substitui).
 */
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteWeight, listWeights, upsertWeight } from '@/db/profile';
import { addDays, formatShort, relativeDayLabel, todayISO } from '@/lib/dates';
import { fmtNumber, parseDecimal, toInputText } from '@/lib/format';
import type { WeightRecord } from '@/lib/types';
import { useMutation, useQuery } from '@/state/data';
import { CalendarSheet } from '@/features/calendar/CalendarSheet';
import { EmptyState, SectionLabel, StackHeader } from '@/ui/blocks';
import { Button, Chip, Field, IconButton } from '@/ui/controls';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, space } from '@/ui/theme';

const fmtKg = (v: number) => `${fmtNumber(v, 1, false)} kg`;

function signed(v: number): string {
  return `${v >= 0 ? "+" : "−"}${fmtNumber(Math.abs(v), 1, false)} kg`;
}

/** Variação entre o último registro e o registro mais próximo de N dias antes. */
function changeOver(list: WeightRecord[], days: number): number | null {
  if (list.length < 2) return null;
  const last = list[0];
  const limit = addDays(last.date, -days);
  const base = list.find((w) => w.date <= limit);
  return base ? last.weightKg - base.weightKg : null;
}

export default function WeightScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const mutate = useMutation();
  const toast = useToast();
  const today = todayISO();
  const q = useQuery(async (db) => (await listWeights(db)).reverse(), []);
  const list = useMemo(() => q.data ?? [], [q.data]);
  const [date, setDate] = useState(today);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [calendar, setCalendar] = useState(false);

  const existing = list.find((w) => w.date === date);
  useEffect(() => {
    setText(existing ? toInputText(existing.weightKg, 1) : '');
    setError(null);
  }, [date, existing]);

  const save = async () => {
    const kg = parseDecimal(text);
    if (kg == null || kg < 20 || kg > 400) {
      setError('Informe um peso entre 20 e 400 kg.');
      return;
    }
    await mutate((db) => upsertWeight(db, date, kg));
    toast({ message: `${fmtKg(kg)} registrado ${date === today ? 'hoje' : `em ${formatShort(date)}`}` });
  };

  const remove = async (w: WeightRecord) => {
    await mutate((db) => deleteWeight(db, w.date));
    toast({ message: `Pesagem de ${formatShort(w.date)} apagada`, action: { label: 'Desfazer', onPress: () => mutate((db) => upsertWeight(db, w.date, w.weightKg)) } });
  };

  const c7 = changeOver(list, 7);
  const c30 = changeOver(list, 30);

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title="Peso" />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space[10] }}>
          <View style={styles.block}>
            <View style={styles.chips}>
              <Chip label="Hoje" selected={date === today} onPress={() => setDate(today)} />
              <Chip label={date !== today ? formatShort(date) : 'Outro dia'} icon="calendar" selected={date !== today} onPress={() => setCalendar(true)} />
            </View>
            <View style={styles.entry}>
              <Field
                containerStyle={{ flex: 1 }}
                large
                keyboardType="decimal-pad"
                placeholder="0,0"
                value={text}
                onChangeText={(t) => {
                  setText(t);
                  setError(null);
                }}
                suffix="kg"
                error={error}
                onSubmitEditing={save}
                accessibilityLabel="Peso em quilos"
              />
              <Button label={existing ? 'Atualizar' : 'Salvar'} onPress={save} disabled={!text.trim()} style={{ height: 56 }} />
            </View>
            <Text variant="footnote" tone="tertiary" style={{ marginTop: space[2] }}>
              Pese-se no mesmo horário, de preferência ao acordar, para comparar dias.
            </Text>
          </View>

          {list.length ? (
            <View style={[styles.summary, { borderColor: c.line }]}>
              <Summary label="Último" value={fmtKg(list[0].weightKg)} />
              <Summary label="7 dias" value={c7 != null ? signed(c7) : '—'} />
              <Summary label="30 dias" value={c30 != null ? signed(c30) : '—'} />
            </View>
          ) : null}

          <SectionLabel>Pesagens</SectionLabel>
          {!list.length ? <EmptyState compact icon="scale" title="Nenhuma pesagem" message="Registre o peso acima. A evolução aparece aqui e no Histórico." /> : null}
          {list.map((w, i) => {
            const prev = list[i + 1];
            const rel = relativeDayLabel(w.date);
            return (
              <View key={w.date} style={[styles.row, { borderTopColor: c.line }]}>
                <Text variant="body" style={{ flex: 1 }} onPress={() => setDate(w.date)}>
                  {['Hoje', 'Ontem'].includes(rel) ? `${rel}, ${formatShort(w.date).split(', ')[1]}` : formatShort(w.date)}
                </Text>
                {prev ? (
                  <Text variant="footnote" tone="tertiary" num style={{ marginRight: space[3] }}>
                    {signed(w.weightKg - prev.weightKg)}
                  </Text>
                ) : null}
                <Text variant="bodyMedium" num>
                  {fmtKg(w.weightKg)}
                </Text>
                <IconButton icon="trash" label={`Apagar pesagem de ${formatShort(w.date)}`} size={17} color={c.textTertiary} onPress={() => remove(w)} style={{ marginRight: -8, marginLeft: space[1] }} />
              </View>
            );
          })}
        </ScrollView>
      </KeyboardAvoidingView>
      <CalendarSheet
        visible={calendar}
        onClose={() => setCalendar(false)}
        value={date}
        title="Data da pesagem"
        onSelect={(d) => {
          setDate(d > today ? today : d);
          setCalendar(false);
        }}
      />
    </View>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="bodyMedium" num>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: gutter, paddingTop: space[2] },
  chips: { flexDirection: 'row', gap: space[2] },
  entry: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2], marginTop: space[3] },
  summary: { flexDirection: 'row', marginTop: space[5], marginHorizontal: gutter, paddingVertical: space[3], borderTopWidth: hairline, borderBottomWidth: hairline },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, minHeight: 52, borderTopWidth: hairline },
});

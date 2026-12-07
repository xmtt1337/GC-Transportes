/**
 * Refeições e horários: editar nome/horário, criar refeição personalizada, arquivar
 * (os registros antigos continuam no histórico) e trazer de volta.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { archiveMeal, createMeal, listMeals, restoreMeal, updateMeal } from '@/db/meals';
import { normalizeTime } from '@/lib/dates';
import type { Meal } from '@/lib/types';
import { useMutation, useQuery } from '@/state/data';
import { ListRow, SectionLabel, StackHeader } from '@/ui/blocks';
import { Button, Field } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';

type Editing = { meal: Meal | null };

export default function MealsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const mutate = useMutation();
  const toast = useToast();
  const q = useQuery((db) => listMeals(db, true), []);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [name, setName] = useState('');
  const [time, setTime] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const active = (q.data ?? []).filter((m) => !m.archived);
  const archived = (q.data ?? []).filter((m) => m.archived);

  const open = (meal: Meal | null) => {
    setEditing({ meal });
    setName(meal?.name ?? '');
    setTime(meal?.time ?? '');
    setError(null);
  };

  const save = async () => {
    const t = normalizeTime(time);
    if (!name.trim()) return setError('Informe o nome.');
    if (!t) return setError('Horário inválido. Ex.: 7:30 ou 0730.');
    setBusy(true);
    try {
      if (editing?.meal) await mutate((db) => updateMeal(db, editing.meal!.id, name, t));
      else await mutate((db) => createMeal(db, name, t));
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    const meal = editing?.meal;
    if (!meal) return;
    try {
      await mutate((db) => archiveMeal(db, meal.id));
      setEditing(null);
      toast({ message: `${meal.name} arquivada`, action: { label: 'Desfazer', onPress: () => mutate((db) => restoreMeal(db, meal.id)) } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível arquivar.');
    }
  };

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title="Refeições e horários" />
      <ScrollView contentContainerStyle={{ paddingBottom: space[10] }}>
        <Text variant="footnote" tone="tertiary" style={styles.note}>
          A lista do diário segue a ordem dos horários. O horário também sugere a refeição ao adicionar um alimento.
        </Text>
        {active.map((m) => (
          <ListRow
            key={m.id}
            title={m.name}
            leading={
              <Text variant="callout" tone="secondary" num style={{ width: 52 }}>
                {m.time}
              </Text>
            }
            chevron
            onPress={() => open(m)}
          />
        ))}
        <ListRow
          title="Nova refeição"
          titleTone="accent"
          leading={
            <View style={{ width: 52 }}>
              <Icon name="plus" size={18} color={c.accent} />
            </View>
          }
          onPress={() => open(null)}
        />
        {archived.length ? (
          <>
            <SectionLabel>Arquivadas</SectionLabel>
            {archived.map((m) => (
              <ListRow
                key={m.id}
                title={m.name}
                subtitle="Fora do diário; registros antigos mantidos"
                leading={
                  <Text variant="callout" tone="tertiary" num style={{ width: 52 }}>
                    {m.time}
                  </Text>
                }
                trailing={<Button label="Restaurar" variant="ghost" size="sm" onPress={() => mutate((db) => restoreMeal(db, m.id))} />}
              />
            ))}
          </>
        ) : null}
      </ScrollView>

      <Sheet
        visible={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.meal ? 'Editar refeição' : 'Nova refeição'}
        footer={
          <View style={styles.sheetFooter}>
            {editing?.meal ? <Button label="Arquivar" variant="destructive" onPress={archive} /> : null}
            <Button label="Salvar" onPress={save} loading={busy} style={{ flex: 1 }} />
          </View>
        }
      >
        <View style={styles.form}>
          <Field
            label="Nome"
            value={name}
            onChangeText={(t) => {
              setName(t);
              setError(null);
            }}
            placeholder="ex.: Pré-treino"
            autoFocus={!editing?.meal}
          />
          <Field
            label="Horário"
            value={time}
            onChangeText={(t) => {
              setTime(t);
              setError(null);
            }}
            placeholder="00:00"
            keyboardType="numbers-and-punctuation"
            containerStyle={{ width: 140 }}
            onSubmitEditing={save}
          />
          {error ? (
            <Text variant="footnote" tone="danger">
              {error}
            </Text>
          ) : null}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  note: { paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[3] },
  form: { paddingHorizontal: gutter, gap: space[3], paddingBottom: space[2] },
  sheetFooter: { flexDirection: 'row', gap: space[2], paddingHorizontal: gutter, paddingTop: space[3] },
});

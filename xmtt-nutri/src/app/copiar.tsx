/**
 * Repetir alimentação de outro dia: escolhe o dia de origem e quais refeições copiar.
 * Parâmetros: para (data de destino), refeicao (opcional: pré-seleciona só essa refeição).
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/state/nav';
import { copyEntries, deleteEntry, listEntries, recentDatesWithEntries } from '@/db/entries';
import { mealsForDate } from '@/db/meals';
import { addDays, formatShort, relativeDayLabel, todayISO } from '@/lib/dates';
import { fmtKcal, plural } from '@/lib/format';
import { sumNutrients } from '@/lib/nutrition';
import type { Entry } from '@/lib/types';
import { capitalize } from '@/lib/text';
import { useData, useMutation, useQuery } from '@/state/data';
import { CalendarSheet } from '@/features/calendar/CalendarSheet';
import { quantityText } from '@/features/food/labels';
import { EmptyState, ListRow, LoadingState, SectionLabel, StackHeader } from '@/ui/blocks';
import { Button } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, radius, space } from '@/ui/theme';

function dayName(iso: string): string {
  const rel = relativeDayLabel(iso);
  return ['Hoje', 'Ontem', 'Amanhã'].includes(rel) ? `${rel} · ${formatShort(iso)}` : capitalize(formatShort(iso));
}

export default function CopyDayScreen() {
  const params = useLocalSearchParams<{ para?: string; refeicao?: string }>();
  const to = params.para ?? todayISO();
  const onlyMeal = params.refeicao ? Number(params.refeicao) : null;
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { db } = useData();
  const mutate = useMutation();
  const toast = useToast();

  const [from, setFrom] = useState<string | null>(null);
  const [calendar, setCalendar] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  const days = useQuery((db) => recentDatesWithEntries(db, addDays(to, 1), 30), [to]);
  const source = useQuery(
    async (db) => (from ? { entries: await listEntries(db, from), meals: await mealsForDate(db, from) } : null),
    [from],
  );
  const destMeals = useQuery((db) => mealsForDate(db, to), [to]);

  const groups = useMemo(() => {
    if (!source.data) return [];
    const byMeal = new Map<number, Entry[]>();
    for (const e of source.data.entries) byMeal.set(e.mealId, [...(byMeal.get(e.mealId) ?? []), e]);
    return source.data.meals.filter((m) => byMeal.has(m.id)).map((m) => ({ meal: m, entries: byMeal.get(m.id)! }));
  }, [source.data]);

  // seleção inicial ao trocar de dia: tudo, ou só a refeição pedida
  useEffect(() => {
    if (!groups.length) return;
    const ids = groups.map((g) => g.meal.id);
    setSelected(new Set(onlyMeal != null && ids.includes(onlyMeal) ? [onlyMeal] : ids));
  }, [groups, onlyMeal]);

  const chosen = groups.filter((g) => selected.has(g.meal.id));
  const chosenEntries = chosen.flatMap((g) => g.entries);
  const chosenKcal = sumNutrients(chosenEntries.map((e) => e.total)).kcal;
  const onlyMealName = onlyMeal != null ? destMeals.data?.find((m) => m.id === onlyMeal)?.name : undefined;

  const copy = async () => {
    if (!from || !chosen.length) return;
    setBusy(true);
    try {
      const before = new Set((await listEntries(db, to)).map((e) => e.id));
      const n = await mutate((db) => copyEntries(db, from, to, chosen.map((g) => g.meal.id)));
      const created = (await listEntries(db, to)).filter((e) => !before.has(e.id)).map((e) => e.id);
      toast({
        message: `${plural(n, 'item copiado', 'itens copiados')} para ${to === todayISO() ? 'hoje' : formatShort(to)}`,
        action: {
          label: 'Desfazer',
          onPress: () =>
            mutate(async (db) => {
              for (const id of created) await deleteEntry(db, id);
            }),
        },
      });
      goBack();
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : 'Não foi possível copiar.' });
    } finally {
      setBusy(false);
    }
  };

  const title = onlyMealName ? `Copiar ${onlyMealName}` : 'Repetir outro dia';
  const subtitle = `Para ${to === todayISO() ? 'hoje' : formatShort(to)}`;

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader title={title} subtitle={subtitle} close={!from} onBack={from ? () => setFrom(null) : undefined} />

      {!from ? (
        <ScrollView contentContainerStyle={{ paddingBottom: space[8] }}>
          <ListRow
            title="Escolher no calendário"
            leading={<Icon name="calendar" size={18} color={c.textSecondary} />}
            chevron
            onPress={() => setCalendar(true)}
          />
          <SectionLabel>Dias com registro</SectionLabel>
          {days.loading && !days.data ? <LoadingState /> : null}
          {days.data && !days.data.filter((d) => d.date !== to).length ? (
            <EmptyState compact icon="history" title="Nenhum outro dia registrado" message="Quando houver dias com alimentos, eles aparecem aqui para repetir." />
          ) : null}
          {days.data
            ?.filter((d) => d.date !== to)
            .map((d) => (
              <ListRow
                key={d.date}
                title={dayName(d.date)}
                subtitle={`${fmtKcal(d.kcal)} kcal · ${plural(d.count, 'item', 'itens')}`}
                chevron
                onPress={() => setFrom(d.date)}
              />
            ))}
        </ScrollView>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Origem: ${dayName(from)}. Trocar dia`}
            onPress={() => setFrom(null)}
            style={({ pressed }) => [styles.fromRow, { borderBottomColor: c.line }, pressed && { backgroundColor: c.raised }]}
          >
            <View style={{ flex: 1 }}>
              <Text variant="caption" tone="tertiary">
                Copiar de
              </Text>
              <Text variant="bodyMedium">{dayName(from)}</Text>
            </View>
            <Text variant="callout" tone="accent">
              Trocar
            </Text>
          </Pressable>
          <ScrollView contentContainerStyle={{ paddingBottom: space[6] }}>
            {source.loading && !source.data ? <LoadingState /> : null}
            {source.data && !groups.length ? <EmptyState compact icon="history" title="Nada registrado nesse dia" /> : null}
            {groups.map((g) => {
              const on = selected.has(g.meal.id);
              const kcal = sumNutrients(g.entries.map((e) => e.total)).kcal;
              return (
                <Pressable
                  key={g.meal.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() =>
                    setSelected((s) => {
                      const n = new Set(s);
                      if (n.has(g.meal.id)) n.delete(g.meal.id);
                      else n.add(g.meal.id);
                      return n;
                    })
                  }
                  style={({ pressed }) => [styles.group, { borderBottomColor: c.line }, pressed && { backgroundColor: c.raised }]}
                >
                  <View style={[styles.check, { borderColor: on ? c.accent : c.lineStrong, backgroundColor: on ? c.accent : 'transparent' }]}>
                    {on ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.5} /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0, opacity: on ? 1 : 0.5 }}>
                    <View style={styles.groupHead}>
                      <Text variant="bodyMedium" style={{ flex: 1 }} numberOfLines={1}>
                        {g.meal.name}
                      </Text>
                      <Text variant="callout" num>
                        {`${fmtKcal(kcal)} kcal`}
                      </Text>
                    </View>
                    {g.entries.map((e) => (
                      <Text key={e.id} variant="footnote" tone="secondary" num numberOfLines={1} style={{ marginTop: 2 }}>
                        {`${e.name} · ${quantityText(e)}`}
                      </Text>
                    ))}
                  </View>
                </Pressable>
              );
            })}
            {groups.length ? (
              <Text variant="footnote" tone="tertiary" style={styles.note}>
                Os itens entram nas mesmas refeições, com os valores registrados no dia de origem. Depois dá para ajustar cada um.
              </Text>
            ) : null}
          </ScrollView>
          <View style={[styles.footer, { borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, space[3]) }]}>
            <Button
              label={chosenEntries.length ? `Copiar ${plural(chosenEntries.length, 'item', 'itens')} · ${fmtKcal(chosenKcal)} kcal` : 'Nada selecionado'}
              disabled={!chosenEntries.length}
              loading={busy}
              onPress={copy}
              full
            />
          </View>
        </>
      )}

      <CalendarSheet
        visible={calendar}
        onClose={() => setCalendar(false)}
        value={from ?? addDays(to, -1)}
        title="Copiar de qual dia?"
        onSelect={(d) => {
          setCalendar(false);
          setFrom(d);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  fromRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: gutter,
    paddingVertical: space[3],
    borderBottomWidth: hairline,
  },
  group: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
    paddingHorizontal: gutter,
    paddingVertical: space[3],
    borderBottomWidth: hairline,
  },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  check: { width: 22, height: 22, borderRadius: radius.xs, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  note: { paddingHorizontal: gutter, paddingTop: space[4] },
  footer: { paddingHorizontal: gutter, paddingTop: space[3], borderTopWidth: hairline },
});

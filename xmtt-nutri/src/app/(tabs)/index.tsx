import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { addDays, formatLong, relativeDayLabel, todayISO } from '@/lib/dates';
import type { Entry, Food, Meal } from '@/lib/types';
import { deleteEntry, listEntries, restoreEntry, totalsOf, updateEntry } from '@/db/entries';
import { mealsForDate, suggestMeal } from '@/db/meals';
import { getGoals } from '@/db/profile';
import { getFood, setFavorite } from '@/db/foods';
import { createFavoriteFromMeal } from '@/db/favorites';
import { useData, useMutation, useQuery, useSelectedDate } from '@/state/data';
import { DaySummary } from '@/features/diary/DaySummary';
import { DayCoach } from '@/features/diary/DayCoach';
import { MealSection } from '@/features/diary/MealSection';
import { QuantitySheet, type FoodLike } from '@/features/food/QuantitySheet';
import { CalendarSheet } from '@/features/calendar/CalendarSheet';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Button, IconButton } from '@/ui/controls';
import { LoadingState } from '@/ui/blocks';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { ConfirmSheet, PromptSheet } from '@/ui/dialogs';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, radius, space } from '@/ui/theme';

function haptic() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

function entryAsFood(e: Entry, food: Food | null): FoodLike {
  return {
    name: e.name,
    brand: e.brand,
    icon: e.icon,
    imageUrl: food?.imageUrl ?? null,
    refAmount: e.refAmount,
    refUnit: e.refUnit,
    measureLabel: e.measureLabel,
    measureAmount: e.measureAmount,
    ...e.base,
    source: e.source,
    sourceRef: food?.sourceRef ?? null,
    isEstimate: e.isEstimate,
    oilOption: e.oilG != null || !!food?.oilOption,
  };
}

export default function DiaryScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { date, setDate } = useSelectedDate();
  const { db } = useData();
  const mutate = useMutation();
  const toast = useToast();

  const q = useQuery(
    async (db) => {
      const [meals, entries, goals] = await Promise.all([mealsForDate(db, date), listEntries(db, date), getGoals(db, date)]);
      return { meals, entries, goals };
    },
    [date],
  );

  const [calendar, setCalendar] = useState(false);
  const [editing, setEditing] = useState<{ entry: Entry; food: Food | null } | null>(null);
  const [editMeal, setEditMeal] = useState<number | null>(null);
  const [menuMeal, setMenuMeal] = useState<Meal | null>(null);
  const [saveFav, setSaveFav] = useState<Meal | null>(null);
  const [clearMeal, setClearMeal] = useState<Meal | null>(null);

  const byMeal = useMemo(() => {
    const m = new Map<number, Entry[]>();
    for (const e of q.data?.entries ?? []) {
      const list = m.get(e.mealId) ?? [];
      list.push(e);
      m.set(e.mealId, list);
    }
    return m;
  }, [q.data?.entries]);

  const totals = useMemo(() => totalsOf(q.data?.entries ?? []), [q.data?.entries]);
  const today = todayISO();
  const activeMeals = q.data?.meals.filter((m) => !m.archived) ?? [];

  const openAdd = useCallback(
    (meal?: Meal | null, tab?: string) => {
      const meals = q.data?.meals.filter((m) => !m.archived) ?? [];
      const now = new Date();
      const target = meal ?? (date === todayISO() ? suggestMeal(meals, now.getHours() * 60 + now.getMinutes()) : meals[0]);
      if (!target) return;
      router.push({ pathname: '/adicionar', params: { data: date, refeicao: String(target.id), ...(tab ? { aba: tab } : {}) } });
    },
    [date, q.data?.meals],
  );

  const openEntry = useCallback(
    async (e: Entry) => {
      const food = e.foodId != null ? await getFood(db, e.foodId) : null;
      setEditMeal(e.mealId);
      setEditing({ entry: e, food });
    },
    [db],
  );

  const removeEntry = async (e: Entry) => {
    setEditing(null);
    const removed = await mutate((db) => deleteEntry(db, e.id));
    haptic();
    if (removed) {
      toast({
        message: `${removed.name} removido`,
        action: { label: 'Desfazer', onPress: () => mutate((db) => restoreEntry(db, removed)) },
      });
    }
  };

  const doClearMeal = async (meal: Meal) => {
    const list = byMeal.get(meal.id) ?? [];
    await mutate(async (db) => {
      for (const e of list) await deleteEntry(db, e.id);
    });
    setClearMeal(null);
    toast({
      message: `${meal.name} limpo`,
      action: {
        label: 'Desfazer',
        onPress: () =>
          mutate(async (db) => {
            for (const e of list) await restoreEntry(db, e);
          }),
      },
    });
  };

  if (!q.data) {
    return (
      <View style={[styles.fill, { paddingTop: insets.top }]}>
        <LoadingState />
      </View>
    );
  }

  const { meals, goals } = q.data;
  const mealsWithFood = meals.filter((m) => (byMeal.get(m.id)?.length ?? 0) > 0).length;

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      {/* Cabeçalho: dia + navegação */}
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${relativeDayLabel(date)}, ${formatLong(date)}. Abrir calendário`}
          onPress={() => setCalendar(true)}
          style={({ pressed }) => [styles.dateBtn, pressed && { opacity: 0.6 }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="title">{relativeDayLabel(date)}</Text>
            <Icon name="chevron-down" size={18} color={c.textTertiary} />
          </View>
          <Text variant="footnote" tone="secondary">
            {formatLong(date)}
          </Text>
        </Pressable>
        {date !== today ? <Button label="Hoje" variant="ghost" size="sm" onPress={() => setDate(today)} /> : null}
        <IconButton icon="chevron-left" label="Dia anterior" onPress={() => setDate(addDays(date, -1))} />
        <IconButton icon="chevron-right" label="Próximo dia" onPress={() => setDate(addDays(date, 1))} />
        <IconButton icon="settings" label="Configurações" onPress={() => router.navigate('/perfil')} style={{ marginRight: -8 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        <DaySummary totals={totals} goals={goals} mealsWithFood={mealsWithFood} mealCount={activeMeals.length} />
        <DayCoach date={date} />

        {meals.map((m) => (
          <MealSection key={m.id} meal={m} entries={byMeal.get(m.id) ?? []} onAdd={openAdd} onMenu={setMenuMeal} onEntry={openEntry} />
        ))}

        <View style={[styles.footer, { borderTopColor: c.line }]}>
          <Button
            label={q.data.entries.length ? 'Copiar de outro dia' : 'Repetir alimentação de outro dia'}
            icon="copy"
            variant="ghost"
            size="sm"
            onPress={() => router.push({ pathname: '/copiar', params: { para: date } })}
          />
        </View>
      </ScrollView>

      {/* Adicionar (refeição sugerida pelo horário) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Adicionar alimento"
        onPress={() => openAdd(null)}
        style={({ pressed }) => [styles.fab, { backgroundColor: pressed ? c.accentPressed : c.accent }]}
      >
        <Icon name="plus" size={26} color={c.onAccent} strokeWidth={2.25} />
      </Pressable>

      <CalendarSheet visible={calendar} onClose={() => setCalendar(false)} value={date} onSelect={setDate} />

      <QuantitySheet
        visible={!!editing}
        onClose={() => setEditing(null)}
        mode="edit"
        food={editing ? entryAsFood(editing.entry, editing.food) : null}
        initial={editing ? { quantity: editing.entry.quantity, measureCount: editing.entry.measureCount, oilG: editing.entry.oilG } : null}
        meals={activeMeals}
        mealId={editMeal ?? undefined}
        onMealChange={setEditMeal}
        favorite={
          editing?.food
            ? {
                value: editing.food.isFavorite,
                onToggle: async () => {
                  const f = editing.food!;
                  await mutate((db) => setFavorite(db, f.id, !f.isFavorite));
                  setEditing({ ...editing, food: { ...f, isFavorite: !f.isFavorite } });
                },
              }
            : undefined
        }
        onDelete={() => editing && removeEntry(editing.entry)}
        onConfirm={async (v) => {
          if (!editing) return;
          await mutate((db) => updateEntry(db, editing.entry.id, { ...v, mealId: editMeal ?? editing.entry.mealId }));
          setEditing(null);
          haptic();
        }}
      />

      <Sheet visible={!!menuMeal} onClose={() => setMenuMeal(null)} title={menuMeal?.name} subtitle={menuMeal ? `${menuMeal.time} · ${formatLong(date)}` : undefined}>
        {menuMeal ? (
          <View>
            <SheetAction
              label="Adicionar refeição favorita"
              icon={<Icon name="star" size={18} />}
              onPress={() => {
                const m = menuMeal;
                setMenuMeal(null);
                openAdd(m, 'favoritas');
              }}
            />
            {(byMeal.get(menuMeal.id)?.length ?? 0) > 0 ? (
              <SheetAction
                label="Salvar como refeição favorita"
                hint="Guarda os alimentos e quantidades para repetir com um toque"
                icon={<Icon name="bookmark-plus" size={18} />}
                onPress={() => {
                  setSaveFav(menuMeal);
                  setMenuMeal(null);
                }}
              />
            ) : null}
            <SheetAction
              label="Copiar de outro dia"
              icon={<Icon name="copy" size={18} />}
              onPress={() => {
                const m = menuMeal;
                setMenuMeal(null);
                router.push({ pathname: '/copiar', params: { para: date, refeicao: String(m.id) } });
              }}
            />
            <SheetAction
              label="Editar horários"
              icon={<Icon name="clock" size={18} />}
              onPress={() => {
                setMenuMeal(null);
                router.push('/refeicoes');
              }}
            />
            {(byMeal.get(menuMeal.id)?.length ?? 0) > 0 ? (
              <SheetAction
                label="Limpar refeição"
                danger
                icon={<Icon name="trash" size={18} color={c.danger} />}
                onPress={() => {
                  setClearMeal(menuMeal);
                  setMenuMeal(null);
                }}
              />
            ) : null}
          </View>
        ) : null}
      </Sheet>

      <PromptSheet
        visible={!!saveFav}
        onClose={() => setSaveFav(null)}
        title="Salvar refeição favorita"
        label="Nome"
        initial={saveFav ? `Meu ${saveFav.name.toLowerCase()}` : ''}
        onConfirm={async (name) => {
          if (!saveFav) return;
          await mutate((db) => createFavoriteFromMeal(db, name, date, saveFav.id));
          setSaveFav(null);
          toast({ message: `“${name}” salva nas favoritas` });
        }}
      />

      <ConfirmSheet
        visible={!!clearMeal}
        onClose={() => setClearMeal(null)}
        title={`Limpar ${clearMeal?.name ?? ''}?`}
        message="Todos os alimentos desta refeição neste dia serão removidos."
        confirmLabel="Limpar"
        danger
        onConfirm={() => (clearMeal ? doClearMeal(clearMeal) : undefined)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[2] },
  dateBtn: { flex: 1, paddingVertical: 2 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: gutter - space[3], paddingTop: space[3], alignItems: 'flex-start' },
  fab: {
    position: 'absolute',
    right: gutter,
    bottom: space[4],
    width: 54,
    height: 54,
    borderRadius: radius.lg + 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

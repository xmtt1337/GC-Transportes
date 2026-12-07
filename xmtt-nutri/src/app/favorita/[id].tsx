/**
 * Refeição favorita. Com `data` e `refeicao`: revisar itens e quantidades antes de
 * adicionar ao diário (só desta vez ou guardando na favorita). Sem eles: editar a favorita.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/state/nav';
import { applyFavoriteMeal, deleteFavoriteMeal, getFavoriteMeal, updateFavoriteMeal } from '@/db/favorites';
import { listMeals } from '@/db/meals';
import { formatShort, todayISO } from '@/lib/dates';
import { fmtGrams, fmtKcal, plural } from '@/lib/format';
import { portionNutrients, sumNutrients } from '@/lib/nutrition';
import type { Food } from '@/lib/types';
import { useMutation, useQuery, useSelectedDate } from '@/state/data';
import { QuantitySheet, type QuantityValue } from '@/features/food/QuantitySheet';
import { quantityText, toMeal } from '@/features/food/labels';
import { EmptyState, FoodIcon, LoadingState, StackHeader } from '@/ui/blocks';
import { Button, CheckRow, IconButton } from '@/ui/controls';
import { ConfirmSheet, PromptSheet } from '@/ui/dialogs';
import { Icon } from '@/ui/Icon';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, radius, space } from '@/ui/theme';

interface Item {
  key: number;
  foodId: number;
  food: Food;
  quantity: number;
  measureCount: number | null;
  oilG: number | null;
  selected: boolean;
}

export default function FavoriteMealScreen() {
  const params = useLocalSearchParams<{ id: string; data?: string; refeicao?: string }>();
  const favId = Number(params.id);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const mutate = useMutation();
  const toast = useToast();
  const { date: selectedDate } = useSelectedDate();

  const q = useQuery(async (db) => ({ fav: await getFavoriteMeal(db, favId), meals: await listMeals(db) }), [favId]);
  const [target, setTarget] = useState<{ date: string; mealId: number } | null>(
    params.data && params.refeicao ? { date: params.data, mealId: Number(params.refeicao) } : null,
  );
  const [items, setItems] = useState<Item[] | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [keep, setKeep] = useState(false);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mealPicker, setMealPicker] = useState(false);
  const [busy, setBusy] = useState(false);

  // carrega (e recarrega quando a favorita muda fora daqui, ex.: alimento incluído)
  const fav = q.data?.fav;
  useEffect(() => {
    if (!fav) return;
    setItems((prev) => {
      const sel = new Map(prev?.map((i) => [i.key, i.selected]));
      return fav.items.map((i) => ({
        key: i.id,
        foodId: i.foodId,
        food: i.food,
        quantity: i.quantity,
        measureCount: i.measureCount,
        oilG: i.oilG,
        selected: sel.get(i.id) ?? true,
      }));
    });
  }, [fav]);

  const chosen = useMemo(() => (items ?? []).filter((i) => !target || i.selected), [items, target]);
  const totals = useMemo(
    () => sumNutrients(chosen.map((i) => portionNutrients(i.food, i.food.refAmount, i.quantity, i.food.oilOption ? i.oilG : null))),
    [chosen],
  );

  if (q.loading && !q.data) {
    return (
      <View style={[styles.fill, { paddingTop: insets.top }]}>
        <StackHeader title="Refeição favorita" />
        <LoadingState />
      </View>
    );
  }
  if (!fav || !items) {
    return (
      <View style={[styles.fill, { paddingTop: insets.top }]}>
        <StackHeader title="Refeição favorita" />
        <EmptyState icon="alert" title="Refeição favorita não encontrada" />
      </View>
    );
  }

  const meals = q.data?.meals ?? [];
  const targetMeal = target ? meals.find((m) => m.id === target.mealId) : undefined;
  const asInputs = (list: Item[]) => list.map((i) => ({ foodId: i.foodId, quantity: i.quantity, measureCount: i.measureCount, oilG: i.oilG }));

  const saveItems = async (next: Item[]) => {
    if (!next.length) {
      toast({ message: 'A favorita precisa de pelo menos um alimento. Para tirar tudo, apague a favorita.' });
      return false;
    }
    await mutate((db) => updateFavoriteMeal(db, favId, fav.name, asInputs(next)));
    return true;
  };

  const onEditConfirm = async (v: QuantityValue) => {
    if (!editing) return;
    const next = items.map((i) => (i.key === editing.key ? { ...i, ...v } : i));
    if (target) setItems(next);
    else if (await saveItems(next)) setItems(next);
    setEditing(null);
  };

  const onEditDelete = async () => {
    if (!editing) return;
    const next = items.filter((i) => i.key !== editing.key);
    if (await saveItems(next)) {
      setItems(next);
      toast({ message: `${editing.food.name} removido da favorita` });
    }
    setEditing(null);
  };

  const apply = async () => {
    if (!target || !chosen.length) return;
    setBusy(true);
    try {
      if (keep) await mutate((db) => updateFavoriteMeal(db, favId, fav.name, asInputs(items)));
      const n = await mutate((db) => applyFavoriteMeal(db, favId, target.date, target.mealId, asInputs(chosen)));
      toast({ message: `${fav.name}: ${plural(n, 'item adicionado', 'itens adicionados')} em ${targetMeal?.name ?? 'refeição'}` });
      goBack();
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : 'Não foi possível adicionar.' });
    } finally {
      setBusy(false);
    }
  };

  const dateLabel = target ? (target.date === todayISO() ? 'hoje' : formatShort(target.date)) : '';

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader
        title={fav.name}
        subtitle={target ? `Adicionar ${toMeal(targetMeal?.name ?? 'refeição')} · ${dateLabel}` : `Refeição favorita · ${plural(items.length, 'item', 'itens')}`}
        right={<IconButton icon="ellipsis" label="Opções da favorita" onPress={() => setMenu(true)} />}
      />

      <View style={[styles.totals, { borderBottomColor: c.line }]}>
        <Text variant="display" num style={{ fontSize: 26, lineHeight: 32 }}>
          {fmtKcal(totals.kcal)}
          <Text variant="callout" tone="secondary">
            {' kcal'}
          </Text>
        </Text>
        <View style={styles.macroLine}>
          <Macro label="P" value={totals.protein} color={c.protein} />
          <Macro label="C" value={totals.carbs} color={c.carbs} />
          <Macro label="G" value={totals.fat} color={c.fat} />
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: space[6] }}>
        {target ? (
          <Text variant="footnote" tone="tertiary" style={styles.hint}>
            Desmarque o que não comeu e toque num item para mudar a quantidade.
          </Text>
        ) : (
          <Text variant="footnote" tone="tertiary" style={styles.hint}>
            Toque num item para mudar a quantidade guardada ou removê-lo.
          </Text>
        )}
        {items.map((i) => {
          const n = portionNutrients(i.food, i.food.refAmount, i.quantity, i.food.oilOption ? i.oilG : null);
          const off = target && !i.selected;
          return (
            <View key={i.key} style={[styles.row, { borderTopColor: c.line }]}>
              {target ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: i.selected }}
                  accessibilityLabel={`Incluir ${i.food.name}`}
                  hitSlop={10}
                  onPress={() => setItems(items.map((x) => (x.key === i.key ? { ...x, selected: !x.selected } : x)))}
                  style={[styles.check, { borderColor: i.selected ? c.accent : c.lineStrong, backgroundColor: i.selected ? c.accent : 'transparent' }]}
                >
                  {i.selected ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.5} /> : null}
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${i.food.name}, ${quantityText({ ...i, refUnit: i.food.refUnit, measureLabel: i.food.measureLabel })}. Alterar`}
                onPress={() => setEditing(i)}
                style={({ pressed }) => [styles.rowMain, off && { opacity: 0.45 }, pressed && { opacity: 0.6 }]}
              >
                <FoodIcon icon={i.food.icon} imageUrl={i.food.imageUrl} size={34} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="body" numberOfLines={1}>
                    {i.food.name}
                  </Text>
                  <Text variant="footnote" tone="secondary" num numberOfLines={1}>
                    {quantityText({ ...i, refUnit: i.food.refUnit, measureLabel: i.food.measureLabel, oilG: i.food.oilOption ? i.oilG : null })}
                  </Text>
                </View>
                <Text variant="callout" num tone={off ? 'tertiary' : 'primary'}>
                  {fmtKcal(n.kcal)}
                </Text>
              </Pressable>
            </View>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/adicionar', params: { favorita: String(favId) } })}
          style={({ pressed }) => [styles.addRow, { borderTopColor: c.line }, pressed && { backgroundColor: c.raised }]}
        >
          <Icon name="plus" size={18} color={c.accent} />
          <Text variant="body" tone="accent">
            Incluir alimento na favorita
          </Text>
        </Pressable>
        {target ? (
          <View style={{ paddingHorizontal: gutter, marginTop: space[4] }}>
            <CheckRow
              label="Guardar estas quantidades na favorita"
              hint="Sem marcar, as mudanças valem só para este registro."
              value={keep}
              onChange={setKeep}
            />
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, space[3]) }]}>
        {target ? (
          <Button
            label={chosen.length ? `Adicionar ${plural(chosen.length, 'item', 'itens')} ${toMeal(targetMeal?.name ?? 'refeição')}` : 'Nenhum item marcado'}
            disabled={!chosen.length}
            loading={busy}
            onPress={apply}
            full
          />
        ) : (
          <Button label="Adicionar ao diário" onPress={() => setMealPicker(true)} full />
        )}
      </View>

      <QuantitySheet
        visible={!!editing}
        onClose={() => setEditing(null)}
        food={editing?.food ?? null}
        mode="edit"
        initial={editing ? { quantity: editing.quantity, measureCount: editing.measureCount, oilG: editing.oilG } : null}
        onConfirm={onEditConfirm}
        onDelete={target ? undefined : onEditDelete}
      />

      <Sheet visible={menu} onClose={() => setMenu(false)} title={fav.name}>
        <SheetAction
          label="Renomear"
          icon={<Icon name="pencil" size={18} color={c.textSecondary} />}
          onPress={() => {
            setMenu(false);
            setRenaming(true);
          }}
        />
        <SheetAction
          label="Apagar refeição favorita"
          danger
          icon={<Icon name="trash" size={18} color={c.danger} />}
          hint="Os registros já feitos no diário continuam."
          onPress={() => {
            setMenu(false);
            setConfirmDelete(true);
          }}
        />
      </Sheet>

      <Sheet visible={mealPicker} onClose={() => setMealPicker(false)} title="Adicionar em qual refeição?" subtitle={selectedDate === todayISO() ? 'Hoje' : formatShort(selectedDate)}>
        {meals.map((m) => (
          <SheetAction
            key={m.id}
            label={m.name}
            hint={m.time}
            onPress={() => {
              setMealPicker(false);
              setTarget({ date: selectedDate, mealId: m.id });
            }}
          />
        ))}
      </Sheet>

      <PromptSheet
        visible={renaming}
        onClose={() => setRenaming(false)}
        title="Renomear favorita"
        label="Nome"
        initial={fav.name}
        confirmLabel="Salvar"
        onConfirm={async (name) => {
          await mutate((db) => updateFavoriteMeal(db, favId, name, asInputs(items)));
          setRenaming(false);
        }}
      />
      <ConfirmSheet
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Apagar ${fav.name}?`}
        message="A favorita some da lista. O que já foi registrado no diário continua igual."
        confirmLabel="Apagar"
        danger
        onConfirm={async () => {
          await mutate((db) => deleteFavoriteMeal(db, favId));
          toast({ message: `${fav.name} apagada` });
          goBack();
        }}
      />
    </View>
  );
}

function Macro({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.macro}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text variant="footnote" tone="secondary">
        {label}
      </Text>
      <Text variant="footnote" num>
        {`${fmtGrams(value)} g`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  totals: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingTop: space[2],
    paddingBottom: space[4],
    borderBottomWidth: hairline,
  },
  macroLine: { flexDirection: 'row', gap: space[3], paddingBottom: 4 },
  macro: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 6, height: 6, borderRadius: 1 },
  hint: { paddingHorizontal: gutter, paddingTop: space[4], paddingBottom: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingLeft: gutter, borderTopWidth: hairline },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingRight: gutter, paddingVertical: space[2], minHeight: 56 },
  check: { width: 22, height: 22, borderRadius: radius.xs, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: gutter, minHeight: 52, borderTopWidth: hairline },
  footer: { paddingHorizontal: gutter, paddingTop: space[3], borderTopWidth: hairline },
});

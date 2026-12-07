import { useMemo, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, View , type TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/state/nav';
import * as Haptics from 'expo-haptics';
import { addDays, formatShort, todayISO } from '@/lib/dates';
import { fmtKcal, plural } from '@/lib/format';
import { sumNutrients, portionNutrients } from '@/lib/nutrition';
import { searchTaco, tacoToFoodInput, type RefFood } from '@/lib/reference';
import { offToFoodInput, type OffProduct } from '@/lib/off';
import { matchScore, normalize, tokens } from '@/lib/text';
import type { Food, FoodInput, Meal } from '@/lib/types';
import { importedTacoIds, importFood, lastUsage, listFoods, recentFoods, setFavorite, usageCounts, type RecentFood } from '@/db/foods';
import { addEntry, deleteEntry } from '@/db/entries';
import { listMeals } from '@/db/meals';
import { addItemToFavorite, applyFavoriteMeal, getFavoriteMeal, listFavoriteMeals } from '@/db/favorites';
import { useData, useMutation, useQuery } from '@/state/data';
import { QuantitySheet, type FoodLike, type QuantityValue } from '@/features/food/QuantitySheet';
import { LocalFoodRow, OffRow, TacoRow, recentDetail } from '@/features/food/FoodRows';
import { useOffSearch } from '@/features/food/useOffSearch';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Field, IconButton, Segmented } from '@/ui/controls';
import { EmptyState, ListRow, LoadingState, SectionLabel } from '@/ui/blocks';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';

type Tab = 'recentes' | 'favoritos' | 'favoritas';

type Picked =
  | { kind: 'local'; food: Food; last: QuantityValue | null }
  | { kind: 'draft'; input: FoodInput; imageUrl?: string | null };

type ListItem =
  | { key: string; type: 'label'; text: string; right?: string }
  | { key: string; type: 'local'; food: Food; recent?: RecentFood }
  | { key: string; type: 'taco'; item: RefFood }
  | { key: string; type: 'off'; product: OffProduct }
  | { key: string; type: 'fav'; id: number; name: string; detail: string }
  | { key: string; type: 'status'; node: 'loading' | 'error' | 'empty-off' }
  | { key: string; type: 'doubtful'; count: number; open: boolean }
  | { key: string; type: 'empty'; title: string; message: string; icon: 'history' | 'star' | 'bookmark-plus' | 'search' }
  | { key: string; type: 'manual' };

function haptic() {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export default function AddFoodScreen() {
  const params = useLocalSearchParams<{ data?: string; refeicao?: string; aba?: string; favorita?: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { db } = useData();
  const mutate = useMutation();
  const toast = useToast();

  const date = params.data ?? todayISO();
  const favTarget = params.favorita ? Number(params.favorita) : null;
  const [mealId, setMealId] = useState<number | null>(params.refeicao ? Number(params.refeicao) : null);
  const [tab, setTab] = useState<Tab>(params.aba === 'favoritas' ? 'favoritas' : params.aba === 'favoritos' ? 'favoritos' : 'recentes');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [mealPicker, setMealPicker] = useState(false);
  const [added, setAdded] = useState(0);
  const [showDoubtful, setShowDoubtful] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);

  const q = useQuery(
    async (db) => {
      const [foods, counts, meals, taco, favMeals, target] = await Promise.all([
        listFoods(db),
        usageCounts(db),
        listMeals(db),
        importedTacoIds(db),
        favTarget ? Promise.resolve([]) : listFavoriteMeals(db),
        favTarget ? getFavoriteMeal(db, favTarget) : Promise.resolve(null),
      ]);
      return { foods, counts, meals, taco, favMeals, target };
    },
    [favTarget],
  );
  const recents = useQuery((db) => recentFoods(db, { mealId, since: addDays(date, -30), limit: 40 }), [mealId, date]);

  const meal: Meal | undefined = q.data?.meals.find((m) => m.id === mealId) ?? q.data?.meals[0];
  const searching = query.trim().length > 0;
  const off = useOffSearch(query, searching);

  const localResults = useMemo(() => {
    if (!q.data || !searching) return [];
    const t = tokens(query);
    return q.data.foods
      .map((f) => ({ f, s: matchScore(normalize(`${f.name} ${f.brand ?? ''}`), t) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s + Math.min(20, (q.data!.counts.get(b.f.id) ?? 0) * 2) - (a.s + Math.min(20, (q.data!.counts.get(a.f.id) ?? 0) * 2)))
      .slice(0, 30)
      .map((x) => x.f);
  }, [q.data, query, searching]);

  const tacoResults = useMemo(() => (searching && q.data ? searchTaco(query, 25, q.data.taco) : []), [query, searching, q.data]);

  const items: ListItem[] = useMemo(() => {
    const out: ListItem[] = [];
    if (!q.data) return out;
    if (searching) {
      if (localResults.length) {
        out.push({ key: 'l-local', type: 'label', text: 'Meus alimentos' });
        for (const f of localResults) out.push({ key: `f${f.id}`, type: 'local', food: f });
      }
      if (tacoResults.length) {
        out.push({ key: 'l-taco', type: 'label', text: 'Tabela TACO', right: 'offline' });
        for (const t of tacoResults) out.push({ key: `t${t.tacoId}`, type: 'taco', item: t });
      }
      out.push({ key: 'l-off', type: 'label', text: 'Open Food Facts', right: 'online' });
      if (off.status === 'loading' || (off.status === 'idle' && query.trim().length >= 3)) out.push({ key: 's-load', type: 'status', node: 'loading' });
      else if (off.status === 'error') out.push({ key: 's-err', type: 'status', node: 'error' });
      else if (off.status === 'done' && off.results.length === 0) out.push({ key: 's-empty', type: 'status', node: 'empty-off' });
      else if (off.status === 'idle') out.push({ key: 's-short', type: 'status', node: 'empty-off' });
      const trusted = off.results.filter((p) => p.quality !== 'duvidoso');
      const doubtful = off.results.filter((p) => p.quality === 'duvidoso');
      for (const p of trusted) out.push({ key: `o${p.code}`, type: 'off', product: p });
      if (doubtful.length) {
        out.push({ key: 'o-duv', type: 'doubtful', count: doubtful.length, open: showDoubtful });
        if (showDoubtful) for (const p of doubtful) out.push({ key: `o${p.code}`, type: 'off', product: p });
      }
      out.push({ key: 'manual', type: 'manual' });
      return out;
    }
    if (tab === 'recentes') {
      const list = recents.data ?? [];
      if (!list.length) out.push({ key: 'e', type: 'empty', icon: 'history', title: 'Nada recente ainda', message: 'Busque um alimento acima. Os que você registrar aparecem aqui com a última quantidade.' });
      for (const r of list) out.push({ key: `r${r.food.id}`, type: 'local', food: r.food, recent: r });
    } else if (tab === 'favoritos') {
      const favs = q.data.foods.filter((f) => f.isFavorite);
      if (!favs.length) out.push({ key: 'e', type: 'empty', icon: 'star', title: 'Sem favoritos', message: 'Toque na estrela de um alimento para deixá-lo sempre à mão.' });
      for (const f of favs) out.push({ key: `fv${f.id}`, type: 'local', food: f });
    } else {
      if (!q.data.favMeals.length)
        out.push({ key: 'e', type: 'empty', icon: 'bookmark-plus', title: 'Nenhuma refeição favorita', message: 'No diário, toque em ··· de uma refeição e escolha “Salvar como refeição favorita”.' });
      for (const fm of q.data.favMeals) {
        const t = sumNutrients(fm.items.map((i) => portionNutrients(i.food, i.food.refAmount, i.quantity, i.oilG)));
        out.push({ key: `fm${fm.id}`, type: 'fav', id: fm.id, name: fm.name, detail: `${plural(fm.items.length, 'item', 'itens')} · ${fmtKcal(t.kcal)} kcal` });
      }
    }
    return out;
  }, [q.data, recents.data, searching, localResults, tacoResults, off.status, off.results, tab, query, showDoubtful]);

  /* ---------- ações ---------- */

  const targetName = favTarget ? q.data?.target?.name ?? 'favorita' : meal?.name ?? '';

  const addLocal = async (food: Food, v: QuantityValue) => {
    if (favTarget) {
      await mutate((db) => addItemToFavorite(db, favTarget, { foodId: food.id, ...v }));
      toast({ message: `${food.name} incluído em ${targetName}` });
    } else {
      if (!meal) return;
      const id = await mutate((db) => addEntry(db, { date, mealId: meal.id, food, ...v }));
      toast({
        message: `${food.name} · ${fmtKcal(portionNutrients(food, food.refAmount, v.quantity, food.oilOption ? v.oilG : null).kcal)} kcal em ${meal.name}`,
        action: {
          label: 'Desfazer',
          onPress: async () => {
            await mutate((db) => deleteEntry(db, id));
            setAdded((n) => Math.max(0, n - 1));
          },
        },
      });
    }
    setAdded((n) => n + 1);
    haptic();
  };

  const openLocal = async (food: Food) => {
    const last = await lastUsage(db, food.id);
    setPicked({ kind: 'local', food, last });
  };

  const confirmPicked = async (v: QuantityValue) => {
    if (!picked) return;
    const food = picked.kind === 'local' ? picked.food : await mutate((db) => importFood(db, picked.input));
    await addLocal(food, v);
    setPicked(null);
  };

  const pickedFood: FoodLike | null = picked
    ? picked.kind === 'local'
      ? picked.food
      : { ...picked.input, imageUrl: picked.input.imageUrl }
    : null;

  const applyFav = async (id: number, name: string) => {
    if (!meal) return;
    const n = await mutate((db) => applyFavoriteMeal(db, id, date, meal.id));
    haptic();
    setAdded((x) => x + n);
    toast({ message: `${name}: ${plural(n, 'item adicionado', 'itens adicionados')} em ${meal.name}` });
  };

  /* ---------- render ---------- */

  const renderItem = ({ item }: { item: ListItem }) => {
    switch (item.type) {
      case 'label':
        return (
          <SectionLabel
            right={
              item.right ? (
                <Text variant="caption" tone="tertiary">
                  {item.right}
                </Text>
              ) : undefined
            }
          >
            {item.text}
          </SectionLabel>
        );
      case 'local':
        return (
          <LocalFoodRow
            food={item.food}
            detail={item.recent ? recentDetail(item.recent.lastQuantity, item.food.refUnit, item.recent.lastMeasureCount, item.food.measureLabel) : undefined}
            onPress={() => openLocal(item.food)}
            quickAdd={
              item.recent
                ? {
                    label: `Adicionar ${item.food.name} com a última quantidade`,
                    onPress: () =>
                      addLocal(item.food, {
                        quantity: item.recent!.lastQuantity,
                        measureCount: item.recent!.lastMeasureCount,
                        oilG: item.recent!.lastOilG,
                      }),
                  }
                : undefined
            }
          />
        );
      case 'taco':
        return <TacoRow item={item.item} onPress={() => setPicked({ kind: 'draft', input: tacoToFoodInput(item.item) })} />;
      case 'off':
        return <OffRow product={item.product} onPress={() => setPicked({ kind: 'draft', input: offToFoodInput(item.product) })} />;
      case 'fav':
        return (
          <ListRow
            title={item.name}
            subtitle={item.detail}
            leading={
              <View style={[styles.favIcon, { backgroundColor: c.raised }]}>
                <Icon name="star" size={17} />
              </View>
            }
            onPress={() => router.push({ pathname: '/favorita/[id]', params: { id: String(item.id), data: date, refeicao: String(meal?.id ?? '') } })}
            trailing={<IconButton icon="plus" tone="accent" label={`Adicionar ${item.name} inteira`} onPress={() => applyFav(item.id, item.name)} style={{ marginRight: -8 }} />}
          />
        );
      case 'status':
        if (item.node === 'loading') return <LoadingState label="Buscando produtos…" />;
        if (item.node === 'error')
          return (
            <View style={styles.status}>
              <Icon name={off.offline ? 'wifi-off' : 'alert'} size={16} color={c.textTertiary} />
              <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
                {off.offline ? 'Sem internet. A busca local e a TACO continuam funcionando.' : off.error}
              </Text>
              {!off.offline ? (
                <Pressable onPress={off.retry} hitSlop={8}>
                  <Text variant="footnote" tone="accent">
                    Tentar de novo
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        return (
          <View style={styles.status}>
            <Text variant="footnote" tone="tertiary">
              {query.trim().length < 3 ? 'Digite ao menos 3 letras para buscar produtos.' : 'Nenhum produto encontrado.'}
            </Text>
          </View>
        );
      case 'doubtful':
        return (
          <Pressable
            onPress={() => setShowDoubtful((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: item.open }}
            style={styles.status}
          >
            <Icon name="alert" size={16} color={c.textTertiary} />
            <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
              {plural(item.count, 'cadastro', 'cadastros')} com valores que não parecem ser de 100 g (porção digitada errado no Open Food Facts)
            </Text>
            <Text variant="footnote" tone="accent">
              {item.open ? 'Ocultar' : 'Ver'}
            </Text>
          </Pressable>
        );
      case 'empty':
        return <EmptyState compact icon={item.icon} title={item.title} message={item.message} />;
      case 'manual':
        return (
          <ListRow
            style={{ marginTop: space[4] }}
            title="Não encontrou? Cadastre manualmente"
            titleTone="accent"
            subtitle="Use os valores da embalagem"
            leading={
              <View style={[styles.favIcon, { backgroundColor: c.accentSoft }]}>
                <Icon name="pencil" size={17} color={c.accent} />
              </View>
            }
            onPress={() =>
              router.push({
                pathname: '/alimento/[id]',
                params: { id: 'novo', nome: query.trim(), ...(favTarget ? {} : { data: date, refeicao: String(meal?.id ?? '') }) },
              })
            }
          />
        );
    }
  };

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <IconButton icon="x" label="Fechar" onPress={goBack} size={22} style={{ marginLeft: -8 }} />
        {favTarget ? (
          <View style={{ flex: 1, marginLeft: space[1] }}>
            <Text variant="headline" numberOfLines={1}>
              Incluir na favorita
            </Text>
            <Text variant="footnote" tone="secondary" numberOfLines={1}>
              {targetName}
            </Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Refeição: ${meal?.name}. Trocar`}
            onPress={() => setMealPicker(true)}
            style={({ pressed }) => [{ flex: 1, marginLeft: space[1] }, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text variant="headline" numberOfLines={1}>
                {meal?.name ?? 'Refeição'}
              </Text>
              <Icon name="chevron-down" size={16} color={c.textTertiary} />
            </View>
            <Text variant="footnote" tone="secondary" numberOfLines={1}>
              {date === todayISO() ? 'Hoje' : formatShort(date)}
              {added > 0 ? ` · ${plural(added, 'adicionado', 'adicionados')}` : ''}
            </Text>
          </Pressable>
        )}
        {added > 0 ? (
          <Pressable onPress={goBack} hitSlop={8} style={{ paddingHorizontal: space[2] }}>
            <Text variant="calloutMedium" tone="accent">
              Concluir
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.searchWrap}>
        <Field
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar alimento ou marca"
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Buscar alimento"
          leading={<Icon name="search" size={18} color={c.textTertiary} />}
          trailing={
            query ? (
              <IconButton icon="x" label="Limpar busca" size={18} color={c.textTertiary} onPress={() => setQuery('')} style={{ marginRight: -8 }} />
            ) : (
              <IconButton
                icon="scan"
                label="Ler código de barras"
                size={20}
                onPress={() =>
                  router.push({ pathname: '/scanner', params: favTarget ? { favorita: String(favTarget) } : { data: date, refeicao: String(meal?.id ?? '') } })
                }
                style={{ marginRight: -8 }}
              />
            )
          }
        />
        {!searching ? (
          <Segmented
            style={{ marginTop: space[3] }}
            options={
              favTarget
                ? [
                    { value: 'recentes', label: 'Recentes' },
                    { value: 'favoritos', label: 'Favoritos' },
                  ]
                : [
                    { value: 'recentes', label: 'Recentes' },
                    { value: 'favoritos', label: 'Favoritos' },
                    { value: 'favoritas', label: 'Refeições' },
                  ]
            }
            value={tab}
            onChange={setTab}
          />
        ) : null}
      </View>

      {!q.data ? (
        <LoadingState />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.key}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: insets.bottom + 96, paddingTop: searching ? 0 : space[2] }}
          initialNumToRender={14}
        />
      )}

      <QuantitySheet
        visible={!!picked}
        onClose={() => setPicked(null)}
        food={pickedFood}
        mode="add"
        targetLabel={favTarget ? undefined : meal?.name}
        lastUsed={picked?.kind === 'local' ? picked.last : null}
        onConfirm={confirmPicked}
        favorite={
          picked?.kind === 'local'
            ? {
                value: picked.food.isFavorite,
                onToggle: async () => {
                  const f = picked.food;
                  await mutate((db) => setFavorite(db, f.id, !f.isFavorite));
                  setPicked({ ...picked, food: { ...f, isFavorite: !f.isFavorite } });
                },
              }
            : undefined
        }
      />

      <Sheet visible={mealPicker} onClose={() => setMealPicker(false)} title="Adicionar em">
        {q.data?.meals.map((m) => (
          <SheetAction
            key={m.id}
            label={m.name}
            hint={m.time}
            icon={<Icon name={m.id === meal?.id ? 'check' : 'clock'} size={18} color={m.id === meal?.id ? c.accent : c.textTertiary} />}
            onPress={() => {
              setMealId(m.id);
              setMealPicker(false);
            }}
          />
        ))}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, height: 60 },
  searchWrap: { paddingHorizontal: gutter, paddingBottom: space[2] },
  favIcon: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: gutter, paddingVertical: space[3] },
});

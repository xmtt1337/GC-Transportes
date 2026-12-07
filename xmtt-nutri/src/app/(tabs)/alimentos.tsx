/**
 * Alimentos: os cadastrados no aparelho (editar, favoritar, arquivar/restaurar) e as
 * refeições favoritas.
 */
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listArchivedFoods, listFoods, restoreFood } from '@/db/foods';
import { listFavoriteMeals } from '@/db/favorites';
import { fmtKcal, plural } from '@/lib/format';
import { portionNutrients, sumNutrients } from '@/lib/nutrition';
import { matchScore, normalize, tokens } from '@/lib/text';
import type { Food } from '@/lib/types';
import { useMutation, useQuery } from '@/state/data';
import { LocalFoodRow } from '@/features/food/FoodRows';
import { EmptyState, ListRow, TabHeader } from '@/ui/blocks';
import { Button, Chip, Field, IconButton, Segmented } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, radius, space } from '@/ui/theme';

type Tab = 'alimentos' | 'favoritas';
type Filter = 'todos' | 'favoritos' | 'arquivados';

export default function FoodsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const mutate = useMutation();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('alimentos');
  const [filter, setFilter] = useState<Filter>('todos');
  const [query, setQuery] = useState('');

  const foods = useQuery(async (db) => ({ active: await listFoods(db), archived: await listArchivedFoods(db) }), []);
  const favs = useQuery((db) => listFavoriteMeals(db), []);

  const list = useMemo(() => {
    if (!foods.data) return [];
    const base = filter === 'arquivados' ? foods.data.archived : filter === 'favoritos' ? foods.data.active.filter((f) => f.isFavorite) : foods.data.active;
    const t = tokens(query);
    if (!t.length) return base;
    return base
      .map((f) => ({ f, s: matchScore(normalize(`${f.name} ${f.brand ?? ''}`), t) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.f);
  }, [foods.data, filter, query]);

  const restore = async (f: Food) => {
    await mutate((db) => restoreFood(db, f.id));
    toast({ message: `${f.name} de volta aos seus alimentos` });
  };

  const header = (
    <View>
      <View style={styles.block}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'alimentos', label: 'Meus alimentos' },
            { value: 'favoritas', label: 'Refeições favoritas' },
          ]}
        />
      </View>
      {tab === 'alimentos' ? (
        <View style={styles.block}>
          <Field
            containerStyle={{ marginTop: space[3] }}
            placeholder="Filtrar por nome ou marca"
            value={query}
            onChangeText={setQuery}
            leading={<Icon name="search" size={18} color={c.textTertiary} />}
            trailing={query ? <IconButton icon="x" label="Limpar filtro" size={16} color={c.textTertiary} onPress={() => setQuery('')} style={{ marginRight: -8 }} /> : undefined}
            accessibilityLabel="Filtrar alimentos"
          />
          <View style={styles.chips}>
            <Chip label="Todos" selected={filter === 'todos'} onPress={() => setFilter('todos')} />
            <Chip label="Favoritos" icon="star" selected={filter === 'favoritos'} onPress={() => setFilter('favoritos')} />
            <Chip label="Arquivados" selected={filter === 'arquivados'} onPress={() => setFilter('arquivados')} />
          </View>
          <Text variant="caption" tone="tertiary" num style={{ marginTop: space[3], marginBottom: space[1] }}>
            {plural(list.length, 'alimento', 'alimentos')}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <TabHeader
        title="Alimentos"
        right={
          <>
            <IconButton icon="scan" label="Cadastrar pelo código de barras" onPress={() => router.push('/scanner')} />
            <IconButton icon="plus" label="Novo alimento" tone="accent" onPress={() => router.push({ pathname: '/alimento/[id]', params: { id: 'novo' } })} />
          </>
        }
      />
      {tab === 'alimentos' ? (
        <FlatList
          data={list}
          keyExtractor={(f) => String(f.id)}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: space[10] }}
          renderItem={({ item }) =>
            filter === 'arquivados' ? (
              <View style={styles.archivedRow}>
                <View style={{ flex: 1, opacity: 0.6 }}>
                  <LocalFoodRow food={item} onPress={() => router.push({ pathname: '/alimento/[id]', params: { id: String(item.id) } })} />
                </View>
                <Button label="Restaurar" variant="ghost" size="sm" onPress={() => restore(item)} style={{ marginRight: gutter - 8 }} />
              </View>
            ) : (
              <LocalFoodRow food={item} onPress={() => router.push({ pathname: '/alimento/[id]', params: { id: String(item.id) } })} />
            )
          }
          ListEmptyComponent={
            foods.data ? (
              <EmptyState
                compact
                icon={filter === 'favoritos' ? 'star' : 'apple'}
                title={query ? 'Nada encontrado' : filter === 'favoritos' ? 'Sem favoritos' : filter === 'arquivados' ? 'Nada arquivado' : 'Nenhum alimento'}
                message={
                  query
                    ? 'Para buscar na TACO e no Open Food Facts, use o + do diário.'
                    : filter === 'favoritos'
                      ? 'Toque na estrela ao registrar ou editar um alimento.'
                      : undefined
                }
              />
            ) : undefined
          }
        />
      ) : (
        <FlatList
          data={favs.data ?? []}
          keyExtractor={(f) => String(f.id)}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: space[10] }}
          renderItem={({ item }) => {
            const t = sumNutrients(item.items.map((i) => portionNutrients(i.food, i.food.refAmount, i.quantity, i.food.oilOption ? i.oilG : null)));
            return (
              <ListRow
                title={item.name}
                subtitle={`${plural(item.items.length, 'item', 'itens')} · ${fmtKcal(t.kcal)} kcal · usada ${plural(item.useCount, 'vez', 'vezes')}`}
                leading={
                  <View style={[styles.favIcon, { backgroundColor: c.raised }]}>
                    <Icon name="star" size={17} color={c.textSecondary} />
                  </View>
                }
                chevron
                onPress={() => router.push({ pathname: '/favorita/[id]', params: { id: String(item.id) } })}
              />
            );
          }}
          ListEmptyComponent={
            favs.data ? (
              <EmptyState
                compact
                icon="bookmark-plus"
                title="Nenhuma refeição favorita"
                message="No diário, toque em ··· de uma refeição e escolha “Salvar como refeição favorita”. Depois é só repetir com um toque."
              />
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: gutter },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  archivedRow: { flexDirection: 'row', alignItems: 'center' },
  favIcon: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

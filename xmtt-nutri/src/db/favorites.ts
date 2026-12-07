/**
 * Refeições favoritas: a composição (alimentos + quantidades) fica salva e pode ser
 * aplicada de novo com um toque, ajustando quantidades antes se quiser.
 */
import { nowStamp } from '../lib/dates.ts';
import { cleanName } from '../lib/text.ts';
import type { FavoriteMeal, FavoriteMealItem } from '../lib/types.ts';
import { addEntry } from './entries.ts';
import { rowToFood, type FoodRow } from './foods.ts';
import type { Db } from './types.ts';

export interface FavoriteItemInput {
  foodId: number;
  quantity: number;
  measureCount?: number | null;
  oilG?: number | null;
}

interface FavRow {
  id: number;
  name: string;
  use_count: number;
  last_used_at: string | null;
}

type ItemRow = FoodRow & {
  item_id: number;
  favorite_meal_id: number;
  item_quantity: number;
  item_measure_count: number | null;
  item_oil_g: number | null;
  item_position: number;
};

async function itemsOf(db: Db, ids: number[]): Promise<Map<number, FavoriteMealItem[]>> {
  const map = new Map<number, FavoriteMealItem[]>();
  if (ids.length === 0) return map;
  const rows = await db.getAllAsync<ItemRow>(
    `SELECT f.*, i.id AS item_id, i.favorite_meal_id, i.quantity AS item_quantity, i.measure_count AS item_measure_count,
       i.oil_g AS item_oil_g, i.position AS item_position
     FROM favorite_meal_items i JOIN foods f ON f.id = i.food_id
     WHERE i.favorite_meal_id IN (${ids.map(() => '?').join(',')})
     ORDER BY i.position, i.id`,
    ids,
  );
  for (const r of rows) {
    const list = map.get(r.favorite_meal_id) ?? [];
    list.push({
      id: r.item_id,
      favoriteMealId: r.favorite_meal_id,
      foodId: r.id,
      quantity: r.item_quantity,
      measureCount: r.item_measure_count,
      oilG: r.item_oil_g,
      position: r.item_position,
      food: rowToFood(r),
    });
    map.set(r.favorite_meal_id, list);
  }
  return map;
}

export async function listFavoriteMeals(db: Db): Promise<FavoriteMeal[]> {
  const rows = await db.getAllAsync<FavRow>(
    'SELECT * FROM favorite_meals ORDER BY use_count DESC, COALESCE(last_used_at, created_at) DESC',
    [],
  );
  const items = await itemsOf(db, rows.map((r) => r.id));
  return rows.map((r) => ({ id: r.id, name: r.name, useCount: r.use_count, lastUsedAt: r.last_used_at, items: items.get(r.id) ?? [] }));
}

export async function getFavoriteMeal(db: Db, id: number): Promise<FavoriteMeal | null> {
  const r = await db.getFirstAsync<FavRow>('SELECT * FROM favorite_meals WHERE id = ?', [id]);
  if (!r) return null;
  const items = await itemsOf(db, [id]);
  return { id: r.id, name: r.name, useCount: r.use_count, lastUsedAt: r.last_used_at, items: items.get(id) ?? [] };
}

async function writeItems(db: Db, favId: number, items: FavoriteItemInput[]) {
  await db.runAsync('DELETE FROM favorite_meal_items WHERE favorite_meal_id = ?', [favId]);
  for (const [i, it] of items.entries()) {
    if (!(it.quantity > 0)) throw new Error('Quantidade inválida em um dos itens.');
    await db.runAsync(
      'INSERT INTO favorite_meal_items (favorite_meal_id, food_id, quantity, measure_count, oil_g, position) VALUES (?, ?, ?, ?, ?, ?)',
      [favId, it.foodId, it.quantity, it.measureCount ?? null, it.oilG ?? null, i],
    );
  }
}

export async function createFavoriteMeal(db: Db, name: string, items: FavoriteItemInput[]): Promise<number> {
  if (!cleanName(name)) throw new Error('Dê um nome para a refeição.');
  if (items.length === 0) throw new Error('A refeição precisa de pelo menos um alimento.');
  let id = 0;
  await db.withTransactionAsync(async () => {
    const now = nowStamp();
    const r = await db.runAsync('INSERT INTO favorite_meals (name, created_at, updated_at) VALUES (?, ?, ?)', [cleanName(name), now, now]);
    id = r.lastInsertRowId;
    await writeItems(db, id, items);
  });
  return id;
}

/** Salva os alimentos de uma refeição do diário como favorita. */
export async function createFavoriteFromMeal(db: Db, name: string, date: string, mealId: number): Promise<number> {
  const rows = await db.getAllAsync<{ food_id: number; quantity: number; measure_count: number | null; oil_g: number | null }>(
    'SELECT food_id, quantity, measure_count, oil_g FROM food_entries WHERE date = ? AND meal_id = ? AND food_id IS NOT NULL ORDER BY position, id',
    [date, mealId],
  );
  return createFavoriteMeal(
    db,
    name,
    rows.map((r) => ({ foodId: r.food_id, quantity: r.quantity, measureCount: r.measure_count, oilG: r.oil_g })),
  );
}

export async function updateFavoriteMeal(db: Db, id: number, name: string, items: FavoriteItemInput[]): Promise<void> {
  if (!cleanName(name)) throw new Error('Dê um nome para a refeição.');
  if (items.length === 0) throw new Error('A refeição precisa de pelo menos um alimento.');
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE favorite_meals SET name = ?, updated_at = ? WHERE id = ?', [cleanName(name), nowStamp(), id]);
    await writeItems(db, id, items);
  });
}

export async function addItemToFavorite(db: Db, id: number, item: FavoriteItemInput): Promise<void> {
  const pos = await db.getFirstAsync<{ p: number | null }>('SELECT MAX(position) AS p FROM favorite_meal_items WHERE favorite_meal_id = ?', [id]);
  await db.runAsync(
    'INSERT INTO favorite_meal_items (favorite_meal_id, food_id, quantity, measure_count, oil_g, position) VALUES (?, ?, ?, ?, ?, ?)',
    [id, item.foodId, item.quantity, item.measureCount ?? null, item.oilG ?? null, (pos?.p ?? -1) + 1],
  );
  await db.runAsync('UPDATE favorite_meals SET updated_at = ? WHERE id = ?', [nowStamp(), id]);
}

export async function deleteFavoriteMeal(db: Db, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM favorite_meal_items WHERE favorite_meal_id = ?', [id]);
    await db.runAsync('DELETE FROM favorite_meals WHERE id = ?', [id]);
  });
}

/**
 * Adiciona os itens da favorita ao diário. `items` permite trocar quantidades (ou
 * deixar itens de fora) só desta vez, sem mudar a favorita.
 */
export async function applyFavoriteMeal(
  db: Db,
  id: number,
  date: string,
  mealId: number,
  items?: FavoriteItemInput[],
): Promise<number> {
  const fav = await getFavoriteMeal(db, id);
  if (!fav) throw new Error('Refeição favorita não encontrada.');
  const list: FavoriteItemInput[] = items ?? fav.items.map((i) => ({ foodId: i.foodId, quantity: i.quantity, measureCount: i.measureCount, oilG: i.oilG }));
  const foods = new Map(fav.items.map((i) => [i.foodId, i.food]));
  let n = 0;
  await db.withTransactionAsync(async () => {
    for (const it of list) {
      const food = foods.get(it.foodId);
      if (!food || !(it.quantity > 0)) continue;
      await addEntry(db, { date, mealId, food, quantity: it.quantity, measureCount: it.measureCount, oilG: it.oilG });
      n++;
    }
    await db.runAsync('UPDATE favorite_meals SET use_count = use_count + 1, last_used_at = ? WHERE id = ?', [nowStamp(), id]);
  });
  return n;
}

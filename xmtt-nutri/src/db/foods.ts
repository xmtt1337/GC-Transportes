/**
 * Repositório de alimentos (tabela foods).
 */
import { nowStamp } from '../lib/dates.ts';
import { normalize } from '../lib/text.ts';
import type { BasisKind, Food, FoodInput, RefUnit, Source } from '../lib/types.ts';
import { bool, int, type Db, type SqlParam } from './types.ts';

export interface FoodRow {
  id: number;
  name: string;
  brand: string | null;
  search_key: string;
  category: string;
  icon: string;
  basis: BasisKind;
  ref_amount: number;
  ref_unit: RefUnit;
  measure_label: string | null;
  measure_amount: number | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  source: Source;
  source_ref: string | null;
  is_estimate: number;
  oil_option: number;
  barcode: string | null;
  image_url: string | null;
  taco_id: number | null;
  is_favorite: number;
  archived: number;
  created_at: string;
  updated_at: string;
}

export function rowToFood(r: FoodRow): Food {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    category: r.category,
    icon: r.icon,
    basis: r.basis,
    refAmount: r.ref_amount,
    refUnit: r.ref_unit,
    measureLabel: r.measure_label,
    measureAmount: r.measure_amount,
    kcal: r.kcal,
    protein: r.protein,
    carbs: r.carbs,
    fat: r.fat,
    fiber: r.fiber,
    source: r.source,
    sourceRef: r.source_ref,
    isEstimate: bool(r.is_estimate),
    oilOption: bool(r.oil_option),
    barcode: r.barcode,
    imageUrl: r.image_url,
    tacoId: r.taco_id,
    isFavorite: bool(r.is_favorite),
    archived: bool(r.archived),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function searchKey(name: string, brand: string | null): string {
  return normalize(`${name} ${brand ?? ''}`);
}

function validate(f: FoodInput): void {
  if (!f.name.trim()) throw new Error('Informe o nome do alimento.');
  if (!(f.refAmount > 0)) throw new Error('A quantidade de referência precisa ser maior que zero.');
  if (f.measureAmount != null && !(f.measureAmount > 0)) throw new Error('A medida caseira precisa ser maior que zero.');
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const) {
    const v = f[k];
    if (v != null && (!Number.isFinite(v) || v < 0)) throw new Error('Valores nutricionais não podem ser negativos.');
  }
}

function values(f: FoodInput): SqlParam[] {
  return [
    f.name.trim(),
    f.brand?.trim() || null,
    searchKey(f.name, f.brand),
    f.category,
    f.icon,
    f.basis,
    f.refAmount,
    f.refUnit,
    f.measureLabel?.trim() || null,
    f.measureLabel?.trim() ? f.measureAmount : null,
    f.kcal,
    f.protein,
    f.carbs,
    f.fat,
    f.fiber,
    f.source,
    f.sourceRef,
    int(f.isEstimate),
    int(f.oilOption),
    f.barcode,
    f.imageUrl,
    f.tacoId,
  ];
}

const COLS =
  'name, brand, search_key, category, icon, basis, ref_amount, ref_unit, measure_label, measure_amount, kcal, protein, carbs, fat, fiber, source, source_ref, is_estimate, oil_option, barcode, image_url, taco_id';

export async function insertFood(db: Db, f: FoodInput): Promise<number> {
  validate(f);
  const now = nowStamp();
  const r = await db.runAsync(
    `INSERT INTO foods (${COLS}, is_favorite, created_at, updated_at) VALUES (${COLS.split(',').map(() => '?').join(', ')}, ?, ?, ?)`,
    [...values(f), int(f.isFavorite), now, now],
  );
  return r.lastInsertRowId;
}

/** Altera o cadastro. Registros antigos do diário não mudam (têm snapshot). */
export async function updateFood(db: Db, id: number, f: FoodInput): Promise<void> {
  validate(f);
  const sets = COLS.split(',').map((c) => `${c.trim()} = ?`).join(', ');
  await db.runAsync(`UPDATE foods SET ${sets}, updated_at = ? WHERE id = ?`, [...values(f), nowStamp(), id]);
}

export async function getFood(db: Db, id: number): Promise<Food | null> {
  const r = await db.getFirstAsync<FoodRow>('SELECT * FROM foods WHERE id = ?', [id]);
  return r ? rowToFood(r) : null;
}

/** Todos os alimentos ativos (a busca local filtra em memória: é instantânea). */
export async function listFoods(db: Db): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodRow>('SELECT * FROM foods WHERE archived = 0 ORDER BY name COLLATE NOCASE', []);
  return rows.map(rowToFood);
}

export async function listArchivedFoods(db: Db): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodRow>('SELECT * FROM foods WHERE archived = 1 ORDER BY name COLLATE NOCASE', []);
  return rows.map(rowToFood);
}

export async function listFavoriteFoods(db: Db): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodRow>(
    'SELECT * FROM foods WHERE archived = 0 AND is_favorite = 1 ORDER BY name COLLATE NOCASE',
    [],
  );
  return rows.map(rowToFood);
}

export async function setFavorite(db: Db, id: number, favorite: boolean): Promise<void> {
  await db.runAsync('UPDATE foods SET is_favorite = ?, updated_at = ? WHERE id = ?', [int(favorite), nowStamp(), id]);
}

/**
 * "Excluir" alimento: arquiva. Some das listas e da busca, mas os registros do diário
 * e as refeições favoritas que o usam continuam íntegros.
 */
export async function archiveFood(db: Db, id: number): Promise<void> {
  await db.runAsync('UPDATE foods SET archived = 1, is_favorite = 0, updated_at = ? WHERE id = ?', [nowStamp(), id]);
}

export async function restoreFood(db: Db, id: number): Promise<void> {
  await db.runAsync('UPDATE foods SET archived = 0, updated_at = ? WHERE id = ?', [nowStamp(), id]);
}

export async function findByBarcode(db: Db, barcode: string): Promise<Food | null> {
  const r = await db.getFirstAsync<FoodRow>(
    'SELECT * FROM foods WHERE barcode = ? ORDER BY archived ASC, id DESC LIMIT 1',
    [barcode],
  );
  return r ? rowToFood(r) : null;
}

export async function findByTacoId(db: Db, tacoId: number): Promise<Food | null> {
  const r = await db.getFirstAsync<FoodRow>(
    'SELECT * FROM foods WHERE taco_id = ? ORDER BY archived ASC, id ASC LIMIT 1',
    [tacoId],
  );
  return r ? rowToFood(r) : null;
}

/** IDs TACO já presentes em "Meus alimentos" (para não duplicar na busca). */
export async function importedTacoIds(db: Db): Promise<Set<number>> {
  const rows = await db.getAllAsync<{ taco_id: number }>(
    'SELECT taco_id FROM foods WHERE taco_id IS NOT NULL AND archived = 0',
    [],
  );
  return new Set(rows.map((r) => r.taco_id));
}

/**
 * Salva localmente um alimento vindo da TACO ou do Open Food Facts, sem duplicar:
 * se já existe (mesmo nº TACO ou código de barras), reaproveita e reativa.
 */
export async function importFood(db: Db, input: FoodInput): Promise<Food> {
  let existing: Food | null = null;
  if (input.tacoId != null) existing = await findByTacoId(db, input.tacoId);
  if (!existing && input.barcode) existing = await findByBarcode(db, input.barcode);
  if (existing) {
    if (existing.archived) await restoreFood(db, existing.id);
    return (await getFood(db, existing.id))!;
  }
  const id = await insertFood(db, input);
  return (await getFood(db, id))!;
}

export interface RecentFood {
  food: Food;
  lastQuantity: number;
  lastMeasureCount: number | null;
  lastOilG: number | null;
}

/**
 * Alimentos usados recentemente, com a última quantidade (para adicionar com 1 toque).
 * Os mais usados na refeição escolhida (últimos 30 dias) vêm primeiro.
 */
export async function recentFoods(db: Db, opts: { mealId?: number | null; since?: string; limit?: number } = {}): Promise<RecentFood[]> {
  const rows = await db.getAllAsync<FoodRow & { last_quantity: number; last_measure_count: number | null; last_oil_g: number | null; meal_hits: number }>(
    `SELECT f.*, e.quantity AS last_quantity, e.measure_count AS last_measure_count, e.oil_g AS last_oil_g,
       (SELECT COUNT(*) FROM food_entries x WHERE x.food_id = f.id AND x.meal_id = ? AND x.date >= ?) AS meal_hits
     FROM foods f
     JOIN (SELECT food_id, MAX(id) AS last_id FROM food_entries WHERE food_id IS NOT NULL GROUP BY food_id) r ON r.food_id = f.id
     JOIN food_entries e ON e.id = r.last_id
     WHERE f.archived = 0
     ORDER BY meal_hits DESC, e.id DESC
     LIMIT ?`,
    [opts.mealId ?? -1, opts.since ?? '0000-00-00', opts.limit ?? 30],
  );
  return rows.map((r) => ({
    food: rowToFood(r),
    lastQuantity: r.last_quantity,
    lastMeasureCount: r.last_measure_count,
    lastOilG: r.last_oil_g,
  }));
}

/** Última quantidade registrada de um alimento (sugestão na tela de quantidade). */
export async function lastUsage(db: Db, foodId: number): Promise<{ quantity: number; measureCount: number | null; oilG: number | null } | null> {
  const r = await db.getFirstAsync<{ quantity: number; measure_count: number | null; oil_g: number | null }>(
    'SELECT quantity, measure_count, oil_g FROM food_entries WHERE food_id = ? ORDER BY id DESC LIMIT 1',
    [foodId],
  );
  return r ? { quantity: r.quantity, measureCount: r.measure_count, oilG: r.oil_g } : null;
}

/** Quantas vezes cada alimento foi usado (para ordenar a busca local). */
export async function usageCounts(db: Db): Promise<Map<number, number>> {
  const rows = await db.getAllAsync<{ food_id: number; n: number }>(
    'SELECT food_id, COUNT(*) AS n FROM food_entries WHERE food_id IS NOT NULL GROUP BY food_id',
    [],
  );
  return new Map(rows.map((r) => [r.food_id, r.n]));
}

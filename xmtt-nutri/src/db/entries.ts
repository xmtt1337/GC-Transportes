/**
 * Diário: alimentos registrados por dia e refeição (tabela food_entries).
 * Cada registro guarda o snapshot dos valores do alimento no momento do registro.
 */
import { nowStamp } from '../lib/dates.ts';
import { portionNutrients, sumNutrients } from '../lib/nutrition.ts';
import type { Entry, Food, Nutrients, RefUnit, Source, Totals } from '../lib/types.ts';
import { bool, int, type Db } from './types.ts';

interface EntryRow {
  id: number;
  date: string;
  meal_id: number;
  food_id: number | null;
  name: string;
  brand: string | null;
  icon: string;
  source: Source;
  is_estimate: number;
  ref_amount: number;
  ref_unit: RefUnit;
  base_kcal: number | null;
  base_protein: number | null;
  base_carbs: number | null;
  base_fat: number | null;
  base_fiber: number | null;
  measure_label: string | null;
  measure_amount: number | null;
  quantity: number;
  measure_count: number | null;
  oil_g: number | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  position: number;
  created_at: string;
}

function rowToEntry(r: EntryRow): Entry {
  return {
    id: r.id,
    date: r.date,
    mealId: r.meal_id,
    foodId: r.food_id,
    name: r.name,
    brand: r.brand,
    icon: r.icon,
    source: r.source,
    isEstimate: bool(r.is_estimate),
    refAmount: r.ref_amount,
    refUnit: r.ref_unit,
    base: { kcal: r.base_kcal, protein: r.base_protein, carbs: r.base_carbs, fat: r.base_fat, fiber: r.base_fiber },
    measureLabel: r.measure_label,
    measureAmount: r.measure_amount,
    quantity: r.quantity,
    measureCount: r.measure_count,
    oilG: r.oil_g,
    total: { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fiber: r.fiber },
    position: r.position,
    createdAt: r.created_at,
  };
}

export interface AddEntryInput {
  date: string;
  mealId: number;
  food: Food;
  quantity: number;
  measureCount?: number | null;
  oilG?: number | null;
}

function checkQuantity(q: number, oil?: number | null) {
  if (!Number.isFinite(q) || q <= 0) throw new Error('Informe uma quantidade maior que zero.');
  if (oil != null && (!Number.isFinite(oil) || oil < 0)) throw new Error('Quantidade de óleo inválida.');
}

async function nextPosition(db: Db, date: string, mealId: number): Promise<number> {
  const r = await db.getFirstAsync<{ p: number | null }>(
    'SELECT MAX(position) AS p FROM food_entries WHERE date = ? AND meal_id = ?',
    [date, mealId],
  );
  return (r?.p ?? -1) + 1;
}

async function insertSnapshot(
  db: Db,
  e: Omit<Entry, 'id' | 'createdAt' | 'total' | 'position'> & { position?: number },
): Promise<number> {
  const total = portionNutrients(e.base, e.refAmount, e.quantity, e.oilG);
  const now = nowStamp();
  const position = e.position ?? (await nextPosition(db, e.date, e.mealId));
  const r = await db.runAsync(
    `INSERT INTO food_entries (date, meal_id, food_id, name, brand, icon, source, is_estimate, ref_amount, ref_unit,
       base_kcal, base_protein, base_carbs, base_fat, base_fiber, measure_label, measure_amount, quantity, measure_count, oil_g,
       kcal, protein, carbs, fat, fiber, position, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      e.date, e.mealId, e.foodId, e.name, e.brand, e.icon, e.source, int(e.isEstimate), e.refAmount, e.refUnit,
      e.base.kcal, e.base.protein, e.base.carbs, e.base.fat, e.base.fiber, e.measureLabel, e.measureAmount,
      e.quantity, e.measureCount, e.oilG && e.oilG > 0 ? e.oilG : null,
      total.kcal, total.protein, total.carbs, total.fat, total.fiber, position, now, now,
    ],
  );
  return r.lastInsertRowId;
}

/** Registra um alimento no diário copiando os valores atuais do cadastro. */
export async function addEntry(db: Db, input: AddEntryInput): Promise<number> {
  checkQuantity(input.quantity, input.oilG);
  const f = input.food;
  const base: Nutrients = { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fiber: f.fiber };
  return insertSnapshot(db, {
    date: input.date,
    mealId: input.mealId,
    foodId: f.id,
    name: f.name,
    brand: f.brand,
    icon: f.icon,
    source: f.source,
    isEstimate: f.isEstimate,
    refAmount: f.refAmount,
    refUnit: f.refUnit,
    base,
    measureLabel: f.measureLabel,
    measureAmount: f.measureAmount,
    quantity: input.quantity,
    measureCount: input.measureCount ?? null,
    oilG: f.oilOption ? input.oilG ?? null : null,
  });
}

export async function getEntry(db: Db, id: number): Promise<Entry | null> {
  const r = await db.getFirstAsync<EntryRow>('SELECT * FROM food_entries WHERE id = ?', [id]);
  return r ? rowToEntry(r) : null;
}

export async function listEntries(db: Db, date: string): Promise<Entry[]> {
  const rows = await db.getAllAsync<EntryRow>(
    'SELECT * FROM food_entries WHERE date = ? ORDER BY meal_id, position, id',
    [date],
  );
  return rows.map(rowToEntry);
}

/** Altera quantidade/óleo/refeição. Recalcula a partir do snapshot, não do cadastro atual. */
export async function updateEntry(
  db: Db,
  id: number,
  patch: { quantity: number; measureCount?: number | null; oilG?: number | null; mealId?: number },
): Promise<void> {
  checkQuantity(patch.quantity, patch.oilG);
  const e = await getEntry(db, id);
  if (!e) throw new Error('Registro não encontrado.');
  const oil = patch.oilG === undefined ? e.oilG : patch.oilG;
  const t = portionNutrients(e.base, e.refAmount, patch.quantity, oil);
  const mealId = patch.mealId ?? e.mealId;
  const position = mealId !== e.mealId ? await nextPosition(db, e.date, mealId) : e.position;
  await db.runAsync(
    `UPDATE food_entries SET quantity = ?, measure_count = ?, oil_g = ?, kcal = ?, protein = ?, carbs = ?, fat = ?, fiber = ?,
       meal_id = ?, position = ?, updated_at = ? WHERE id = ?`,
    [
      patch.quantity, patch.measureCount ?? null, oil && oil > 0 ? oil : null,
      t.kcal, t.protein, t.carbs, t.fat, t.fiber, mealId, position, nowStamp(), id,
    ],
  );
}

/** Exclui e devolve o registro (para "Desfazer"). */
export async function deleteEntry(db: Db, id: number): Promise<Entry | null> {
  const e = await getEntry(db, id);
  if (!e) return null;
  await db.runAsync('DELETE FROM food_entries WHERE id = ?', [id]);
  return e;
}

/** Recoloca um registro excluído, com os mesmos valores. */
export async function restoreEntry(db: Db, e: Entry): Promise<number> {
  return insertSnapshot(db, { ...e, position: e.position });
}

/**
 * Repete a alimentação de outro dia: copia os registros (com o mesmo snapshot)
 * de `from` para `to`. `mealIds` limita às refeições escolhidas.
 */
export async function copyEntries(db: Db, from: string, to: string, mealIds?: number[]): Promise<number> {
  const src = (await listEntries(db, from)).filter((e) => !mealIds || mealIds.includes(e.mealId));
  let n = 0;
  await db.withTransactionAsync(async () => {
    for (const e of src) {
      await insertSnapshot(db, { ...e, date: to, position: undefined });
      n++;
    }
  });
  return n;
}

export function totalsOf(entries: readonly Entry[]): Totals {
  return sumNutrients(entries.map((e) => e.total));
}

export interface DaySummary {
  date: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  count: number;
  /** registros com energia desconhecida */
  unknownKcal: number;
}

/** Totais por dia num intervalo (dias sem registro não aparecem). */
export async function daySummaries(db: Db, from: string, to: string): Promise<DaySummary[]> {
  const rows = await db.getAllAsync<DaySummary>(
    `SELECT date,
       COALESCE(SUM(kcal), 0) AS kcal, COALESCE(SUM(protein), 0) AS protein,
       COALESCE(SUM(carbs), 0) AS carbs, COALESCE(SUM(fat), 0) AS fat,
       COUNT(*) AS count, SUM(CASE WHEN kcal IS NULL THEN 1 ELSE 0 END) AS unknownKcal
     FROM food_entries WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date`,
    [from, to],
  );
  return rows;
}

/** Dias com pelo menos um registro, no intervalo. */
export async function datesWithEntries(db: Db, from: string, to: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ date: string }>(
    'SELECT DISTINCT date FROM food_entries WHERE date BETWEEN ? AND ? ORDER BY date DESC',
    [from, to],
  );
  return rows.map((r) => r.date);
}

/** Dias anteriores com registro (para "repetir outro dia"). */
export async function recentDatesWithEntries(db: Db, before: string, limit = 14): Promise<DaySummary[]> {
  return db.getAllAsync<DaySummary>(
    `SELECT date,
       COALESCE(SUM(kcal), 0) AS kcal, COALESCE(SUM(protein), 0) AS protein,
       COALESCE(SUM(carbs), 0) AS carbs, COALESCE(SUM(fat), 0) AS fat,
       COUNT(*) AS count, SUM(CASE WHEN kcal IS NULL THEN 1 ELSE 0 END) AS unknownKcal
     FROM food_entries WHERE date < ? GROUP BY date ORDER BY date DESC LIMIT ?`,
    [before, limit],
  );
}

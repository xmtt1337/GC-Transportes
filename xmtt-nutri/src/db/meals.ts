/**
 * Refeições do dia (Café da manhã, Almoço...) e horários.
 */
import { isValidTime, nowStamp } from '../lib/dates.ts';
import { cleanName } from '../lib/text.ts';
import type { Meal } from '../lib/types.ts';
import { bool, type Db } from './types.ts';

interface MealRow {
  id: number;
  name: string;
  time: string;
  position: number;
  archived: number;
}

const toMeal = (r: MealRow): Meal => ({ id: r.id, name: r.name, time: r.time, position: r.position, archived: bool(r.archived) });

const ORDER = 'ORDER BY time, position, id';

export async function listMeals(db: Db, includeArchived = false): Promise<Meal[]> {
  const rows = await db.getAllAsync<MealRow>(
    `SELECT * FROM meals ${includeArchived ? '' : 'WHERE archived = 0'} ${ORDER}`,
    [],
  );
  return rows.map(toMeal);
}

/** Refeições ativas + arquivadas que tenham registros nesse dia (histórico íntegro). */
export async function mealsForDate(db: Db, date: string): Promise<Meal[]> {
  const rows = await db.getAllAsync<MealRow>(
    `SELECT * FROM meals WHERE archived = 0 OR id IN (SELECT DISTINCT meal_id FROM food_entries WHERE date = ?) ${ORDER}`,
    [date],
  );
  return rows.map(toMeal);
}

function check(name: string, time: string) {
  if (!cleanName(name)) throw new Error('Informe o nome da refeição.');
  if (!isValidTime(time)) throw new Error('Horário inválido. Use o formato 00:00.');
}

export async function createMeal(db: Db, name: string, time: string): Promise<number> {
  check(name, time);
  const pos = await db.getFirstAsync<{ p: number | null }>('SELECT MAX(position) AS p FROM meals', []);
  const r = await db.runAsync('INSERT INTO meals (name, time, position, created_at) VALUES (?, ?, ?, ?)', [
    cleanName(name),
    time,
    (pos?.p ?? -1) + 1,
    nowStamp(),
  ]);
  return r.lastInsertRowId;
}

export async function updateMeal(db: Db, id: number, name: string, time: string): Promise<void> {
  check(name, time);
  await db.runAsync('UPDATE meals SET name = ?, time = ? WHERE id = ?', [cleanName(name), time, id]);
}

/** Remove a refeição da lista do dia a dia. Registros antigos continuam no histórico. */
export async function archiveMeal(db: Db, id: number): Promise<void> {
  const active = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM meals WHERE archived = 0', []);
  if ((active?.n ?? 0) <= 1) throw new Error('Mantenha pelo menos uma refeição.');
  await db.runAsync('UPDATE meals SET archived = 1 WHERE id = ?', [id]);
}

/** Volta uma refeição arquivada para a lista do dia a dia. */
export async function restoreMeal(db: Db, id: number): Promise<void> {
  await db.runAsync('UPDATE meals SET archived = 0 WHERE id = ?', [id]);
}

/**
 * Refeição sugerida para um horário: a última cujo horário já passou (com 45 min de
 * antecedência), ou a primeira do dia.
 */
export function suggestMeal(meals: readonly Meal[], minutesNow: number): Meal | null {
  if (meals.length === 0) return null;
  const sorted = [...meals].sort((a, b) => a.time.localeCompare(b.time));
  let pick = sorted[0];
  for (const m of sorted) {
    const [h, mm] = m.time.split(':').map(Number);
    if (h * 60 + mm - 45 <= minutesNow) pick = m;
  }
  return pick;
}

/**
 * Troca as refeições pelo modelo escolhido no cadastro — só enquanto o diário está vazio
 * (refeições com registros nunca são apagadas). Devolve true se trocou.
 */
export async function applyMealTemplate(db: Db, meals: readonly { name: string; time: string }[]): Promise<boolean> {
  const used = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM food_entries', []);
  if (used?.n) return false;
  const now = nowStamp();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM meals', []);
    for (const [i, m] of meals.entries()) {
      await db.runAsync('INSERT INTO meals (name, time, position, created_at) VALUES (?, ?, ?, ?)', [m.name, m.time, i, now]);
    }
  });
  return true;
}

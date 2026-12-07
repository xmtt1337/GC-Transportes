/**
 * Metas diárias (com data de vigência), peso corporal e preferências.
 */
import { isISODate, nowStamp } from '../lib/dates.ts';
import type { Goals, WeightRecord } from '../lib/types.ts';
import { DEFAULT_GOALS } from './schema.ts';
import type { Db } from './types.ts';

interface GoalRow {
  start_date: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

const toGoals = (r: GoalRow): Goals => ({ kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat });

/** Metas vigentes num dia: a última definida até essa data. */
export async function getGoals(db: Db, date: string): Promise<Goals> {
  const r =
    (await db.getFirstAsync<GoalRow>('SELECT * FROM daily_goals WHERE start_date <= ? ORDER BY start_date DESC LIMIT 1', [date])) ??
    (await db.getFirstAsync<GoalRow>('SELECT * FROM daily_goals ORDER BY start_date ASC LIMIT 1', []));
  return r ? toGoals(r) : { ...DEFAULT_GOALS };
}

export interface GoalPeriod extends Goals {
  startDate: string;
}

export async function goalTimeline(db: Db): Promise<GoalPeriod[]> {
  const rows = await db.getAllAsync<GoalRow>('SELECT * FROM daily_goals ORDER BY start_date ASC', []);
  return rows.map((r) => ({ startDate: r.start_date, ...toGoals(r) }));
}

/** Meta vigente numa data, a partir da linha do tempo já carregada. */
export function goalsAt(timeline: readonly GoalPeriod[], date: string): Goals {
  let pick = timeline[0];
  for (const p of timeline) if (p.startDate <= date) pick = p;
  return pick ? { kcal: pick.kcal, protein: pick.protein, carbs: pick.carbs, fat: pick.fat } : { ...DEFAULT_GOALS };
}

/**
 * Define metas a partir de uma data. Dias anteriores continuam comparados com a meta
 * que valia na época.
 */
export async function setGoals(db: Db, goals: Goals, fromDate: string): Promise<void> {
  if (!isISODate(fromDate)) throw new Error('Data inválida.');
  for (const v of [goals.kcal, goals.protein, goals.carbs, goals.fat]) {
    if (!Number.isFinite(v) || v <= 0) throw new Error('As metas precisam ser maiores que zero.');
  }
  await db.runAsync(
    `INSERT INTO daily_goals (start_date, kcal, protein, carbs, fat, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(start_date) DO UPDATE SET kcal = excluded.kcal, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat`,
    [fromDate, goals.kcal, goals.protein, goals.carbs, goals.fat, nowStamp()],
  );
}

interface WeightRow {
  id: number;
  date: string;
  weight_kg: number;
}

const toWeight = (r: WeightRow): WeightRecord => ({ id: r.id, date: r.date, weightKg: r.weight_kg });

export async function upsertWeight(db: Db, date: string, kg: number): Promise<void> {
  if (!isISODate(date)) throw new Error('Data inválida.');
  if (!Number.isFinite(kg) || kg < 20 || kg > 400) throw new Error('Informe um peso entre 20 e 400 kg.');
  const now = nowStamp();
  await db.runAsync(
    `INSERT INTO weight_records (date, weight_kg, created_at, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET weight_kg = excluded.weight_kg, updated_at = excluded.updated_at`,
    [date, kg, now, now],
  );
}

export async function deleteWeight(db: Db, date: string): Promise<void> {
  await db.runAsync('DELETE FROM weight_records WHERE date = ?', [date]);
}

export async function getWeight(db: Db, date: string): Promise<WeightRecord | null> {
  const r = await db.getFirstAsync<WeightRow>('SELECT * FROM weight_records WHERE date = ?', [date]);
  return r ? toWeight(r) : null;
}

/** Pesos em ordem crescente de data. */
export async function listWeights(db: Db, from = '0000-00-00', to = '9999-12-31'): Promise<WeightRecord[]> {
  const rows = await db.getAllAsync<WeightRow>(
    'SELECT * FROM weight_records WHERE date BETWEEN ? AND ? ORDER BY date ASC',
    [from, to],
  );
  return rows.map(toWeight);
}

/** Últimos registros, do mais novo para o mais antigo. */
export async function latestWeights(db: Db, limit = 30): Promise<WeightRecord[]> {
  const rows = await db.getAllAsync<WeightRow>('SELECT * FROM weight_records ORDER BY date DESC LIMIT ?', [limit]);
  return rows.map(toWeight);
}

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return r?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

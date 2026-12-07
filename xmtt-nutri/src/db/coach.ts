/**
 * Monta a entrada das recomendações a partir do banco: o que já foi comido no dia, o que a
 * pessoa costuma comer em cada refeição e os alimentos que ela usa.
 */
import { addDays } from '../lib/dates.ts';
import { coach, type CoachAdvice, type CoachEntry, type CoachFood, type CoachMeal, type Macros } from '../lib/coach.ts';
import { coachFoods, type UsageRow } from '../lib/coach-foods.ts';
import { tacoById, tacoToFoodInput } from '../lib/reference.ts';
import type { Food } from '../lib/types.ts';
import { listEntries } from './entries.ts';
import { findByTacoId, getFood, importFood, listFoods } from './foods.ts';
import { mealsForDate } from './meals.ts';
import { getGoals, getProfile } from './profile.ts';
import type { Db } from './types.ts';

/** Dias olhados para saber o que a pessoa costuma comer em cada refeição. */
const TYPICAL_DAYS = 14;
/** Com menos dias registrados que isso, a média ainda não diz nada. */
const TYPICAL_MIN_DAYS = 3;
/** Dias olhados para saber quais alimentos a pessoa usa. */
const USAGE_DAYS = 45;

const zero = (): Macros => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 });

/** Média por refeição nos dias registrados antes de `date` (refeição pulada conta como zero). */
export async function typicalByMeal(db: Db, date: string): Promise<Map<number, Macros>> {
  const rows = await db.getAllAsync<{ date: string; meal_id: number; kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }>(
    `SELECT date, meal_id, SUM(kcal) AS kcal, SUM(protein) AS protein, SUM(carbs) AS carbs, SUM(fat) AS fat
     FROM food_entries WHERE date >= ? AND date < ? GROUP BY date, meal_id`,
    [addDays(date, -TYPICAL_DAYS), date],
  );
  const days = new Set(rows.map((r) => r.date));
  const out = new Map<number, Macros>();
  if (days.size < TYPICAL_MIN_DAYS) return out;
  for (const r of rows) {
    const m = out.get(r.meal_id) ?? zero();
    out.set(r.meal_id, {
      kcal: m.kcal + (r.kcal ?? 0) / days.size,
      protein: m.protein + (r.protein ?? 0) / days.size,
      carbs: m.carbs + (r.carbs ?? 0) / days.size,
      fat: m.fat + (r.fat ?? 0) / days.size,
    });
  }
  return out;
}

export interface CoachData {
  advice: CoachAdvice | null;
  /** Para saber se vale a pena mostrar algo (sem cadastro, o app não opina). */
  hasProfile: boolean;
}

/**
 * Recomendações para um dia. `now` decide se é hoje (projeta o resto do dia), um dia que
 * passou (sugere para os próximos) ou um dia futuro (nada a dizer).
 */
export async function loadCoach(db: Db, date: string, now: Date, today: string): Promise<CoachData> {
  const profile = await getProfile(db);
  if (!profile || date > today) return { advice: null, hasProfile: !!profile };

  const [meals, entries, goals, typical, foods, usage] = await Promise.all([
    mealsForDate(db, date),
    listEntries(db, date),
    getGoals(db, date),
    typicalByMeal(db, date),
    listFoods(db),
    db.getAllAsync<UsageRow>(
      'SELECT food_id AS foodId, meal_id AS mealId, quantity FROM food_entries WHERE food_id IS NOT NULL AND date >= ? AND date <= ?',
      [addDays(today, -USAGE_DAYS), today],
    ),
  ]);
  // dia sem nenhum registro: nada para corrigir ainda
  if (!entries.length) return { advice: null, hasProfile: true };
  // dia que passou com menos da metade das refeições registradas: provavelmente faltou
  // registrar, não comer — sugerir comida a mais seria errado
  const activeMeals = meals.filter((m) => !m.archived);
  const filled = new Set(entries.map((e) => e.mealId)).size;
  if (date < today && filled * 2 < activeMeals.length) return { advice: null, hasProfile: true };

  const coachMeals: CoachMeal[] = meals
    .filter((m) => !m.archived || entries.some((e) => e.mealId === m.id))
    .map((m) => {
      const consumed = zero();
      for (const e of entries) {
        if (e.mealId !== m.id) continue;
        consumed.kcal += e.total.kcal ?? 0;
        consumed.protein += e.total.protein ?? 0;
        consumed.carbs += e.total.carbs ?? 0;
        consumed.fat += e.total.fat ?? 0;
      }
      return { id: m.id, name: m.name, time: m.time, consumed, typical: typical.get(m.id) ?? null };
    });
  const tacoOf = new Map(foods.map((f) => [f.id, f.tacoId]));
  const coachEntries: CoachEntry[] = entries.map((e) => ({
    mealId: e.mealId,
    foodId: e.foodId,
    tacoId: e.foodId != null ? tacoOf.get(e.foodId) ?? null : null,
    name: e.name,
    quantity: e.quantity,
    unit: e.refUnit,
    kcal: e.total.kcal ?? 0,
    protein: e.total.protein ?? 0,
  }));

  const advice = coach({
    goals,
    objective: profile.objective,
    meals: coachMeals,
    entries: coachEntries,
    nowMinutes: date === today ? now.getHours() * 60 + now.getMinutes() : null,
    foods: coachFoods(foods, usage, meals),
  });
  return { advice, hasProfile: true };
}

/** O alimento da sugestão como cadastro (importa da TACO na primeira vez). */
export async function foodForSuggestion(db: Db, food: CoachFood): Promise<Food | null> {
  if ('foodId' in food.ref) return getFood(db, food.ref.foodId);
  const existing = await findByTacoId(db, food.ref.tacoId);
  if (existing) return existing;
  const ref = tacoById(food.ref.tacoId);
  return ref ? importFood(db, tacoToFoodInput(ref)) : null;
}

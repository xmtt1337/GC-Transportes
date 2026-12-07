/**
 * Alimentos que as recomendações podem sugerir:
 * - os da própria pessoa, usados nos últimos dias, com porções perto do que ela costuma comer;
 * - básicos da TACO, cada um só nos tipos de refeição em que faz sentido e com porções
 *   realistas (mínimo, máximo e passo). Ovo e pão francês contam por unidade de 50 g
 *   (aproximação usual; a TACO dá valores por 100 g).
 */
import { tacoById } from './reference.ts';
import { mealKind, type CoachFood, type CoachMeal, type MealKind } from './coach.ts';
import type { Food, Meal } from './types.ts';

interface Staple {
  tacoId: number;
  name: string;
  kinds: MealKind[];
  step: number;
  min: number;
  max: number;
  piece?: CoachFood['piece'];
}

export const STAPLES: readonly Staple[] = [
  { tacoId: 410, name: 'frango grelhado (peito)', kinds: ['principal'], step: 25, min: 100, max: 200 },
  { tacoId: 377, name: 'patinho grelhado', kinds: ['principal'], step: 25, min: 100, max: 150 },
  { tacoId: 488, name: 'ovo cozido', kinds: ['cafe', 'lanche', 'principal'], step: 50, min: 50, max: 150, piece: { singular: 'ovo cozido', plural: 'ovos cozidos', amount: 50 } },
  { tacoId: 277, name: 'atum em conserva', kinds: ['principal', 'lanche'], step: 30, min: 60, max: 120 },
  { tacoId: 461, name: 'queijo minas frescal', kinds: ['cafe', 'lanche'], step: 30, min: 30, max: 60 },
  { tacoId: 561, name: 'feijão carioca cozido', kinds: ['principal'], step: 40, min: 80, max: 160 },
  { tacoId: 3, name: 'arroz branco cozido', kinds: ['principal'], step: 50, min: 50, max: 150 },
  { tacoId: 88, name: 'batata-doce cozida', kinds: ['principal', 'lanche'], step: 50, min: 100, max: 200 },
  { tacoId: 129, name: 'mandioca cozida', kinds: ['principal'], step: 50, min: 100, max: 200 },
  { tacoId: 533, name: 'cuscuz de milho', kinds: ['cafe', 'principal'], step: 50, min: 100, max: 200 },
  { tacoId: 53, name: 'pão francês', kinds: ['cafe', 'lanche'], step: 50, min: 50, max: 100, piece: { singular: 'pão francês', plural: 'pães franceses', amount: 50 } },
  { tacoId: 7, name: 'aveia em flocos', kinds: ['cafe', 'lanche'], step: 10, min: 20, max: 60 },
  { tacoId: 182, name: 'banana prata', kinds: ['cafe', 'lanche'], step: 50, min: 100, max: 200 },
  { tacoId: 163, name: 'abacate', kinds: ['cafe', 'lanche'], step: 50, min: 50, max: 100 },
  { tacoId: 260, name: 'azeite de oliva', kinds: ['principal'], step: 5, min: 5, max: 10 },
  { tacoId: 558, name: 'amendoim torrado', kinds: ['lanche'], step: 10, min: 20, max: 40 },
  { tacoId: 589, name: 'castanha-do-pará', kinds: ['cafe', 'lanche'], step: 5, min: 10, max: 20 },
];

export function stapleFoods(): CoachFood[] {
  const out: CoachFood[] = [];
  for (const s of STAPLES) {
    const r = tacoById(s.tacoId);
    if (!r || r.kcal == null || r.protein == null || r.carbs == null || r.fat == null) continue;
    out.push({
      ref: { tacoId: s.tacoId },
      name: s.name,
      per100: { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat },
      unit: 'g',
      piece: s.piece,
      step: s.step,
      min: s.min,
      max: s.max,
      kinds: s.kinds,
      usedIn: [],
      uses: 0,
    });
  }
  return out;
}

export interface UsageRow {
  foodId: number;
  mealId: number;
  quantity: number;
}

const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** Nome no meio da frase: "150 g de frango..." (marca e siglas ficam como estão). */
function inSentence(name: string, brand: string | null): string {
  if (brand || name.length < 2 || name[1] === name[1].toUpperCase()) return name;
  return name[0].toLowerCase() + name.slice(1);
}

/**
 * Alimentos da pessoa usados ao menos 2 vezes, com dados completos e medidos em g/ml.
 * A porção sugerida fica entre metade e uma porção do que ela costuma registrar (o teto
 * vale para a refeição inteira: o que já foi comido dele ali é descontado).
 */
export function personalFoods(foods: readonly Food[], usage: readonly UsageRow[], meals: readonly Meal[]): CoachFood[] {
  const byFood = new Map<number, UsageRow[]>();
  for (const u of usage) byFood.set(u.foodId, [...(byFood.get(u.foodId) ?? []), u]);
  const mealById = new Map(meals.map((m) => [m.id, m]));
  const out: CoachFood[] = [];
  for (const f of foods) {
    const rows = byFood.get(f.id);
    if (!rows || rows.length < 2 || f.archived || f.refUnit === 'un') continue;
    if (f.kcal == null || f.protein == null || f.carbs == null || f.fat == null || !(f.kcal > 0)) continue;
    const k = 100 / f.refAmount;
    const typical = median(rows.map((r) => r.quantity));
    if (!(typical > 0)) continue;
    const step = typical >= 100 ? 25 : typical >= 30 ? 10 : 5;
    const counts = new Map<number, number>();
    for (const r of rows) counts.set(r.mealId, (counts.get(r.mealId) ?? 0) + 1);
    const usedIn = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const kinds = [...new Set(usedIn.map((id) => mealById.get(id)).filter((m): m is Meal => !!m).map((m) => mealKind(m.name)))];
    out.push({
      ref: { foodId: f.id },
      name: inSentence(f.name, f.brand),
      per100: { kcal: f.kcal * k, protein: f.protein * k, carbs: f.carbs * k, fat: f.fat * k },
      unit: f.refUnit,
      step,
      min: Math.max(step, Math.round((typical * 0.5) / step) * step),
      // acréscimo de no máximo uma porção habitual
      max: Math.max(step, Math.round(typical / step) * step),
      kinds,
      usedIn,
      uses: rows.length,
    });
  }
  return out;
}

/** Todos os candidatos: os da pessoa primeiro (o coach dá preferência a eles), depois os básicos. */
export function coachFoods(foods: readonly Food[], usage: readonly UsageRow[], meals: readonly Meal[]): CoachFood[] {
  const personal = personalFoods(foods, usage, meals);
  const personalTaco = new Set(foods.filter((f) => personal.some((p) => 'foodId' in p.ref && p.ref.foodId === f.id) && f.tacoId).map((f) => f.tacoId));
  return [...personal, ...stapleFoods().filter((s) => !('tacoId' in s.ref && personalTaco.has(s.ref.tacoId)))];
}

export type { CoachMeal };

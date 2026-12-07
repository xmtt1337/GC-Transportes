/**
 * Cálculos nutricionais. Tudo em precisão total (double); arredondamento só na tela.
 */
import type { Food, Goals, Nutrients, NutrientKey, RefUnit, Totals } from './types.ts';

export const NUTRIENT_KEYS: readonly NutrientKey[] = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

/**
 * Óleo vegetal por 100 g — TACO 4ª ed., nº 272 (óleo de soja). Os demais óleos da TACO
 * (canola, girassol, milho, oliva) têm os mesmos valores: 884 kcal e 100 g de lipídeos.
 */
export const OIL_PER_100G: Nutrients = { kcal: 884, protein: 0, carbs: 0, fat: 100, fiber: 0 };

export const EMPTY_NUTRIENTS: Nutrients = { kcal: null, protein: null, carbs: null, fat: null, fiber: null };

/**
 * Nutrientes de uma porção.
 * @param per nutrientes por `refAmount`
 * @param refAmount quantidade de referência (100 g, 1 un, 150 g...)
 * @param quantity quantidade consumida, na mesma unidade da referência
 * @param oilG óleo de preparo informado (g); ausente = nenhum óleo considerado
 */
export function portionNutrients(
  per: Nutrients,
  refAmount: number,
  quantity: number,
  oilG?: number | null,
): Nutrients {
  const factor = refAmount > 0 ? quantity / refAmount : 0;
  const oil = oilG && oilG > 0 ? oilG / 100 : 0;
  const out = { ...EMPTY_NUTRIENTS };
  for (const k of NUTRIENT_KEYS) {
    const v = per[k];
    if (v == null) continue;
    out[k] = v * factor + (OIL_PER_100G[k] as number) * oil;
  }
  return out;
}

/** Soma valores conhecidos e conta os desconhecidos por nutriente. */
export function sumNutrients(items: readonly Nutrients[]): Totals {
  const t: Totals = {
    kcal: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    unknown: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
    count: items.length,
  };
  for (const it of items) {
    for (const k of NUTRIENT_KEYS) {
      const v = it[k];
      if (v == null) t.unknown[k] += 1;
      else t[k] += v;
    }
  }
  return t;
}

/** Quanto falta para a meta (negativo = acima da meta). */
export function remaining(goal: number, consumed: number): number {
  return goal - consumed;
}

/** Progresso 0..1 (limitado) para barras. */
export function progress(consumed: number, goal: number): number {
  if (!(goal > 0)) return 0;
  return Math.min(1, Math.max(0, consumed / goal));
}

/**
 * Distribuição da energia entre macronutrientes (fatores 4/4/9), em frações que somam 1.
 * Retorna null quando não há macros registrados.
 */
export function macroSplit(t: Pick<Totals, 'protein' | 'carbs' | 'fat'>): { protein: number; carbs: number; fat: number } | null {
  const p = t.protein * 4;
  const c = t.carbs * 4;
  const f = t.fat * 9;
  const sum = p + c + f;
  if (!(sum > 0)) return null;
  return { protein: p / sum, carbs: c / sum, fat: f / sum };
}

/** Energia estimada pelos macros (Atwater geral 4/4/9). */
export function atwaterKcal(n: Pick<Nutrients, 'protein' | 'carbs' | 'fat'>): number | null {
  if (n.protein == null || n.carbs == null || n.fat == null) return null;
  return n.protein * 4 + n.carbs * 4 + n.fat * 9;
}

/**
 * Verifica se os valores por 100 g/ml são fisicamente possíveis.
 * Devolve a lista de problemas (vazia = ok).
 */
export function plausibilityIssues(per100: Nutrients): string[] {
  const issues: string[] = [];
  const { kcal, protein, carbs, fat, fiber } = per100;
  for (const [k, v] of Object.entries(per100)) {
    if (v != null && (!Number.isFinite(v) || v < 0)) issues.push(`${k} inválido`);
  }
  if (kcal != null && kcal > 950) issues.push('energia acima de 950 kcal em 100 g');
  for (const [k, v] of [['proteína', protein], ['carboidrato', carbs], ['gordura', fat]] as const) {
    if (v != null && v > 100) issues.push(`${k} acima de 100 g em 100 g`);
  }
  const mass = (protein ?? 0) + (carbs ?? 0) + (fat ?? 0);
  if (mass > 105) issues.push('macronutrientes somam mais de 100 g em 100 g');
  if (fiber != null && carbs != null && fiber > 100) issues.push('fibra acima de 100 g');
  return issues;
}

/**
 * A energia informada bate com os macros? Tolerância larga porque fibras, polióis,
 * álcool e fatores específicos (TACO usa fatores por alimento) mudam a conta.
 */
export function energyConsistent(per100: Nutrients): boolean {
  const est = atwaterKcal(per100);
  if (est == null || per100.kcal == null) return true;
  return Math.abs(est - per100.kcal) <= Math.max(40, per100.kcal * 0.25);
}

/** Converte os nutrientes do alimento para "por 100 da unidade de referência" quando possível. */
export function per100(food: Pick<Food, 'refAmount' | 'refUnit'> & Nutrients): Nutrients | null {
  if (food.refUnit === 'un') return null;
  return portionNutrients(food, food.refAmount, 100);
}

/** Quantidade (na unidade de referência) a partir de N medidas caseiras. */
export function quantityFromMeasure(count: number, measureAmount: number): number {
  return count * measureAmount;
}

/** Rótulo curto da unidade de referência. */
export function unitLabel(unit: RefUnit): string {
  return unit === 'un' ? 'un' : unit;
}

/** Diferença entre consumo e meta para cada macro. */
export function goalGap(goals: Goals, t: Pick<Totals, 'kcal' | 'protein' | 'carbs' | 'fat'>) {
  return {
    kcal: remaining(goals.kcal, t.kcal),
    protein: remaining(goals.protein, t.protein),
    carbs: remaining(goals.carbs, t.carbs),
    fat: remaining(goals.fat, t.fat),
  };
}

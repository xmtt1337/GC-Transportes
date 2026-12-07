/**
 * Metas diárias a partir do cadastro da pessoa (sexo, idade, altura, peso, atividade, objetivo).
 *
 * 1. Gasto em repouso: Mifflin-St Jeor (1990), a equação que melhor estima o gasto de adultos.
 *      homens   10 × peso + 6,25 × altura − 5 × idade + 5
 *      mulheres 10 × peso + 6,25 × altura − 5 × idade − 161
 * 2. Gasto do dia: repouso × fator de atividade (1,2 a 1,9).
 * 3. Objetivo: ganhar massa soma 10/15/20 % (devagar/moderado/rápido); perder gordura tira
 *    10/20/25 %; manter não muda. Nunca abaixo do gasto em repouso nem de 1.500 kcal (homens)
 *    / 1.200 kcal (mulheres).
 * 4. Proteína por quilo: 2,0 g (ganhar), 1,8 g (manter), 2,2 g (perder, para preservar músculo),
 *    dentro da faixa de 1,6–2,2 g/kg das revisões sobre treino de força. Acima de IMC 30, usa o
 *    peso equivalente a IMC 30 (o excedente é sobretudo gordura).
 * 5. Gordura: 25 % das calorias, com mínimo de 0,6 g/kg.
 * 6. Carboidrato: o que sobra das calorias.
 *
 * Fontes e observações em docs/CALCULO.md. Não substitui orientação de nutricionista.
 */
import type { Goals } from './types.ts';

export type Sex = 'm' | 'f';
export type Activity = 'sedentario' | 'leve' | 'moderado' | 'alto' | 'muito_alto';
export type Objective = 'ganhar' | 'manter' | 'perder';
export type Pace = 'devagar' | 'moderado' | 'rapido';

export interface BodyProfile {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  objective: Objective;
  pace: Pace;
}

export const ACTIVITY: Record<Activity, { factor: number; label: string; detail: string }> = {
  sedentario: { factor: 1.2, label: 'Sedentário', detail: 'Trabalho sentado e sem treino' },
  leve: { factor: 1.375, label: 'Pouco ativo', detail: 'Treina 1 a 3 vezes por semana' },
  moderado: { factor: 1.55, label: 'Ativo', detail: 'Treina 3 a 5 vezes por semana' },
  alto: { factor: 1.725, label: 'Muito ativo', detail: 'Treina 6 ou 7 vezes por semana' },
  muito_alto: { factor: 1.9, label: 'Atleta', detail: 'Treina 2 vezes por dia ou faz trabalho braçal pesado' },
};

export const OBJECTIVE: Record<Objective, { label: string; detail: string }> = {
  ganhar: { label: 'Ganhar massa', detail: 'Comer acima do gasto para ganhar músculo' },
  manter: { label: 'Manter o peso', detail: 'Comer o que gasta e melhorar a composição' },
  perder: { label: 'Perder gordura', detail: 'Comer abaixo do gasto preservando músculo' },
};

/** Ajuste das calorias sobre o gasto do dia, por objetivo e ritmo. */
export const PACE_ADJUST: Record<Exclude<Objective, 'manter'>, Record<Pace, number>> = {
  ganhar: { devagar: 0.1, moderado: 0.15, rapido: 0.2 },
  perder: { devagar: -0.1, moderado: -0.2, rapido: -0.25 },
};

export const PACE_LABEL: Record<Pace, string> = { devagar: 'Devagar', moderado: 'Moderado', rapido: 'Rápido' };

const PROTEIN_PER_KG: Record<Objective, number> = { ganhar: 2.0, manter: 1.8, perder: 2.2 };
const FAT_SHARE = 0.25;
const FAT_MIN_PER_KG = 0.6;
const KCAL_FLOOR: Record<Sex, number> = { m: 1500, f: 1200 };
/** Energia de 1 kg de massa corporal, para estimar a variação por semana. */
const KCAL_PER_KG = 7700;

export const LIMITS = {
  age: { min: 16, max: 100 },
  heightCm: { min: 120, max: 230 },
  weightKg: { min: 30, max: 300 },
} as const;

export interface PlanResult extends Goals {
  bmr: number;
  tdee: number;
  /** Ajuste aplicado sobre o gasto (ex.: 0,15 = +15 %). */
  adjust: number;
  /** Variação de peso esperada por semana, em kg (positiva = ganho). */
  weeklyKg: number;
  proteinPerKg: number;
  /** Peso usado para proteína e gordura (limitado a IMC 30). */
  refWeightKg: number;
  /** Avisos para mostrar junto do resultado. */
  notes: string[];
}

export function bmi(weightKg: number, heightCm: number): number {
  const h = heightCm / 100;
  return weightKg / (h * h);
}

/** Gasto em repouso (Mifflin-St Jeor). */
export function restingKcal(p: Pick<BodyProfile, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'm' ? 5 : -161);
}

const round = (v: number, step: number) => Math.round(v / step) * step;

/** Erros de preenchimento (vazio = válido). */
export function profileErrors(p: Partial<BodyProfile>): Partial<Record<keyof BodyProfile, string>> {
  const e: Partial<Record<keyof BodyProfile, string>> = {};
  if (p.sex !== 'm' && p.sex !== 'f') e.sex = 'Escolha uma opção.';
  const range = (k: 'age' | 'heightCm' | 'weightKg', unit: string) => {
    const v = p[k];
    const { min, max } = LIMITS[k];
    if (v == null || !Number.isFinite(v) || v < min || v > max) e[k] = `Informe entre ${min} e ${max}${unit}.`;
  };
  range('age', ' anos');
  range('heightCm', ' cm');
  range('weightKg', ' kg');
  if (!p.activity || !(p.activity in ACTIVITY)) e.activity = 'Escolha uma opção.';
  if (!p.objective || !(p.objective in OBJECTIVE)) e.objective = 'Escolha uma opção.';
  if (p.objective !== 'manter' && (!p.pace || !(p.pace in PACE_LABEL))) e.pace = 'Escolha uma opção.';
  return e;
}

export function calculatePlan(p: BodyProfile): PlanResult {
  const notes: string[] = [];
  const bmr = restingKcal(p);
  const tdee = bmr * ACTIVITY[p.activity].factor;
  const adjust = p.objective === 'manter' ? 0 : PACE_ADJUST[p.objective][p.pace];

  let kcal = tdee * (1 + adjust);
  const floor = Math.max(bmr, KCAL_FLOOR[p.sex]);
  if (p.objective === 'perder' && kcal < floor) {
    kcal = floor;
    notes.push('As calorias ficaram no mínimo seguro; para perder mais rápido, aumente a atividade em vez de comer menos.');
  }
  kcal = round(kcal, 50);

  const h = p.heightCm / 100;
  const refWeightKg = Math.min(p.weightKg, 30 * h * h);
  if (refWeightKg < p.weightKg) notes.push('Proteína e gordura calculadas pelo peso equivalente a IMC 30.');

  const proteinPerKg = PROTEIN_PER_KG[p.objective];
  const protein = round(proteinPerKg * refWeightKg, 5);
  let fat = Math.max((kcal * FAT_SHARE) / 9, FAT_MIN_PER_KG * refWeightKg);
  fat = round(fat, 5);
  let carbs = (kcal - protein * 4 - fat * 9) / 4;
  if (carbs < 50) {
    // calorias baixas demais para a proteína pedida: reduz a gordura até o mínimo
    fat = round(Math.max(FAT_MIN_PER_KG * refWeightKg, (kcal - protein * 4 - 50 * 4) / 9), 5);
    carbs = Math.max(50, (kcal - protein * 4 - fat * 9) / 4);
  }
  carbs = round(carbs, 5);

  if (p.age < 18) notes.push('Para menores de 18 anos, procure um nutricionista: as necessidades mudam com o crescimento.');

  const weeklyKg = ((kcal - tdee) * 7) / KCAL_PER_KG;
  return { kcal, protein, carbs, fat, bmr, tdee, adjust, weeklyKg, proteinPerKg, refWeightKg, notes };
}

/** Idade hoje a partir da idade informada numa data (cadastro guarda idade + data). */
export function ageOn(ageThen: number, setOn: string, today: string): number {
  const [y1, m1, d1] = setOn.split('-').map(Number);
  const [y2, m2, d2] = today.split('-').map(Number);
  let years = y2 - y1;
  if (m2 < m1 || (m2 === m1 && d2 < d1)) years -= 1;
  return ageThen + Math.max(0, years);
}

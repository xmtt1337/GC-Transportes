/**
 * Recomendações para fechar o dia (ou ajustar os próximos), conforme o objetivo.
 *
 * Como decide:
 * 1. Projeta o fim do dia: o que já foi comido + o que a pessoa costuma comer nas refeições
 *    que ainda não aconteceram (média dos últimos dias) ou, sem histórico, a fatia da meta
 *    de cada refeição. Só sugere quando a meta não fecha nem assim.
 * 2. Falta (proteína primeiro, depois calorias/carboidrato, depois gordura): escolhe uma
 *    refeição que ainda vai acontecer e um alimento que faça sentido nela — de preferência um
 *    que a pessoa já come ali; senão, um básico da TACO adequado ao tipo de refeição.
 *    Porções com mínimo, máximo e passo realistas (nada de "1 kg de arroz").
 * 3. Sobra (passou da meta, ou vai passar): limita as calorias das refeições que faltam ou,
 *    se o dia acabou, mostra o item que mais pesou e uma porção menor para a próxima vez.
 * 4. Dia que já passou: aponta a refeição que mais ficou abaixo da sua fatia e sugere o que
 *    acrescentar nela nos próximos dias.
 */
import type { Goals } from './types.ts';
import type { Objective } from './plan.ts';
import { normalize } from './text.ts';

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type MealKind = 'cafe' | 'principal' | 'lanche';
export type Macro = 'protein' | 'carbs' | 'fat' | 'kcal';

export interface CoachMeal {
  id: number;
  name: string;
  /** HH:MM */
  time: string;
  consumed: Macros;
  /** Média do que a pessoa come nessa refeição nos dias registrados; null sem histórico. */
  typical: Macros | null;
}

export interface CoachEntry {
  mealId: number;
  /** Para saber quanto daquele alimento já está na refeição. */
  foodId?: number | null;
  tacoId?: number | null;
  name: string;
  quantity: number;
  unit: 'g' | 'ml' | 'un';
  kcal: number;
  protein: number;
}

export interface CoachFood {
  ref: { foodId: number } | { tacoId: number };
  /** Como entra na frase: "frango grelhado (peito)". */
  name: string;
  /** Por 100 g ou 100 ml. */
  per100: Macros;
  unit: 'g' | 'ml';
  /** Alimentos contados por unidade (ovo, pão francês). */
  piece?: { singular: string; plural: string; amount: number };
  step: number;
  min: number;
  max: number;
  /** Tipos de refeição em que faz sentido. */
  kinds: MealKind[];
  /** Refeições em que a pessoa já comeu (ids). */
  usedIn: number[];
  /** Vezes registradas nos últimos dias (0 para os básicos da TACO). */
  uses: number;
}

export interface CoachInput {
  goals: Goals;
  objective: Objective;
  meals: CoachMeal[];
  entries: CoachEntry[];
  /** Minutos do dia agora (dia de hoje); null quando o dia já passou. */
  nowMinutes: number | null;
  foods: CoachFood[];
}

export type CoachSuggestion =
  | { kind: 'add'; mealId: number; mealName: string; food: CoachFood; amount: number; text: string; adds: Macros; reason: Macro }
  | { kind: 'limit'; mealId: number; mealName: string; maxKcal: number; text: string }
  | { kind: 'reduce'; mealId: number; mealName: string; text: string; saves: number };

export interface CoachAdvice {
  tone: 'short' | 'over';
  title: string;
  detail: string;
  /** Sugestões para os próximos dias (o dia já passou): sem botão de adicionar. */
  forNextDays: boolean;
  suggestions: CoachSuggestion[];
}

/* ---------- regras ---------- */

const KIND_WEIGHT: Record<MealKind, number> = { cafe: 2, principal: 3, lanche: 1.5 };
/** Refeição que já devia ter acontecido (horário + 1 h) conta como feita. */
const MEAL_GRACE_MIN = 60;
const MAX_SUGGESTIONS = 3;

export function mealKind(name: string): MealKind {
  const n = normalize(name);
  if (/\b(almoco|janta|jantar)\b/.test(n)) return 'principal';
  if (/\b(cafe da manha|desjejum)\b/.test(n) || n === 'cafe') return 'cafe';
  return 'lanche';
}

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};

const zero = (): Macros => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
const add = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat });
const scale = (m: Macros, f: number): Macros => ({ kcal: m.kcal * f, protein: m.protein * f, carbs: m.carbs * f, fat: m.fat * f });

/** Papel do alimento pela origem das calorias (proteico, fonte de carboidrato, gordura). */
export function roles(per100: Macros): Macro[] {
  if (!(per100.kcal > 0)) return [];
  const p = (per100.protein * 4) / per100.kcal;
  const c = (per100.carbs * 4) / per100.kcal;
  const f = (per100.fat * 9) / per100.kcal;
  const out: Macro[] = [];
  if (p >= 0.35) out.push('protein');
  if (c >= 0.55) out.push('carbs');
  if (f >= 0.6) out.push('fat');
  return out;
}

const fmtInt = (v: number) => Math.round(v).toLocaleString('pt-BR');

export function describeAmount(food: CoachFood, amount: number): string {
  if (food.piece) {
    const n = Math.round(amount / food.piece.amount);
    return `${n} ${n === 1 ? food.piece.singular : food.piece.plural} (${fmtInt(amount)} ${food.unit})`;
  }
  return `${fmtInt(amount)} ${food.unit} de ${food.name}`;
}

/** Quantidade que cobre `need` do macro, dentro de mínimo/máximo/passo do alimento. */
export function amountFor(food: CoachFood, macro: Macro, need: number): number {
  const per = food.per100[macro] / 100;
  if (!(per > 0) || !(need > 0)) return 0;
  const step = food.piece ? food.piece.amount : food.step;
  const raw = Math.min(food.max, Math.max(food.min, need / per));
  const stepped = Math.round(raw / step) * step;
  return Math.min(food.max, Math.max(food.min, stepped));
}

interface Needs {
  protein: number;
  kcal: number;
  carbs: number;
  fat: number;
}

function tolerances(goals: Goals, objective: Objective) {
  return {
    protein: Math.max(10, goals.protein * 0.08),
    kcalShort: objective === 'perder' ? Infinity : goals.kcal * 0.06,
    carbs: objective === 'perder' ? Infinity : Math.max(20, goals.carbs * 0.1),
    fat: Math.max(15, goals.fat * 0.2),
    kcalOver: goals.kcal * (objective === 'perder' ? 0.03 : objective === 'manter' ? 0.06 : 0.2),
  };
}

/** Quanto deste alimento já está na refeição (no dia analisado). */
function eatenIn(food: CoachFood, mealId: number, entries: readonly CoachEntry[]): number {
  let q = 0;
  for (const e of entries) {
    if (e.mealId !== mealId) continue;
    const same = 'foodId' in food.ref ? e.foodId === food.ref.foodId : e.tacoId === food.ref.tacoId;
    if (same) q += e.quantity;
  }
  return q;
}

/**
 * O alimento com o teto já descontado do que foi comido dele na refeição: o máximo vale
 * para a refeição inteira, não só para o acréscimo (nada de dobrar o prato de arroz).
 */
function withRoom(food: CoachFood, mealId: number, entries: readonly CoachEntry[]): CoachFood | null {
  const already = eatenIn(food, mealId, entries);
  if (!already) return food;
  const max = food.max - already;
  return max >= food.min ? { ...food, max } : null;
}

function pickFood(
  foods: CoachFood[],
  meal: CoachMeal,
  macro: Macro,
  used: Set<CoachFood>,
  kcalRoom: number | null,
  entries: readonly CoachEntry[],
): { food: CoachFood; sized: CoachFood } | null {
  const kind = mealKind(meal.name);
  const role: Macro = macro === 'kcal' ? 'carbs' : macro;
  const fits = foods.filter(
    (f) => !used.has(f) && roles(f.per100).includes(role) && (f.usedIn.includes(meal.id) || f.kinds.includes(kind)) && withRoom(f, meal.id, entries),
  );
  if (!fits.length) return null;
  const score = (f: CoachFood) => {
    let s = 0;
    if (f.usedIn.includes(meal.id)) s += 100 + Math.min(f.uses, 30);
    else if (f.uses > 0) s += 40 + Math.min(f.uses, 30);
    // pouca margem de calorias: prefere o mais "magro" para o macro pedido
    if (kcalRoom != null && macro === 'protein') s += ((f.per100.protein * 4) / f.per100.kcal) * 50;
    return s;
  };
  const food = [...fits].sort((a, b) => score(b) - score(a))[0];
  return { food, sized: withRoom(food, meal.id, entries)! };
}

/* ---------- conselho ---------- */

export function coach(input: CoachInput): CoachAdvice | null {
  const { goals, objective, meals, entries, nowMinutes, foods } = input;
  if (!meals.length) return null;
  const tol = tolerances(goals, objective);
  const weights = meals.map((m) => KIND_WEIGHT[mealKind(m.name)]);
  const wSum = weights.reduce((a, b) => a + b, 0);
  const share = (i: number) => weights[i] / wSum;

  const pastDay = nowMinutes == null;
  const done = meals.map((m) => pastDay || m.consumed.kcal > 0 || toMinutes(m.time) + MEAL_GRACE_MIN < nowMinutes!);
  const consumed = meals.reduce((acc, m) => add(acc, m.consumed), zero());
  const goalMacros: Macros = { kcal: goals.kcal, protein: goals.protein, carbs: goals.carbs, fat: goals.fat };
  const expectedRest = meals.reduce((acc, m, i) => (done[i] ? acc : add(acc, m.typical ?? scale(goalMacros, share(i)))), zero());
  const projected = add(consumed, expectedRest);
  const usedTypical = meals.some((m, i) => !done[i] && m.typical);

  const gap: Needs = {
    protein: goals.protein - projected.protein,
    kcal: goals.kcal - projected.kcal,
    carbs: goals.carbs - projected.carbs,
    fat: goals.fat - projected.fat,
  };
  const remaining = meals.filter((_, i) => !done[i]);

  /* passou (ou vai passar) da meta */
  if (-gap.kcal > tol.kcalOver) {
    const over = -gap.kcal;
    // ganhando massa, comer além do previsto nas próximas refeições não é problema
    if (objective === 'ganhar' && remaining.length) return null;
    const suggestions: CoachSuggestion[] = [];
    if (remaining.length) {
      const budget = Math.max(0, goals.kcal - consumed.kcal);
      const rShare = remaining.map((m) => KIND_WEIGHT[mealKind(m.name)]);
      const rSum = rShare.reduce((a, b) => a + b, 0);
      remaining.forEach((m, i) => {
        const maxKcal = Math.round((budget * rShare[i]) / rSum / 10) * 10;
        suggestions.push({ kind: 'limit', mealId: m.id, mealName: m.name, maxKcal, text: maxKcal > 0 ? `até ${fmtInt(maxKcal)} kcal` : 'a meta já foi: se tiver fome, algo leve e proteico' });
      });
    } else {
      const reducible = entries
        .filter((e) => e.unit !== 'un' && e.kcal > 0 && (e.protein * 4) / e.kcal < 0.35)
        .sort((a, b) => b.kcal - a.kcal);
      const top = reducible[0];
      if (top) {
        const step = top.quantity >= 100 ? 50 : 10;
        const keepFactor = Math.max(0.5, 1 - over / top.kcal);
        const next = Math.max(step, Math.floor((top.quantity * keepFactor) / step) * step);
        const saves = top.kcal * (1 - next / top.quantity);
        const meal = meals.find((m) => m.id === top.mealId);
        if (meal && next < top.quantity) {
          suggestions.push({
            kind: 'reduce',
            mealId: meal.id,
            mealName: meal.name,
            saves,
            text: `${top.name}: ${fmtInt(next)} ${top.unit} em vez de ${fmtInt(top.quantity)} ${top.unit} (−${fmtInt(saves)} kcal)`,
          });
        }
      }
    }
    if (!suggestions.length) return null;
    return {
      tone: 'over',
      title: remaining.length ? `O dia deve passar da meta em ${fmtInt(over)} kcal` : `${pastDay ? 'Passou' : 'Hoje passou'} ${fmtInt(over)} kcal da meta`,
      detail: remaining.length
        ? usedTypical
          ? 'Contando o que você costuma comer. Para fechar dentro da meta:'
          : 'Para fechar dentro da meta:'
        : objective === 'ganhar'
          ? 'Um pouco acima é normal no ganho de massa; se acontecer sempre, ajuste:'
          : 'Para os próximos dias:',
      forNextDays: !remaining.length,
      suggestions,
    };
  }

  /* falta */
  const short: Macro[] = [];
  if (gap.protein > tol.protein) short.push('protein');
  if (gap.kcal > tol.kcalShort) short.push('kcal');
  else if (gap.carbs > tol.carbs) short.push('carbs');
  if (gap.fat > tol.fat && objective !== 'perder') short.push('fat');
  if (!short.length) return null;

  // refeições alvo: as que faltam hoje; dia passado: as que mais ficaram abaixo da sua fatia
  const forNextDays = remaining.length === 0;
  const targetsFor = (macro: Macro): CoachMeal[] => {
    if (!forNextDays) return [...remaining].sort((a, b) => KIND_WEIGHT[mealKind(b.name)] - KIND_WEIGHT[mealKind(a.name)]);
    const key = macro === 'kcal' ? 'kcal' : macro;
    return meals
      .map((m, i) => ({ m, deficit: goalMacros[key] * share(i) - m.consumed[key] }))
      .sort((a, b) => b.deficit - a.deficit)
      .map((x) => x.m);
  };

  const left = { ...gap };
  const used = new Set<CoachFood>();
  const perMeal = new Map<number, number>();
  // uma sugestão por motivo em cada refeição (nada de frango e patinho no mesmo almoço)
  const mealMacro = new Set<string>();
  const suggestions: CoachSuggestion[] = [];
  for (const macro of short) {
    for (let round = 0; round < 2 && suggestions.length < MAX_SUGGESTIONS; round++) {
      const need = macro === 'kcal' ? left.kcal : left[macro];
      if (need <= (macro === 'protein' ? tol.protein / 2 : macro === 'kcal' ? goals.kcal * 0.03 : 10)) break;
      const kcalRoom = objective === 'perder' ? Math.max(0, left.kcal + goals.kcal * 0.03) : null;
      let placed = false;
      for (const meal of targetsFor(macro)) {
        if ((perMeal.get(meal.id) ?? 0) >= 2 || mealMacro.has(`${meal.id}|${macro}`)) continue;
        const picked = pickFood(foods, meal, macro, used, kcalRoom, entries);
        if (!picked) continue;
        const { food, sized } = picked;
        let amount = amountFor(sized, macro, need);
        if (kcalRoom != null && amount > 0) {
          // perdendo gordura: não estoura as calorias para bater a proteína
          const maxByKcal = (kcalRoom / food.per100.kcal) * 100;
          if (maxByKcal < food.min) continue;
          const step = food.piece ? food.piece.amount : food.step;
          amount = Math.min(amount, Math.floor(maxByKcal / step) * step);
        }
        if (amount <= 0) continue;
        const adds = scale(food.per100, amount / 100);
        suggestions.push({ kind: 'add', mealId: meal.id, mealName: meal.name, food, amount, text: describeAmount(food, amount), adds, reason: macro });
        used.add(food);
        perMeal.set(meal.id, (perMeal.get(meal.id) ?? 0) + 1);
        mealMacro.add(`${meal.id}|${macro}`);
        left.protein -= adds.protein;
        left.kcal -= adds.kcal;
        left.carbs -= adds.carbs;
        left.fat -= adds.fat;
        placed = true;
        break;
      }
      if (!placed) break;
    }
  }
  if (!suggestions.length) return null;

  const main = short[0];
  const amountText =
    main === 'protein' ? `${fmtInt(gap.protein)} g de proteína` : main === 'kcal' ? `${fmtInt(gap.kcal)} kcal` : main === 'carbs' ? `${fmtInt(gap.carbs)} g de carboidrato` : `${fmtInt(gap.fat)} g de gordura`;
  return {
    tone: 'short',
    title: !forNextDays ? `Devem faltar ${amountText} para a meta` : pastDay ? `Neste dia faltaram ${amountText}` : `Hoje faltam ${amountText}`,
    detail: forNextDays ? 'Onde acrescentar nos próximos dias:' : usedTypical ? 'Contando o que você costuma comer nas próximas refeições:' : 'Sugestão para as próximas refeições:',
    forNextDays,
    suggestions,
  };
}

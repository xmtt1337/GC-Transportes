/**
 * Base de referência local (TACO) — busca offline, em memória.
 */
import { TACO_GROUPS, TACO_ROWS } from '../data/taco.ts';
import { TACO_GROUP_TO_CATEGORY, suggestIcon } from './categories.ts';
import { matchScore, normalize, tokens } from './text.ts';
import type { FoodInput, Nutrients } from './types.ts';

export interface RefFood extends Nutrients {
  tacoId: number;
  name: string;
  group: string;
  category: string;
  key: string;
}

let index: RefFood[] | null = null;

export function tacoIndex(): RefFood[] {
  if (!index) {
    index = TACO_ROWS.map(([id, name, g, kcal, protein, carbs, fat, fiber]) => {
      const group = TACO_GROUPS[g];
      return {
        tacoId: id,
        name,
        group,
        category: TACO_GROUP_TO_CATEGORY[group] ?? 'outros',
        kcal,
        protein,
        carbs,
        fat,
        fiber,
        key: normalize(name),
      };
    });
  }
  return index;
}

export function tacoById(id: number): RefFood | undefined {
  return tacoIndex().find((r) => r.tacoId === id);
}

/** Busca na TACO por termos (sem acento), ordenada por relevância. */
export function searchTaco(query: string, limit = 25, exclude?: ReadonlySet<number>): RefFood[] {
  const q = tokens(query);
  if (q.length === 0) return [];
  const scored: { r: RefFood; s: number }[] = [];
  for (const r of tacoIndex()) {
    if (exclude?.has(r.tacoId)) continue;
    const s = matchScore(r.key, q);
    if (s >= 0) scored.push({ r, s });
  }
  scored.sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name));
  return scored.slice(0, limit).map((x) => x.r);
}

/** Converte um item da TACO em cadastro de alimento (por 100 g). */
export function tacoToFoodInput(r: RefFood): FoodInput {
  return {
    name: r.name,
    brand: null,
    category: r.category,
    icon: suggestIcon(r.name, r.category),
    basis: '100g',
    refAmount: 100,
    refUnit: 'g',
    measureLabel: null,
    measureAmount: null,
    kcal: r.kcal,
    protein: r.protein,
    carbs: r.carbs,
    fat: r.fat,
    fiber: r.fiber,
    source: 'taco',
    sourceRef: `TACO 4ª ed. · nº ${r.tacoId}`,
    isEstimate: false,
    oilOption: false,
    barcode: null,
    imageUrl: null,
    tacoId: r.tacoId,
  };
}

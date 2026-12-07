/**
 * Tipos do domínio. Nada aqui depende de React Native: a mesma definição é usada
 * pelo app e pelos testes (node:test).
 */

/** Unidade em que a quantidade de um alimento é medida. */
export type RefUnit = 'g' | 'ml' | 'un';

/** A que os valores nutricionais cadastrados se referem. */
export type BasisKind = '100g' | '100ml' | 'unit' | 'portion';

/** De onde vieram os valores nutricionais. */
export type Source = 'taco' | 'tbca' | 'label' | 'off' | 'manual';

export type NutrientKey = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber';

/** `null` = desconhecido. Zero só quando a fonte informa zero. */
export interface Nutrients {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
}

export interface Food extends Nutrients {
  id: number;
  name: string;
  brand: string | null;
  category: string;
  icon: string;
  basis: BasisKind;
  /** Os nutrientes valem para `refAmount` de `refUnit` (ex.: 100 g, 1 un, 150 g). */
  refAmount: number;
  refUnit: RefUnit;
  /** Medida caseira opcional: "unidade" = 50 g, "dosador" = 37,5 g. */
  measureLabel: string | null;
  measureAmount: number | null;
  source: Source;
  sourceRef: string | null;
  isEstimate: boolean;
  oilOption: boolean;
  barcode: string | null;
  imageUrl: string | null;
  tacoId: number | null;
  isFavorite: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Campos editáveis de um alimento (cadastro/edição). */
export type FoodInput = Omit<Food, 'id' | 'createdAt' | 'updatedAt' | 'archived' | 'isFavorite'> & {
  isFavorite?: boolean;
};

export interface Meal {
  id: number;
  name: string;
  /** HH:MM */
  time: string;
  position: number;
  archived: boolean;
}

/**
 * Alimento registrado no diário. Guarda uma cópia (snapshot) dos valores do alimento
 * no momento do registro: editar o cadastro depois não altera o histórico.
 */
export interface Entry {
  id: number;
  date: string;
  mealId: number;
  foodId: number | null;
  name: string;
  brand: string | null;
  icon: string;
  source: Source;
  isEstimate: boolean;
  refAmount: number;
  refUnit: RefUnit;
  /** Nutrientes por `refAmount` (snapshot). */
  base: Nutrients;
  measureLabel: string | null;
  measureAmount: number | null;
  /** Quantidade em `refUnit`. */
  quantity: number;
  /** Quando o usuário digitou em medida caseira (ex.: 4 ovos), quantas medidas. */
  measureCount: number | null;
  /** Óleo de preparo informado (g). */
  oilG: number | null;
  /** Totais calculados (com óleo), em precisão total. */
  total: Nutrients;
  position: number;
  createdAt: string;
}

export interface Goals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface WeightRecord {
  id: number;
  date: string;
  weightKg: number;
}

export interface FavoriteMeal {
  id: number;
  name: string;
  useCount: number;
  lastUsedAt: string | null;
  items: FavoriteMealItem[];
}

export interface FavoriteMealItem {
  id: number;
  favoriteMealId: number;
  foodId: number;
  quantity: number;
  measureCount: number | null;
  oilG: number | null;
  position: number;
  food: Food;
}

/** Soma de nutrientes com a contagem de itens cujo valor é desconhecido. */
export interface Totals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  unknown: Record<NutrientKey, number>;
  count: number;
}

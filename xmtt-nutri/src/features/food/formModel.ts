/**
 * Formulário de alimento: estado em texto (como o usuário digita) e conversão
 * para FoodInput com validação. Campo nutricional vazio = desconhecido, nunca zero.
 */
import type { BasisKind, FoodInput, Nutrients, RefUnit, Source } from '../../lib/types.ts';
import { fmtKcal, parseDecimal, toInputText } from '../../lib/format.ts';
import { atwaterKcal, energyConsistent, per100, plausibilityIssues } from '../../lib/nutrition.ts';
import { suggestIcon } from '../../lib/categories.ts';

export interface FoodFormState {
  name: string;
  brand: string;
  category: string;
  icon: string;
  /** o usuário escolheu o ícone à mão: não trocar ao editar o nome */
  iconTouched: boolean;
  basis: BasisKind;
  portionAmount: string;
  portionUnit: 'g' | 'ml';
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
  measureLabel: string;
  measureAmount: string;
  source: Source;
  sourceRef: string;
  isEstimate: boolean;
  oilOption: boolean;
  barcode: string;
  imageUrl: string | null;
  tacoId: number | null;
}

export type FormField = keyof FoodFormState;

export const NUTRIENT_FIELDS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const;

export function emptyForm(name = '', barcode = ''): FoodFormState {
  return {
    name,
    brand: '',
    category: 'outros',
    icon: suggestIcon(name, 'outros'),
    iconTouched: false,
    basis: '100g',
    portionAmount: '',
    portionUnit: 'g',
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
    measureLabel: '',
    measureAmount: '',
    source: barcode ? 'label' : 'manual',
    sourceRef: '',
    isEstimate: false,
    oilOption: false,
    barcode,
    imageUrl: null,
    tacoId: null,
  };
}

export function formFromFood(f: FoodInput): FoodFormState {
  return {
    name: f.name,
    brand: f.brand ?? '',
    category: f.category,
    icon: f.icon,
    iconTouched: true,
    basis: f.basis,
    portionAmount: f.basis === 'portion' ? toInputText(f.refAmount) : '',
    portionUnit: f.refUnit === 'ml' ? 'ml' : 'g',
    kcal: toInputText(f.kcal),
    protein: toInputText(f.protein),
    carbs: toInputText(f.carbs),
    fat: toInputText(f.fat),
    fiber: toInputText(f.fiber),
    measureLabel: f.measureLabel ?? '',
    measureAmount: toInputText(f.measureAmount),
    source: f.source,
    sourceRef: f.sourceRef ?? '',
    isEstimate: f.isEstimate,
    oilOption: f.oilOption,
    barcode: f.barcode ?? '',
    imageUrl: f.imageUrl,
    tacoId: f.tacoId,
  };
}

/** Quantidade e unidade a que os valores se referem. */
export function referenceOf(s: Pick<FoodFormState, 'basis' | 'portionAmount' | 'portionUnit'>): { refAmount: number | null; refUnit: RefUnit } {
  switch (s.basis) {
    case '100g':
      return { refAmount: 100, refUnit: 'g' };
    case '100ml':
      return { refAmount: 100, refUnit: 'ml' };
    case 'unit':
      return { refAmount: 1, refUnit: 'un' };
    default: {
      const v = parseDecimal(s.portionAmount);
      return { refAmount: v != null && v > 0 ? v : null, refUnit: s.portionUnit };
    }
  }
}

function nutrientsOf(s: FoodFormState): Nutrients {
  const n = (t: string) => {
    const v = parseDecimal(t);
    return v != null && v >= 0 ? v : null;
  };
  return { kcal: n(s.kcal), protein: n(s.protein), carbs: n(s.carbs), fat: n(s.fat), fiber: n(s.fiber) };
}

/** Energia pelos macros (4/4/9) quando a energia está em branco e os três macros foram informados. */
export function kcalSuggestion(s: FoodFormState): number | null {
  if (s.kcal.trim()) return null;
  const n = nutrientsOf(s);
  if (n.protein == null || n.carbs == null || n.fat == null) return null;
  return atwaterKcal(n);
}

/** Valores convertidos para 100 g/ml (só para porção; null quando não dá). */
export function per100Preview(s: FoodFormState): Nutrients | null {
  if (s.basis !== 'portion') return null;
  const { refAmount, refUnit } = referenceOf(s);
  if (refAmount == null) return null;
  return per100({ ...nutrientsOf(s), refAmount, refUnit });
}

export interface BuildResult {
  input: FoodInput | null;
  errors: Partial<Record<FormField, string>>;
  warnings: string[];
}

const DIGITS = /^\d{8,14}$/;

export function buildFood(s: FoodFormState): BuildResult {
  const errors: Partial<Record<FormField, string>> = {};
  const warnings: string[] = [];

  if (!s.name.trim()) errors.name = 'Informe o nome.';

  for (const k of NUTRIENT_FIELDS) {
    const t = s[k].trim();
    if (!t) continue;
    const v = parseDecimal(t);
    if (v == null) errors[k] = 'Número inválido.';
    else if (v < 0) errors[k] = 'Não pode ser negativo.';
  }

  const nutrients = nutrientsOf(s);
  if (!NUTRIENT_FIELDS.some((k) => errors[k]) && nutrients.kcal == null && nutrients.protein == null && nutrients.carbs == null && nutrients.fat == null) {
    errors.kcal = 'Informe pelo menos a energia ou um macronutriente.';
  }

  const { refAmount, refUnit } = referenceOf(s);
  if (s.basis === 'portion' && refAmount == null) errors.portionAmount = 'Informe o tamanho da porção.';

  let measureLabel: string | null = null;
  let measureAmount: number | null = null;
  if (refUnit !== 'un') {
    const label = s.measureLabel.trim();
    const amountText = s.measureAmount.trim();
    if (label || amountText) {
      const amount = parseDecimal(amountText);
      if (!label) errors.measureLabel = 'Dê um nome à medida.';
      if (amount == null || !(amount > 0)) errors.measureAmount = 'Informe o peso da medida.';
      else if (amount > 5000) errors.measureAmount = 'Peso alto demais para uma medida.';
      if (label && amount != null && amount > 0) {
        measureLabel = label;
        measureAmount = amount;
      }
    }
  }

  const barcode = s.barcode.replace(/\s/g, '');
  if (barcode && !DIGITS.test(barcode)) errors.barcode = 'Use só números (8 a 14 dígitos).';

  // avisos (não impedem salvar): o usuário pode estar copiando um rótulo esquisito
  if (!Object.keys(errors).length && refAmount != null) {
    if (refUnit !== 'un') {
      const p = per100({ ...nutrients, refAmount, refUnit });
      if (p) for (const issue of plausibilityIssues(p)) warnings.push(`Confira: ${issue}.`);
    }
    if (!energyConsistent(nutrients)) {
      const est = atwaterKcal(nutrients);
      warnings.push(`A energia informada (${fmtKcal(nutrients.kcal)} kcal) não bate com os macros (≈ ${fmtKcal(est)} kcal). Confira o rótulo.`);
    }
  }

  if (Object.keys(errors).length || refAmount == null) return { input: null, errors, warnings };

  const source = s.source;
  return {
    input: {
      name: s.name.trim(),
      brand: s.brand.trim() || null,
      category: s.category,
      icon: s.icon,
      basis: s.basis,
      refAmount,
      refUnit,
      measureLabel,
      measureAmount,
      ...nutrients,
      source,
      sourceRef: s.sourceRef.trim() || null,
      isEstimate: s.isEstimate,
      oilOption: s.oilOption,
      barcode: barcode || null,
      imageUrl: s.imageUrl,
      // o vínculo com a TACO só vale enquanto a origem continua sendo a TACO
      tacoId: source === 'taco' ? s.tacoId : null,
    },
    errors,
    warnings,
  };
}

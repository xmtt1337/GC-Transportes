import { fmtNumber, fmtQuantity } from '@/lib/format';
import type { BasisKind, RefUnit, Source } from '@/lib/types';

export function sourceLabel(s: Source): string {
  switch (s) {
    case 'taco':
      return 'TACO';
    case 'tbca':
      return 'TBCA';
    case 'label':
      return 'Rótulo';
    case 'off':
      return 'Open Food Facts';
    default:
      return 'Cadastro manual';
  }
}

/** Rótulo curto para etiquetas de lista. */
export function shortSource(s: Source): string {
  return s === 'off' ? 'OFF' : s === 'manual' ? 'Manual' : sourceLabel(s);
}

/** "por 100 g", "por 45 g", "por unidade" */
export function basisLabel(f: { refAmount: number; refUnit: RefUnit; basis?: BasisKind }): string {
  if (f.refUnit === 'un') return f.refAmount === 1 ? 'por unidade' : `por ${fmtNumber(f.refAmount, 2)} un`;
  return `por ${fmtNumber(f.refAmount, 1)} ${f.refUnit}`;
}

/** Plural simples em português para medidas caseiras. */
export function pluralize(word: string, n: number): string {
  if (Math.abs(n) === 1 || !word) return word;
  // "colher de sopa" → "colheres de sopa": só a primeira palavra vai ao plural
  const sp = word.trim().indexOf(' ');
  if (sp > 0) return pluralize(word.trim().slice(0, sp), n) + word.trim().slice(sp);
  const w = word.trim();
  if (/ão$/.test(w)) return w.replace(/ão$/, 'ões');
  if (/[rz]$/.test(w)) return `${w}es`;
  if (/l$/.test(w)) return w.replace(/l$/, 'is');
  if (/[aeiouáéíóú]$/.test(w)) return `${w}s`;
  return w;
}

/** "350 g", "4 ovos · 200 g", "+ 5 g de óleo" */
export function quantityText(e: { quantity: number; refUnit: RefUnit; measureCount: number | null; measureLabel: string | null; oilG?: number | null }): string {
  const base =
    e.measureCount != null && e.measureLabel
      ? `${fmtNumber(e.measureCount, 2)} ${pluralize(e.measureLabel, e.measureCount)} · ${fmtQuantity(e.quantity, e.refUnit)}`
      : fmtQuantity(e.quantity, e.refUnit);
  return e.oilG ? `${base} + ${fmtNumber(e.oilG, 1)} g de óleo` : base;
}


export { toMeal } from '@/lib/text';

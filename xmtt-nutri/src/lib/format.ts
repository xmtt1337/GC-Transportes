/**
 * Formatação pt-BR feita à mão (ponto de milhar, vírgula decimal) para não depender
 * do suporte a Intl do motor JS e dar o mesmo resultado no app e nos testes.
 */
import type { RefUnit } from './types.ts';

function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Formata um número com até `decimals` casas.
 * @param trim remove zeros finais (8,50 → 8,5; 448,00 → 448)
 */
export function fmtNumber(value: number, decimals = 0, trim = true): string {
  if (!Number.isFinite(value)) return '—';
  const neg = value < 0;
  // Arredondamento "meio para cima" estável: soma epsilon relativo antes do toFixed.
  const abs = Math.abs(value);
  const fixed = (abs + abs * Number.EPSILON * 4).toFixed(decimals);
  let [i, d = ''] = fixed.split('.');
  if (trim) d = d.replace(/0+$/, '');
  const isZero = /^0*$/.test(i) && /^0*$/.test(d);
  const out = groupThousands(i) + (d ? ',' + d : '');
  return neg && !isZero ? '−' + out : out;
}

/** Energia: inteiro com milhar (3.900). */
export function fmtKcal(value: number | null | undefined): string {
  if (value == null) return '—';
  return fmtNumber(value, 0);
}

/** Gramas de macro: 1 casa abaixo de 100 g, inteiro acima. */
export function fmtGrams(value: number | null | undefined): string {
  if (value == null) return '—';
  return Math.abs(value) >= 100 ? fmtNumber(value, 0) : fmtNumber(value, 1);
}

/** Valor detalhado (tela de quantidade): até 2 casas. */
export function fmtPrecise(value: number | null | undefined): string {
  if (value == null) return '—';
  return fmtNumber(value, 2);
}

/** Quantidade com unidade: "350 g", "1,5 un", "300 ml". */
export function fmtQuantity(q: number, unit: RefUnit): string {
  const n = fmtNumber(q, q < 10 && unit !== 'un' ? 1 : unit === 'un' ? 2 : 0);
  return `${n} ${unit}`;
}

/** Converte texto digitado ("1.234,5", "12,5", "12.5") em número; vazio/ inválido → null. */
export function parseDecimal(text: string): number | null {
  const s = text.trim().replace(/\s/g, '');
  if (!s) return null;
  let norm: string;
  if (s.includes(',')) {
    // vírgula decimal: pontos são milhar
    norm = s.replace(/\./g, '').replace(',', '.');
  } else {
    const parts = s.split('.');
    // "1.234" com 3 dígitos após o ponto e mais de um grupo → milhar; senão decimal
    norm = parts.length > 2 ? parts.join('') : s;
  }
  if (!/^-?\d*\.?\d+$|^-?\d+\.?$/.test(norm)) return null;
  const v = Number(norm);
  return Number.isFinite(v) ? v : null;
}

/** Texto de entrada para um número (sem milhar, vírgula decimal). */
export function toInputText(value: number | null | undefined, decimals = 2): string {
  if (value == null || !Number.isFinite(value)) return '';
  return fmtNumber(value, decimals).replace(/\./g, '');
}

/** "1 item", "3 itens" */
export function plural(n: number, singular: string, pluralForm: string): string {
  return `${fmtNumber(n)} ${n === 1 ? singular : pluralForm}`;
}

/** Percentual com 0 casas: 47% */
export function fmtPercent(fraction: number): string {
  return `${fmtNumber(fraction * 100, 0)}%`;
}

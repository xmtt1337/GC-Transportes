/**
 * Open Food Facts — busca de produtos industrializados.
 * Documentação: https://openfoodfacts.github.io/openfoodfacts-server/api/
 *
 * Os dados são colaborativos: cada produto passa por validação antes de aparecer.
 * Campo ausente vira null (desconhecido), nunca zero.
 */
import { energyConsistent, plausibilityIssues } from './nutrition.ts';
import { suggestIcon } from './categories.ts';
import { cleanName } from './text.ts';
import type { FoodInput, Nutrients, RefUnit } from './types.ts';

export const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_pt',
  'generic_name_pt',
  'brands',
  'quantity',
  'serving_size',
  'nutriments',
  'image_front_small_url',
  'image_small_url',
  'countries_tags',
].join(',');

/** User-Agent pedido pelo OFF: nome do app, sem dados pessoais. */
export const OFF_USER_AGENT = 'XMTTNutri/1.0 (Android; diario alimentar)';

export function buildSearchUrl(query: string, opts: { brazil: boolean; pageSize?: number }): string {
  const params = [
    `search_terms=${encodeURIComponent(query.trim())}`,
    'search_simple=1',
    'action=process',
    'json=1',
    `page_size=${opts.pageSize ?? 24}`,
    `fields=${OFF_FIELDS}`,
  ];
  if (opts.brazil) params.push('countries_tags_en=brazil');
  return `https://world.openfoodfacts.org/cgi/search.pl?${params.join('&')}`;
}

export function buildProductUrl(barcode: string): string {
  return `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`;
}

export type OffQuality = 'ok' | 'incompleto' | 'inconsistente';

export interface OffProduct {
  code: string;
  name: string;
  brand: string | null;
  quantityText: string | null;
  servingText: string | null;
  /** Por 100 g ou 100 ml (ver refUnit). */
  per100: Nutrients;
  refUnit: RefUnit;
  imageUrl: string | null;
  isBrazil: boolean;
  quality: OffQuality;
  issues: string[];
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** Produto líquido? (quantidade em ml/l e sem indicação de gramas) */
function looksLiquid(quantity: string | null): boolean {
  if (!quantity) return false;
  const q = quantity.toLowerCase();
  if (/\d\s*(k?g|gr|gramas?)\b/.test(q)) return false;
  return /\d\s*(ml|l|litros?|cl)\b/.test(q);
}

function firstBrand(brands: unknown): string | null {
  if (typeof brands !== 'string' || !brands.trim()) return null;
  return cleanName(brands.split(',')[0]);
}

/**
 * Converte um produto cru da API. Devolve null quando não há nome ou nenhum dado
 * nutricional utilizável, ou quando os valores são impossíveis.
 */
export function parseOffProduct(raw: any): OffProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanName(String(raw.product_name_pt || raw.product_name || raw.generic_name_pt || ''));
  const code = String(raw.code ?? '').trim();
  if (!name || !code) return null;
  const n = raw.nutriments ?? {};

  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null) {
    const kj = num(n['energy-kj_100g']) ?? (n['energy_unit'] === 'kJ' ? num(n['energy_100g']) : null);
    if (kj != null) kcal = kj / 4.184;
  }
  const per100: Nutrients = {
    kcal,
    protein: num(n['proteins_100g']),
    carbs: num(n['carbohydrates_100g']),
    fat: num(n['fat_100g']),
    fiber: num(n['fiber_100g']),
  };

  const known = [per100.kcal, per100.protein, per100.carbs, per100.fat].filter((v) => v != null).length;
  if (known === 0) return null;

  const issues = plausibilityIssues(per100);
  if (issues.length > 0) return null;

  let quality: OffQuality = 'ok';
  const missing = (['kcal', 'protein', 'carbs', 'fat'] as const).filter((k) => per100[k] == null);
  if (missing.length > 0) quality = 'incompleto';
  else if (!energyConsistent(per100)) {
    quality = 'inconsistente';
    issues.push('energia não confere com os macronutrientes');
  }

  const countries: string[] = Array.isArray(raw.countries_tags) ? raw.countries_tags : [];
  const quantityText = typeof raw.quantity === 'string' && raw.quantity.trim() ? raw.quantity.trim() : null;

  return {
    code,
    name,
    brand: firstBrand(raw.brands),
    quantityText,
    servingText: typeof raw.serving_size === 'string' && raw.serving_size.trim() ? raw.serving_size.trim() : null,
    per100,
    refUnit: looksLiquid(quantityText) ? 'ml' : 'g',
    imageUrl: raw.image_front_small_url || raw.image_small_url || null,
    isBrazil: countries.includes('en:brazil'),
    quality,
    issues,
  };
}

/** Lista de produtos de uma resposta do search.pl, sem duplicatas, brasileiros e completos primeiro. */
export function parseSearchResponse(json: any): OffProduct[] {
  const list: any[] = Array.isArray(json?.products) ? json.products : [];
  const seen = new Set<string>();
  const out: OffProduct[] = [];
  for (const raw of list) {
    const p = parseOffProduct(raw);
    if (!p || seen.has(p.code)) continue;
    seen.add(p.code);
    out.push(p);
  }
  const rank = (p: OffProduct) => (p.isBrazil ? 0 : 2) + (p.quality === 'ok' ? 0 : 1);
  return out.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map((x) => x.p);
}

/** Produto de GET /api/v2/product/{code}; null quando não existe ou não tem dados. */
export function parseProductResponse(json: any): OffProduct | null {
  if (!json || json.status !== 1 || !json.product) return null;
  return parseOffProduct({ ...json.product, code: json.product.code || json.code });
}

export function offToFoodInput(p: OffProduct, category = 'industrializados'): FoodInput {
  return {
    name: p.name,
    brand: p.brand,
    category,
    icon: suggestIcon(p.name, category),
    basis: p.refUnit === 'ml' ? '100ml' : '100g',
    refAmount: 100,
    refUnit: p.refUnit,
    measureLabel: null,
    measureAmount: null,
    ...p.per100,
    source: 'off',
    sourceRef: `Open Food Facts · ${p.code}${p.quality !== 'ok' ? ` · ${p.quality}` : ''}`,
    isEstimate: p.quality !== 'ok',
    oilOption: false,
    barcode: p.code,
    imageUrl: p.imageUrl,
    tacoId: null,
  };
}

export class OffError extends Error {
  kind: 'offline' | 'timeout' | 'http' | 'parse';
  status: number | null;
  constructor(kind: 'offline' | 'timeout' | 'http' | 'parse', message: string, status: number | null = null) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

async function getJson(url: string, signal?: AbortSignal, timeoutMs = 9000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    let res: Response;
    try {
      res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json', 'User-Agent': OFF_USER_AGENT } });
    } catch (e: any) {
      if (signal?.aborted) throw e;
      if (ctrl.signal.aborted) throw new OffError('timeout', 'A busca online demorou demais.');
      throw new OffError('offline', 'Sem conexão com a internet.');
    }
    if (!res.ok) throw new OffError('http', `Open Food Facts respondeu ${res.status}.`, res.status);
    try {
      return await res.json();
    } catch {
      throw new OffError('parse', 'Resposta inválida do Open Food Facts.');
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Busca por nome: primeiro produtos vendidos no Brasil; se vier pouco, completa com o mundo. */
export async function searchOff(query: string, signal?: AbortSignal): Promise<OffProduct[]> {
  const br = parseSearchResponse(await getJson(buildSearchUrl(query, { brazil: true }), signal));
  if (br.length >= 6) return br;
  const world = parseSearchResponse(await getJson(buildSearchUrl(query, { brazil: false, pageSize: 16 }), signal));
  const seen = new Set(br.map((p) => p.code));
  return [...br, ...world.filter((p) => !seen.has(p.code))];
}

/** Produto pelo código; null quando o Open Food Facts não conhece o código (404 ou status 0). */
export async function fetchOffProduct(barcode: string, signal?: AbortSignal): Promise<OffProduct | null> {
  try {
    return parseProductResponse(await getJson(buildProductUrl(barcode), signal));
  } catch (e) {
    if (e instanceof OffError && e.status === 404) return null;
    throw e;
  }
}

/** EAN-8/EAN-13/UPC-A com dígito verificador correto. */
export function isValidBarcode(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  digits.reverse().forEach((d, i) => {
    sum += d * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

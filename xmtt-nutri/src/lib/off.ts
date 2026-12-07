/**
 * Open Food Facts — busca de produtos industrializados.
 * Documentação: https://openfoodfacts.github.io/openfoodfacts-server/api/
 *
 * Os dados são colaborativos: cada produto passa por validação antes de aparecer.
 * Campo ausente vira null (desconhecido), nunca zero.
 */
import { energyConsistent, plausibilityIssues } from './nutrition.ts';
import { suggestIcon } from './categories.ts';
import { cleanName, normalize } from './text.ts';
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
  'categories_tags',
  'data_quality_errors_tags',
  'unique_scans_n',
  'states_tags',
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

/**
 * ok: completo e coerente · incompleto: falta energia ou macro · inconsistente: energia não fecha
 * com os macros · duvidoso: valores que quase certamente não são por 100 g (porção digitada como
 * 100 g, muito diferente de produtos parecidos da marca, ou erro apontado pelo próprio OFF).
 */
export type OffQuality = 'ok' | 'incompleto' | 'inconsistente' | 'duvidoso';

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
  /** Produto seco (pó, cereal, preparo instantâneo, biscoito...): não pode ter poucas calorias. */
  dry: boolean;
  /** Categoria mais específica do OFF (en:...), para comparar produtos parecidos. */
  category: string | null;
  /** Leituras do código no OFF: quanto mais, mais gente conferiu. */
  scans: number;
  /** Há foto da tabela nutricional escolhida no OFF. */
  labelPhoto: boolean;
  /** Porção do rótulo na mesma unidade de referência (ex.: 20 g), quando dá para ler. */
  serving: { amount: number; unit: RefUnit } | null;
  /** Outros códigos com exatamente os mesmos valores (outras embalagens), agrupados neste. */
  variants: number;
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

const tagList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : []);

/**
 * Categorias de produtos secos (vendidos prontos para guardar no armário, com pouca água).
 * As categorias passam por tagKey: "pt:Alimento em pó" vira "pt-alimento-em-po".
 */
const DRY_TAG = /(-powders?|instant-beverages|beverage-preparations|breakfast-cereals|cereal-flakes|flours?|biscuits|cookies|crackers|crisps|chips|wafers|granolas?|nuts|dried-[a-z-]+|chocolates|candies|em-po|achocolatados?)$/;
const tagKey = (t: string) => normalize(t).replace(/ /g, '-');
/** Nomes já sem acento (normalize): o \b do JS não reconhece letra acentuada como letra. */
const DRY_NAME = /\b(em po|achocolatado em|farinha|flocos|granola|cereal matinal|biscoito|bolacha|wafer|whey|albumina|chocolate em barra|amendoim torrado)\b/;
/** Secos que podem ter pouca ou nenhuma caloria de verdade. */
const DRY_EXCEPTION = /\b(sal|fermento|bicarbonato|adocante|edulcorante|cha|cafe soluvel|gelatina diet|tempero|caldo)\b/;

function isDryProduct(name: string, tags: string[], refUnit: RefUnit): boolean {
  if (refUnit === 'ml') return false;
  const n = normalize(name);
  if (DRY_EXCEPTION.test(n)) return false;
  return DRY_NAME.test(n) || tags.some((t) => DRY_TAG.test(tagKey(t)));
}

/**
 * Seco com poucas calorias e pouca massa de nutrientes: quase sempre é o valor de uma porção
 * (ou do produto preparado) digitado como se fosse 100 g.
 */
export function dryLooksLikeServing(per100: Nutrients): boolean {
  const mass = (per100.protein ?? 0) + (per100.carbs ?? 0) + (per100.fat ?? 0) + (per100.fiber ?? 0);
  const kcal = per100.kcal ?? 0;
  return kcal < 200 && mass < 55;
}

/** "20 g", "20gm", "30 g (1 xícara)", "1 serving (180 ml)" → quantidade na unidade do produto. */
export function parseServing(text: string | null, refUnit: RefUnit): { amount: number; unit: RefUnit } | null {
  if (!text) return null;
  const m = text.toLowerCase().replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(g|gr|gm|gramas?|ml|l)\b/);
  if (!m) return null;
  let amount = Number(m[1]);
  const unit: RefUnit = m[2] === 'ml' || m[2] === 'l' ? 'ml' : 'g';
  if (m[2] === 'l') amount *= 1000;
  if (unit !== refUnit || !(amount > 0) || amount > 2000) return null;
  return { amount, unit };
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

  const countries = tagList(raw.countries_tags);
  const quantityText = typeof raw.quantity === 'string' && raw.quantity.trim() ? raw.quantity.trim() : null;
  const refUnit: RefUnit = looksLiquid(quantityText) ? 'ml' : 'g';
  const categories = tagList(raw.categories_tags);
  const dry = isDryProduct(name, categories, refUnit);

  if (dry && dryLooksLikeServing(per100)) {
    quality = 'duvidoso';
    issues.push('valores de uma porção ou do preparo, não de 100 g');
  } else if (tagList(raw.data_quality_errors_tags).length > 0) {
    quality = 'duvidoso';
    issues.push('o próprio Open Food Facts aponta erro nos dados');
  }

  const servingText = typeof raw.serving_size === 'string' && raw.serving_size.trim() ? raw.serving_size.trim() : null;
  const enCats = categories.filter((t) => t.startsWith('en:'));

  return {
    code,
    name,
    brand: firstBrand(raw.brands),
    quantityText,
    servingText,
    per100,
    refUnit,
    imageUrl: raw.image_front_small_url || raw.image_small_url || null,
    isBrazil: countries.includes('en:brazil'),
    quality,
    issues,
    dry,
    category: enCats.length ? enCats[enCats.length - 1] : null,
    scans: num(raw.unique_scans_n) ?? 0,
    labelPhoto: tagList(raw.states_tags).includes('en:nutrition-photo-selected'),
    serving: parseServing(servingText, refUnit),
    variants: 0,
  };
}

const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

const brandKey = (b: string | null) => (b ? normalize(b) : '');

/**
 * Compara produtos parecidos da mesma marca (mesma categoria e unidade): energia muito longe da
 * mediana do grupo indica valor digitado errado. Só vale para grupos com 3 ou mais produtos.
 */
export function markOutliers(list: OffProduct[]): void {
  const groups = new Map<string, OffProduct[]>();
  for (const p of list) {
    if (!p.brand || !p.category || p.per100.kcal == null || p.quality === 'duvidoso') continue;
    const k = `${brandKey(p.brand)}|${p.refUnit}|${p.category}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  for (const g of groups.values()) {
    if (g.length < 3) continue;
    const med = median(g.map((p) => p.per100.kcal!));
    if (med <= 0) continue;
    for (const p of g) {
      const r = p.per100.kcal! / med;
      if (r < 0.45 || r > 2.2) {
        p.quality = 'duvidoso';
        p.issues.push('muito diferente de produtos parecidos da mesma marca');
      }
    }
  }
}

/** Ordem de confiança: vendido no Brasil, dados completos, foto da tabela, mais leituras. */
function trust(p: OffProduct): number {
  const q = { ok: 0, inconsistente: 1, incompleto: 2, duvidoso: 4 }[p.quality];
  return (p.isBrazil ? 0 : 10) + q * 2 + (p.labelPhoto ? 0 : 1);
}

const sameValuesKey = (p: OffProduct) =>
  [brandKey(p.brand), p.refUnit, ...(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (p.per100[k] == null ? '-' : Math.round(p.per100[k]! * 10)))].join('|');

/**
 * Lista de produtos de uma resposta do search.pl: sem códigos repetidos, embalagens com os mesmos
 * valores agrupadas numa linha, duvidosos marcados e os mais confiáveis primeiro.
 */
export function parseSearchResponse(json: any): OffProduct[] {
  const list: any[] = Array.isArray(json?.products) ? json.products : [];
  const seen = new Set<string>();
  const parsed: OffProduct[] = [];
  for (const raw of list) {
    const p = parseOffProduct(raw);
    if (!p || seen.has(p.code)) continue;
    seen.add(p.code);
    parsed.push(p);
  }
  markOutliers(parsed);
  // mesma marca com os mesmos valores de um cadastro duvidoso: é o mesmo erro em outra embalagem
  const doubtful = new Set(parsed.filter((p) => p.quality === 'duvidoso' && p.brand).map(sameValuesKey));
  for (const p of parsed) {
    if (p.quality !== 'duvidoso' && p.brand && doubtful.has(sameValuesKey(p))) {
      p.quality = 'duvidoso';
      p.issues.push('mesmos valores de outro cadastro duvidoso da marca');
    }
  }
  const ranked = parsed
    .map((p, i) => ({ p, i }))
    .sort((a, b) => trust(a.p) - trust(b.p) || b.p.scans - a.p.scans || a.i - b.i)
    .map((x) => x.p);
  const byValues = new Map<string, OffProduct>();
  const out: OffProduct[] = [];
  for (const p of ranked) {
    const key = p.brand && p.quality !== 'incompleto' ? sameValuesKey(p) : null;
    const first = key ? byValues.get(key) : undefined;
    if (first) {
      first.variants += 1;
      continue;
    }
    if (key) byValues.set(key, p);
    out.push(p);
  }
  return out;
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
    measureLabel: p.serving ? 'porção do rótulo' : null,
    measureAmount: p.serving?.amount ?? null,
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

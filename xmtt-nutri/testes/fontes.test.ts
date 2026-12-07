/// <reference types="node" />
/**
 * Bases de dados: TACO importada, alimentos iniciais e leitura do Open Food Facts.
 * As respostas do OFF aqui são fixtures sintéticas (marcadas TESTE), não chamadas reais.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TACO_ROWS } from '../src/data/taco.ts';
import { SEED_FOODS } from '../src/data/seed-foods.ts';
import { searchTaco, tacoById, tacoToFoodInput } from '../src/lib/reference.ts';
import { isValidBarcode, offToFoodInput, parseOffProduct, parseProductResponse, parseSearchResponse } from '../src/lib/off.ts';
import { plausibilityIssues } from '../src/lib/nutrition.ts';
import { suggestIcon } from '../src/lib/categories.ts';

describe('TACO 4ª edição', () => {
  it('tem os 597 alimentos, numerados de 1 a 597', () => {
    assert.equal(TACO_ROWS.length, 597);
    assert.deepEqual(TACO_ROWS.map((r) => r[0]), Array.from({ length: 597 }, (_, i) => i + 1));
  });

  it('confere itens de referência com o PDF', () => {
    const arrozCozido = tacoById(3)!;
    assert.equal(arrozCozido.name, 'Arroz, tipo 1, cozido');
    assert.deepEqual([arrozCozido.kcal, arrozCozido.protein, arrozCozido.carbs, arrozCozido.fat, arrozCozido.fiber], [128, 2.5, 28.1, 0.2, 1.6]);
    const arrozCru = tacoById(4)!;
    assert.deepEqual([arrozCru.kcal, arrozCru.protein, arrozCru.carbs, arrozCru.fat], [358, 7.2, 78.8, 0.3]);
    const oleo = tacoById(272)!;
    assert.equal(oleo.fat, 100);
    assert.equal(oleo.kcal, 884);
  });

  it('item em reavaliação na TACO fica desconhecido (leite integral)', () => {
    const leite = tacoById(458)!;
    assert.equal(leite.name, 'Leite, de vaca, integral');
    assert.equal(leite.kcal, null);
  });

  it('nenhum valor impossível', () => {
    for (const r of TACO_ROWS) {
      const [, name, , kcal, protein, carbs, fat, fiber] = r;
      assert.deepEqual(plausibilityIssues({ kcal, protein, carbs, fat, fiber }), [], name);
    }
  });

  it('busca sem acento e com relevância', () => {
    const r = searchTaco('feijao carioca cozido');
    assert.ok(r.length > 0);
    assert.match(r[0].name, /Feijão, carioca, cozido/);
    assert.equal(searchTaco('arroz')[0].name.startsWith('Arroz'), true);
    assert.deepEqual(searchTaco(''), []);
  });

  it('busca ignora os já importados', () => {
    const r = searchTaco('arroz tipo 1 cozido', 5, new Set([3]));
    assert.ok(!r.some((x) => x.tacoId === 3));
  });

  it('converte em cadastro por 100 g com fonte', () => {
    const f = tacoToFoodInput(tacoById(88)!);
    assert.equal(f.refAmount, 100);
    assert.equal(f.refUnit, 'g');
    assert.equal(f.source, 'taco');
    assert.equal(f.tacoId, 88);
    assert.match(f.sourceRef!, /nº 88/);
  });
});

describe('alimentos iniciais', () => {
  const byName = (n: string) => SEED_FOODS.find((f) => f.name === n)!;

  it('arroz cru e cozido são cadastros diferentes com valores diferentes', () => {
    const cozido = byName('Arroz Chinês cozido');
    const cru = byName('Arroz Chinês cru');
    assert.notEqual(cozido.kcal, cru.kcal);
    assert.equal(cozido.isEstimate, true);
  });

  it('sassami cru e grelhado separados', () => {
    assert.notEqual(byName('Frango sassami cru').protein, byName('Frango sassami grelhado').protein);
  });

  it('ovo frito não embute óleo: permite informar à parte', () => {
    const frito = byName('Ovo frito');
    assert.equal(frito.oilOption, true);
    assert.equal(frito.fat, 8.9); // valor do ovo, sem o óleo do preparo da TACO (18,6)
  });

  it('Dark Mass com valores do rótulo (porção de 150 g)', () => {
    const d = byName('Dark Mass');
    assert.equal(d.refAmount, 150);
    assert.equal(d.kcal, 588);
    assert.equal(d.source, 'label');
  });

  it('todos têm fonte e nenhum valor impossível', () => {
    for (const f of SEED_FOODS) {
      assert.ok(f.sourceRef, f.name);
      const k = 100 / f.refAmount;
      const per100 = { kcal: f.kcal! * k, protein: f.protein! * k, carbs: f.carbs! * k, fat: f.fat! * k, fiber: f.fiber == null ? null : f.fiber * k };
      assert.deepEqual(plausibilityIssues(per100), [], f.name);
    }
  });
});

describe('Open Food Facts', () => {
  // TESTE: produto sintético completo, vendido no Brasil
  const completo = {
    code: '7890000000001',
    product_name: 'Barra TESTE',
    brands: 'Marca TESTE, Outra',
    quantity: '45 g',
    countries_tags: ['en:brazil'],
    nutriments: { 'energy-kcal_100g': 482, proteins_100g: 8.9, carbohydrates_100g: 60, fat_100g: 22.2, fiber_100g: 2.7 },
    image_front_small_url: 'https://exemplo.invalid/img.jpg',
  };

  it('lê um produto completo', () => {
    const p = parseOffProduct(completo)!;
    assert.equal(p.name, 'Barra TESTE');
    assert.equal(p.brand, 'Marca TESTE');
    assert.equal(p.quality, 'ok');
    assert.equal(p.refUnit, 'g');
    assert.equal(p.per100.kcal, 482);
  });

  it('campo ausente fica desconhecido, não zero', () => {
    const p = parseOffProduct({ ...completo, nutriments: { 'energy-kcal_100g': 300, proteins_100g: 10 } })!;
    assert.equal(p.per100.carbs, null);
    assert.equal(p.per100.fat, null);
    assert.equal(p.quality, 'incompleto');
    assert.equal(offToFoodInput(p).isEstimate, true);
  });

  it('descarta valores impossíveis (porção cadastrada como 100 g)', () => {
    const p = parseOffProduct({ ...completo, nutriments: { 'energy-kcal_100g': 588, proteins_100g: 20, carbohydrates_100g: 125, fat_100g: 0.9 } });
    assert.equal(p, null);
  });

  it('descarta produto sem nome ou sem nenhum dado nutricional', () => {
    assert.equal(parseOffProduct({ ...completo, product_name: '' }), null);
    assert.equal(parseOffProduct({ ...completo, nutriments: {} }), null);
  });

  it('converte kJ quando não há kcal', () => {
    const p = parseOffProduct({ ...completo, nutriments: { 'energy-kj_100g': 418.4, proteins_100g: 1, carbohydrates_100g: 22, fat_100g: 0.5 } })!;
    assert.ok(Math.abs(p.per100.kcal! - 100) < 1e-9);
  });

  it('marca energia incoerente', () => {
    const p = parseOffProduct({ ...completo, nutriments: { 'energy-kcal_100g': 50, proteins_100g: 20, carbohydrates_100g: 60, fat_100g: 10 } })!;
    assert.equal(p.quality, 'inconsistente');
  });

  it('bebida em ml', () => {
    const p = parseOffProduct({ ...completo, quantity: '1 L', nutriments: { 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 } })!;
    assert.equal(p.refUnit, 'ml');
    assert.equal(offToFoodInput(p).basis, '100ml');
  });

  it('busca: brasileiros e completos primeiro, sem duplicatas', () => {
    const lista = parseSearchResponse({
      products: [
        { ...completo, code: '1', countries_tags: ['en:france'] },
        { ...completo, code: '2', nutriments: { 'energy-kcal_100g': 300, proteins_100g: 10 } },
        { ...completo, code: '3' },
        { ...completo, code: '3' },
      ],
    });
    assert.deepEqual(lista.map((p) => p.code), ['3', '2', '1']);
  });

  it('produto por código de barras', () => {
    assert.equal(parseProductResponse({ status: 0 }), null);
    const p = parseProductResponse({ status: 1, code: '7890000000001', product: { ...completo, code: undefined } })!;
    assert.equal(p.code, '7890000000001');
  });

  it('valida dígito verificador do EAN', () => {
    assert.equal(isValidBarcode('7896423420180'), true);
    assert.equal(isValidBarcode('7896423420181'), false);
    assert.equal(isValidBarcode('123'), false);
  });

  it('ícone sugerido pelo nome', () => {
    assert.equal(suggestIcon('Ovo, de galinha, inteiro, frito', 'ovos'), 'egg-fried');
    assert.equal(suggestIcon('Banana, prata, crua', 'frutas'), 'banana');
    assert.equal(suggestIcon('Pastel, de carne, frito', 'preparados'), 'beef');
    assert.equal(suggestIcon('Algo TESTE', 'suplementos'), 'dumbbell');
  });
});

describe('Open Food Facts por código (rede simulada)', () => {
  it('404 vira "não encontrado" (null), não erro', async () => {
    const { fetchOffProduct } = await import('../src/lib/off.ts');
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response('{}', { status: 404 })) as typeof fetch;
    try {
      assert.equal(await fetchOffProduct('7890000000017'), null);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('sem rede vira erro do tipo offline', async () => {
    const { fetchOffProduct, OffError } = await import('../src/lib/off.ts');
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    try {
      await assert.rejects(fetchOffProduct('7890000000017'), (e: unknown) => e instanceof OffError && e.kind === 'offline');
    } finally {
      globalThis.fetch = original;
    }
  });
});

/// <reference types="node" />
/**
 * Formulário de alimento, contas dos gráficos e textos da interface.
 * Alimentos e números aqui são fictícios (TESTE).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildFood, emptyForm, formFromFood, kcalSuggestion, per100Preview, referenceOf } from '../src/features/food/formModel.ts';
import { barWidth, columnPath, lineDomain, mean, niceTicks } from '../src/features/history/chartMath.ts';
import { toMeal } from '../src/lib/text.ts';

function form(over: Partial<ReturnType<typeof emptyForm>> = {}) {
  return { ...emptyForm('TESTE Granola'), ...over };
}

describe('formulário de alimento', () => {
  it('campo em branco fica desconhecido (null), nunca zero', () => {
    const r = buildFood(form({ kcal: '400', protein: '10', carbs: '', fat: '12' }));
    assert.ok(r.input);
    assert.equal(r.input.kcal, 400);
    assert.equal(r.input.carbs, null);
    assert.equal(r.input.fiber, null);
  });

  it('aceita vírgula decimal', () => {
    const r = buildFood(form({ kcal: '128', protein: '2,5', carbs: '28,1', fat: '0,2' }));
    assert.equal(r.input?.protein, 2.5);
    assert.equal(r.input?.carbs, 28.1);
  });

  it('exige nome e pelo menos energia ou um macro', () => {
    const r = buildFood(form({ name: '  ' }));
    assert.equal(r.input, null);
    assert.ok(r.errors.name);
    assert.ok(r.errors.kcal);
  });

  it('recusa número inválido e negativo', () => {
    const r = buildFood(form({ kcal: 'abc', protein: '-3' }));
    assert.equal(r.input, null);
    assert.ok(r.errors.kcal);
    assert.ok(r.errors.protein);
  });

  it('porção da embalagem: guarda os valores da porção com o tamanho dela', () => {
    // TESTE: porção de 30 g com 120 kcal → 400 kcal em 100 g
    const s = form({ basis: 'portion', portionAmount: '30', kcal: '120', protein: '3', carbs: '20', fat: '3' });
    const r = buildFood(s);
    assert.ok(r.input);
    assert.equal(r.input.refAmount, 30);
    assert.equal(r.input.refUnit, 'g');
    assert.equal(r.input.kcal, 120);
    assert.equal(per100Preview(s)?.kcal, 400);
  });

  it('porção sem tamanho é erro', () => {
    const r = buildFood(form({ basis: 'portion', kcal: '120' }));
    assert.ok(r.errors.portionAmount);
  });

  it('unidade: valores de 1 unidade, sem medida caseira', () => {
    const r = buildFood(form({ basis: 'unit', kcal: '217', measureLabel: 'barra', measureAmount: '45' }));
    assert.ok(r.input);
    assert.equal(r.input.refUnit, 'un');
    assert.equal(r.input.refAmount, 1);
    assert.equal(r.input.measureLabel, null);
  });

  it('medida caseira precisa de nome e peso', () => {
    assert.ok(buildFood(form({ kcal: '100', measureLabel: 'fatia' })).errors.measureAmount);
    assert.ok(buildFood(form({ kcal: '100', measureAmount: '25' })).errors.measureLabel);
    const ok = buildFood(form({ kcal: '100', measureLabel: 'fatia', measureAmount: '25' }));
    assert.equal(ok.input?.measureAmount, 25);
  });

  it('avisa (sem bloquear) quando a energia não bate com os macros', () => {
    const r = buildFood(form({ kcal: '900', protein: '10', carbs: '10', fat: '1' }));
    assert.ok(r.input);
    assert.ok(r.warnings.some((w) => w.includes('não bate')));
  });

  it('avisa valor impossível em 100 g', () => {
    const r = buildFood(form({ kcal: '300', protein: '60', carbs: '60', fat: '5' }));
    assert.ok(r.warnings.some((w) => w.includes('somam mais de 100 g')));
  });

  it('sugere energia pelos macros só com os três informados e energia em branco', () => {
    assert.equal(kcalSuggestion(form({ protein: '10', carbs: '20', fat: '5' })), 10 * 4 + 20 * 4 + 5 * 9);
    assert.equal(kcalSuggestion(form({ protein: '10', carbs: '20' })), null);
    assert.equal(kcalSuggestion(form({ kcal: '100', protein: '10', carbs: '20', fat: '5' })), null);
  });

  it('código de barras só com dígitos', () => {
    assert.ok(buildFood(form({ kcal: '100', barcode: '12ab' })).errors.barcode);
    assert.equal(buildFood(form({ kcal: '100', barcode: '7890000000017' })).input?.barcode, '7890000000017');
  });

  it('trocar a origem de TACO desfaz o vínculo com a tabela', () => {
    const s = form({ kcal: '128', source: 'taco', tacoId: 3 });
    assert.equal(buildFood(s).input?.tacoId, 3);
    assert.equal(buildFood({ ...s, source: 'label' }).input?.tacoId, null);
  });

  it('ida e volta: cadastro → formulário → cadastro', () => {
    const r = buildFood(form({ brand: 'TESTE', basis: '100ml', kcal: '61', protein: '3,2', carbs: '4,7', fat: '3,3', oilOption: false }));
    assert.ok(r.input);
    const again = buildFood(formFromFood(r.input));
    assert.deepEqual(again.input, r.input);
  });

  it('referência de cada base', () => {
    assert.deepEqual(referenceOf({ basis: '100g', portionAmount: '', portionUnit: 'g' }), { refAmount: 100, refUnit: 'g' });
    assert.deepEqual(referenceOf({ basis: '100ml', portionAmount: '', portionUnit: 'g' }), { refAmount: 100, refUnit: 'ml' });
    assert.deepEqual(referenceOf({ basis: 'portion', portionAmount: '200', portionUnit: 'ml' }), { refAmount: 200, refUnit: 'ml' });
  });
});

describe('contas dos gráficos', () => {
  it('marcas redondas cobrindo o máximo', () => {
    assert.deepEqual(niceTicks(4212, 3), [0, 2000, 4000, 6000]);
    assert.deepEqual(niceTicks(190, 3), [0, 100, 200]);
    assert.deepEqual(niceTicks(0), [0]);
  });

  it('faixa do peso não começa no zero e tem folga mínima', () => {
    const d = lineDomain([80.2, 80.4]);
    assert.ok(d.min <= 79.3 && d.min > 70);
    assert.ok(d.max >= 81.3);
  });

  it('coluna: no máximo 24 px e com folga entre vizinhas', () => {
    assert.equal(barWidth(100), 24);
    assert.ok(barWidth(5) <= 3);
  });

  it('caminho da coluna: base reta, topo arredondado; altura zero não desenha', () => {
    const p = columnPath(10, 20, 50, 150);
    assert.ok(p.startsWith('M10,150'));
    assert.ok(p.includes('Q'));
    assert.equal(columnPath(10, 20, 150, 150), '');
  });

  it('média ignora dias sem dado', () => {
    assert.equal(mean([3000, null, 4000]), 3500);
    assert.equal(mean([null]), null);
  });
});

describe('textos', () => {
  it('artigo da refeição', () => {
    assert.equal(toMeal('Almoço'), 'ao Almoço');
    assert.equal(toMeal('Janta'), 'à Janta');
    assert.equal(toMeal('Café da tarde'), 'ao Café da tarde');
    assert.equal(toMeal('Ceia'), 'à Ceia');
  });
});

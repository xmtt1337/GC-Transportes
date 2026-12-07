/// <reference types="node" />
/**
 * Cálculos nutricionais: porção, óleo de preparo, somas com valores desconhecidos,
 * distribuição de macros e validação de plausibilidade.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  energyConsistent,
  goalGap,
  macroSplit,
  plausibilityIssues,
  portionNutrients,
  progress,
  sumNutrients,
} from '../src/lib/nutrition.ts';

const near = (a: number | null, b: number, eps = 1e-9) => {
  assert.ok(a != null, 'valor não deveria ser desconhecido');
  assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
};

// TESTE: valores por 100 g do exemplo do arroz cozido (TACO nº 3)
const arroz = { kcal: 128, protein: 2.5, carbs: 28.1, fat: 0.2, fiber: 1.6 };

describe('portionNutrients', () => {
  it('350 g de arroz cozido = 448 kcal, 8,75 g P, 98,35 g C, 0,7 g G', () => {
    const p = portionNutrients(arroz, 100, 350);
    near(p.kcal, 448);
    near(p.protein, 8.75);
    near(p.carbs, 98.35);
    near(p.fat, 0.7);
    near(p.fiber, 5.6);
  });

  it('porção de referência diferente de 100 (produto TESTE: 150 g = 588 kcal)', () => {
    const dark = { kcal: 588, protein: 20, carbs: 125, fat: 0.9, fiber: 0 };
    const p = portionNutrients(dark, 150, 75);
    near(p.kcal, 294);
    near(p.protein, 10);
    near(p.carbs, 62.5);
    near(p.fat, 0.45);
  });

  it('valor desconhecido continua desconhecido (não vira zero)', () => {
    const p = portionNutrients({ kcal: 100, protein: null, carbs: 10, fat: 1, fiber: null }, 100, 200);
    assert.equal(p.protein, null);
    assert.equal(p.fiber, null);
    near(p.kcal, 200);
  });

  it('óleo só entra quando informado: 5 g = 44,2 kcal e 5 g de gordura', () => {
    const ovo = { kcal: 143, protein: 13, carbs: 1.6, fat: 8.9, fiber: 0 };
    const sem = portionNutrients(ovo, 100, 100);
    const semNull = portionNutrients(ovo, 100, 100, null);
    const com = portionNutrients(ovo, 100, 100, 5);
    near(sem.kcal, 143);
    near(semNull.fat, 8.9);
    near(com.kcal, 143 + 44.2);
    near(com.fat, 8.9 + 5);
    near(com.protein, 13);
  });

  it('quantidade zero ou referência inválida não quebra', () => {
    near(portionNutrients(arroz, 100, 0).kcal, 0);
    near(portionNutrients(arroz, 0, 100).kcal, 0);
  });
});

describe('sumNutrients', () => {
  it('soma os conhecidos e conta os desconhecidos por nutriente', () => {
    const t = sumNutrients([
      { kcal: 448, protein: 8.75, carbs: 98.35, fat: 0.7, fiber: 5.6 },
      { kcal: null, protein: 10, carbs: null, fat: 1, fiber: null },
    ]);
    near(t.kcal, 448);
    near(t.protein, 18.75);
    assert.equal(t.unknown.kcal, 1);
    assert.equal(t.unknown.carbs, 1);
    assert.equal(t.unknown.protein, 0);
    assert.equal(t.count, 2);
  });

  it('lista vazia = zero, sem desconhecidos', () => {
    const t = sumNutrients([]);
    assert.equal(t.kcal, 0);
    assert.equal(t.unknown.kcal, 0);
  });
});

describe('metas e distribuição', () => {
  it('quanto falta para a meta (negativo = passou)', () => {
    const g = goalGap({ kcal: 3900, protein: 190, carbs: 520, fat: 110 }, { kcal: 4000, protein: 100, carbs: 520, fat: 50 });
    assert.equal(g.kcal, -100);
    assert.equal(g.protein, 90);
    assert.equal(g.carbs, 0);
  });

  it('progresso limitado entre 0 e 1', () => {
    assert.equal(progress(1950, 3900), 0.5);
    assert.equal(progress(5000, 3900), 1);
    assert.equal(progress(10, 0), 0);
  });

  it('distribuição por energia 4/4/9 soma 1', () => {
    const s = macroSplit({ protein: 100, carbs: 400, fat: 100 })!;
    near(s.protein + s.carbs + s.fat, 1);
    near(s.fat, 900 / 2900);
    assert.equal(macroSplit({ protein: 0, carbs: 0, fat: 0 }), null);
  });
});

describe('validação de dados externos', () => {
  it('rejeita mais de 100 g de carboidrato em 100 g (rótulo por porção digitado como 100 g)', () => {
    const issues = plausibilityIssues({ kcal: 588, protein: 20, carbs: 125, fat: 0.9, fiber: null });
    assert.ok(issues.length > 0);
  });

  it('aceita valores normais', () => {
    assert.deepEqual(plausibilityIssues(arroz), []);
  });

  it('detecta energia incoerente com os macros', () => {
    assert.equal(energyConsistent({ kcal: 900, protein: 5, carbs: 10, fat: 1, fiber: null }), false);
    assert.equal(energyConsistent(arroz), true);
  });
});

/// <reference types="node" />
/**
 * Metas a partir do cadastro: Mifflin-St Jeor, atividade, objetivo e divisão dos macros.
 * Pessoas fictícias; os valores esperados foram calculados à mão (conta no comentário).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, calculatePlan, profileErrors, restingKcal, type BodyProfile } from '../src/lib/plan.ts';

const base: BodyProfile = { sex: 'm', age: 25, heightCm: 180, weightKg: 75, activity: 'moderado', objective: 'ganhar', pace: 'moderado' };

describe('cálculo das metas', () => {
  it('gasto em repouso (Mifflin-St Jeor)', () => {
    assert.equal(restingKcal(base), 1755); // 750 + 1125 − 125 + 5
    assert.equal(restingKcal({ sex: 'f', age: 30, heightCm: 165, weightKg: 70 }), 1420.25); // 700 + 1031,25 − 150 − 161
  });

  it('ganhar massa, ritmo moderado', () => {
    const r = calculatePlan(base);
    assert.ok(Math.abs(r.tdee - 2720.25) < 1e-9); // 1755 × 1,55
    assert.equal(r.kcal, 3150); // 2720,25 × 1,15 = 3128 → múltiplo de 50
    assert.equal(r.protein, 150); // 2,0 × 75
    assert.equal(r.fat, 90); // 25 % de 3150 / 9 = 87,5 → múltiplo de 5
    assert.equal(r.carbs, 435); // (3150 − 600 − 810) / 4
    assert.ok(Math.abs(r.weeklyKg - 0.3907) < 0.001); // (3150 − 2720,25) × 7 / 7700
    assert.deepEqual(r.notes, []);
  });

  it('perder gordura, ritmo moderado', () => {
    const r = calculatePlan({ sex: 'f', age: 30, heightCm: 165, weightKg: 70, activity: 'leve', objective: 'perder', pace: 'moderado' });
    assert.equal(r.kcal, 1550); // 1420,25 × 1,375 × 0,8 = 1562
    assert.equal(r.protein, 155); // 2,2 × 70 = 154
    assert.equal(r.fat, 45); // 1550 × 0,25 / 9 = 43,1
    assert.equal(r.carbs, 130); // (1550 − 620 − 405) / 4 = 131
    assert.ok(r.weeklyKg < 0);
  });

  it('nunca abaixo do mínimo seguro', () => {
    const r = calculatePlan({ sex: 'f', age: 60, heightCm: 150, weightKg: 50, activity: 'sedentario', objective: 'perder', pace: 'rapido' });
    assert.equal(r.kcal, 1200); // a conta daria 879
    assert.equal(r.notes.length, 1);
    assert.ok(r.carbs >= 50);
  });

  it('acima de IMC 30, proteína pelo peso equivalente a IMC 30', () => {
    const r = calculatePlan({ ...base, age: 40, heightCm: 175, weightKg: 130, objective: 'perder' });
    assert.equal(r.refWeightKg, 91.875); // 30 × 1,75²
    assert.equal(r.protein, 200); // 2,2 × 91,9 = 202
    assert.match(r.notes.join(' '), /IMC 30/);
  });

  it('manter ignora o ritmo', () => {
    const a = calculatePlan({ ...base, objective: 'manter', pace: 'devagar' });
    const b = calculatePlan({ ...base, objective: 'manter', pace: 'rapido' });
    assert.equal(a.kcal, b.kcal);
    assert.equal(a.adjust, 0);
  });

  it('as calorias dos macros fecham com a meta', () => {
    for (const objective of ['ganhar', 'manter', 'perder'] as const) {
      for (const weightKg of [55, 75, 95]) {
        const r = calculatePlan({ ...base, weightKg, objective });
        const fromMacros = r.protein * 4 + r.carbs * 4 + r.fat * 9;
        assert.ok(Math.abs(fromMacros - r.kcal) <= 40, `${objective} ${weightKg} kg: ${fromMacros} × ${r.kcal}`);
      }
    }
  });
});

describe('cadastro', () => {
  it('aponta o que falta ou está fora da faixa', () => {
    assert.deepEqual(profileErrors(base), {});
    const e = profileErrors({ sex: 'm', age: 12, heightCm: 80, weightKg: 75, activity: 'moderado', objective: 'ganhar' });
    assert.deepEqual(Object.keys(e).sort(), ['age', 'heightCm', 'pace']);
    assert.equal(profileErrors({ ...base, objective: 'manter', pace: undefined }).pace, undefined);
  });

  it('idade avança no aniversário do cadastro', () => {
    assert.equal(ageOn(25, '2026-12-07', '2027-12-06'), 25);
    assert.equal(ageOn(25, '2026-12-07', '2027-12-07'), 26);
    assert.equal(ageOn(25, '2026-12-07', '2026-12-01'), 25);
  });
});

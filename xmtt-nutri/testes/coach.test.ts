/// <reference types="node" />
/**
 * Recomendações para fechar o dia. Dias e alimentos fictícios (TESTE); as contas esperadas
 * estão nos comentários.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { amountFor, coach, describeAmount, mealKind, roles, type CoachFood, type CoachMeal, type Macros } from '../src/lib/coach.ts';
import { coachFoods, personalFoods, stapleFoods, STAPLES } from '../src/lib/coach-foods.ts';
import type { Food, Meal } from '../src/lib/types.ts';

const m = (kcal: number, protein: number, carbs: number, fat: number): Macros => ({ kcal, protein, carbs, fat });
const meal = (id: number, name: string, time: string, consumed = m(0, 0, 0, 0), typical: Macros | null = null): CoachMeal => ({ id, name, time, consumed, typical });
const staples = stapleFoods();
const ganho = { kcal: 3000, protein: 150, carbs: 400, fat: 85 };

describe('recomendações: falta', () => {
  // pesos: café 2, almoço 3, lanche 1,5, janta 3 (soma 9,5)
  const tarde = () => [
    meal(1, 'Café da manhã', '07:00', m(500, 10, 90, 10)),
    meal(2, 'Almoço', '12:00', m(800, 25, 130, 20)),
    meal(3, 'Lanche da tarde', '16:00'),
    meal(4, 'Janta', '20:00'),
  ];

  it('às 15h com pouca proteína sugere proteína na janta, em porção realista', () => {
    // resto esperado = 47,4 % da meta → proteína projetada 106 → faltam 44 g
    const a = coach({ goals: ganho, objective: 'ganhar', meals: tarde(), entries: [], nowMinutes: 15 * 60, foods: staples })!;
    assert.equal(a.tone, 'short');
    assert.match(a.title, /44 g de proteína/);
    assert.equal(a.forNextDays, false);
    const s = a.suggestions[0];
    assert.equal(s.kind, 'add');
    if (s.kind !== 'add') return;
    assert.equal(s.mealName, 'Janta');
    assert.equal(s.food.name, 'frango grelhado (peito)');
    assert.equal(s.amount, 125); // 44 / 0,32 = 137 g → passo de 25
    assert.equal(s.text, '125 g de frango grelhado (peito)');
  });

  it('prefere o alimento que a pessoa já come naquela refeição', () => {
    const meu: CoachFood = {
      ref: { foodId: 99 },
      name: 'frango TESTE',
      per100: m(160, 30, 0, 4),
      unit: 'g',
      step: 25,
      min: 100,
      max: 250,
      kinds: ['principal'],
      usedIn: [4],
      uses: 10,
    };
    const a = coach({ goals: ganho, objective: 'ganhar', meals: tarde(), entries: [], nowMinutes: 15 * 60, foods: [meu, ...staples] })!;
    const s = a.suggestions[0];
    assert.equal(s.kind === 'add' && s.food.name, 'frango TESTE');
  });

  it('dia que já passou: aponta a refeição que mais ficou abaixo e sugere para os próximos dias', () => {
    const dia = [
      meal(1, 'Café da manhã', '07:00', m(700, 5, 140, 10)),
      meal(2, 'Almoço', '12:00', m(950, 45, 130, 25)),
      meal(3, 'Lanche da tarde', '16:00', m(450, 5, 70, 15)),
      meal(4, 'Janta', '20:00', m(900, 40, 120, 30)),
    ];
    const a = coach({ goals: ganho, objective: 'ganhar', meals: dia, entries: [], nowMinutes: null, foods: staples })!;
    assert.equal(a.forNextDays, true);
    assert.match(a.title, /Neste dia faltaram 55 g de proteína/);
    const s = a.suggestions[0];
    assert.equal(s.kind === 'add' && s.mealName, 'Café da manhã'); // fatia 31,6 g, comeu 5
    assert.equal(s.kind === 'add' && s.text, '3 ovos cozidos (150 g)'); // teto de 3 ovos
  });

  it('dentro da meta não diz nada', () => {
    const dia = [
      meal(1, 'Café da manhã', '07:00', m(650, 30, 90, 18)),
      meal(2, 'Almoço', '12:00', m(950, 50, 125, 27)),
      meal(3, 'Lanche da tarde', '16:00', m(450, 20, 65, 12)),
      meal(4, 'Janta', '20:00', m(950, 50, 120, 28)),
    ];
    assert.equal(coach({ goals: ganho, objective: 'ganhar', meals: dia, entries: [], nowMinutes: 22 * 60, foods: staples }), null);
  });

  it('nunca passa do máximo de porção de um alimento', () => {
    const arroz = staples.find((f) => f.name === 'arroz branco cozido')!;
    assert.equal(amountFor(arroz, 'carbs', 1000), 150);
    assert.equal(amountFor(arroz, 'carbs', 1), 50);
    for (const f of staples) assert.ok(amountFor(f, 'kcal', 99999) <= f.max, f.name);
  });

  it('o que a pessoa costuma comer entra na conta', () => {
    // janta costuma ter 60 g de proteína: projeta 25 + 10 + 60 + lanche (fatia 23,7) = 118,7 → ainda faltam 31
    const ms = tarde();
    ms[3].typical = m(1000, 60, 120, 30);
    const a = coach({ goals: ganho, objective: 'ganhar', meals: ms, entries: [], nowMinutes: 15 * 60, foods: staples })!;
    assert.match(a.detail, /costuma comer/);
    assert.match(a.title, /31 g de proteína/);
  });
});

describe('recomendações: passou da meta', () => {
  const corte = { kcal: 2000, protein: 150, carbs: 200, fat: 60 };

  it('dia encerrado: porção menor do item que mais pesou (sem cortar a proteína)', () => {
    const dia = [meal(1, 'Almoço', '12:00', m(1200, 40, 150, 40)), meal(2, 'Janta', '20:00', m(1000, 70, 90, 30))];
    const entries = [
      { mealId: 1, name: 'Arroz TESTE', quantity: 300, unit: 'g' as const, kcal: 384, protein: 7.5 },
      { mealId: 2, name: 'Frango TESTE', quantity: 200, unit: 'g' as const, kcal: 318, protein: 64 },
    ];
    const a = coach({ goals: corte, objective: 'perder', meals: dia, entries, nowMinutes: null, foods: staples })!;
    assert.equal(a.tone, 'over');
    assert.equal(a.title, 'Passou 200 kcal da meta');
    const s = a.suggestions[0];
    assert.equal(s.kind, 'reduce');
    assert.equal(s.text, 'Arroz TESTE: 150 g em vez de 300 g (−192 kcal)'); // 50 % é o máximo de corte
  });

  it('com refeições pela frente: limite de calorias para cada uma', () => {
    const dia = [
      meal(1, 'Café da manhã', '07:00', m(600, 30, 60, 20)),
      meal(2, 'Almoço', '12:00', m(1100, 50, 120, 35)),
      meal(3, 'Lanche da tarde', '16:00'),
      meal(4, 'Janta', '20:00'),
    ];
    const a = coach({ goals: corte, objective: 'perder', meals: dia, entries: [], nowMinutes: 13 * 60, foods: staples })!;
    assert.equal(a.tone, 'over');
    const limits = a.suggestions.filter((s) => s.kind === 'limit');
    assert.equal(limits.length, 2);
    const total = limits.reduce((acc, s) => acc + (s.kind === 'limit' ? s.maxKcal : 0), 0);
    assert.ok(total <= 300 + 10, `sobram 300 kcal; sugerido ${total}`);
  });

  it('ganhando massa, comer além do previsto nas próximas refeições não gera alerta', () => {
    const dia = [meal(1, 'Café da manhã', '07:00', m(1800, 60, 250, 60)), meal(2, 'Almoço', '12:00', m(1500, 50, 200, 40)), meal(3, 'Janta', '20:00')];
    assert.equal(coach({ goals: ganho, objective: 'ganhar', meals: dia, entries: [], nowMinutes: 13 * 60 + 30, foods: staples }), null);
  });

  it('perdendo gordura, a proteína sugerida não estoura as calorias', () => {
    const dia = [
      meal(1, 'Café da manhã', '07:00', m(500, 10, 70, 15)),
      meal(2, 'Almoço', '12:00', m(700, 30, 80, 25)),
      meal(3, 'Janta', '20:00'),
    ];
    const a = coach({ goals: corte, objective: 'perder', meals: dia, entries: [], nowMinutes: 15 * 60, foods: staples });
    for (const s of a?.suggestions ?? []) {
      if (s.kind === 'add') assert.ok(s.adds.kcal <= 2000 * 0.03 + Math.max(0, 2000 - 1200 - 2000 * (3 / 8)) + 1, `${s.text}: ${s.adds.kcal}`);
    }
  });
});

describe('recomendações: alimentos', () => {
  it('tipo de refeição pelo nome', () => {
    assert.equal(mealKind('Café da manhã'), 'cafe');
    assert.equal(mealKind('Almoço'), 'principal');
    assert.equal(mealKind('Jantar'), 'principal');
    assert.equal(mealKind('Café da tarde'), 'lanche');
    assert.equal(mealKind('Ceia'), 'lanche');
  });

  it('papel pela origem das calorias', () => {
    assert.deepEqual(roles(m(159, 32, 0, 2.5)), ['protein']);
    assert.deepEqual(roles(m(128, 2.5, 28.1, 0.2)), ['carbs']);
    assert.deepEqual(roles(m(884, 0, 0, 100)), ['fat']);
    assert.deepEqual(roles(m(500, 6, 60, 26)), []); // doce: não é sugerido
  });

  it('todos os básicos existem na TACO e têm dados completos', () => {
    assert.equal(staples.length, STAPLES.length);
    for (const f of staples) assert.ok(roles(f.per100).length > 0, `${f.name} sem papel definido`);
  });

  it('unidade no texto', () => {
    const ovo = staples.find((f) => f.piece?.singular === 'ovo cozido')!;
    assert.equal(describeAmount(ovo, 50), '1 ovo cozido (50 g)');
    assert.equal(describeAmount(ovo, 100), '2 ovos cozidos (100 g)');
  });

  it('alimentos da pessoa: porção em torno do que ela costuma registrar', () => {
    const base: Food = {
      id: 7, name: 'Frango TESTE', brand: null, category: 'carnes', icon: 'drumstick', basis: '100g', refAmount: 100, refUnit: 'g',
      measureLabel: null, measureAmount: null, kcal: 160, protein: 30, carbs: 0, fat: 4, fiber: 0, source: 'manual', sourceRef: null,
      isEstimate: false, oilOption: false, barcode: null, imageUrl: null, tacoId: 410, isFavorite: false, archived: false, createdAt: '', updatedAt: '',
    };
    const meals: Meal[] = [
      { id: 2, name: 'Almoço', time: '12:00', position: 0, archived: false },
      { id: 4, name: 'Janta', time: '20:00', position: 1, archived: false },
    ];
    const usage = [
      { foodId: 7, mealId: 4, quantity: 200 },
      { foodId: 7, mealId: 4, quantity: 180 },
      { foodId: 7, mealId: 2, quantity: 150 },
    ];
    const [f] = personalFoods([base], usage, meals);
    assert.equal(f.name, 'frango TESTE');
    assert.deepEqual(f.usedIn, [4, 2]);
    assert.deepEqual(f.kinds, ['principal']);
    assert.equal(f.min, 100); // metade de 180 → passo de 25
    assert.equal(f.max, 175); // acréscimo de até uma porção habitual: 180 → passo de 25
    assert.equal(personalFoods([base], usage.slice(0, 1), meals).length, 0, 'uma vez só não conta');
    // o básico com o mesmo nº TACO sai da lista
    assert.ok(!coachFoods([base], usage, meals).some((c) => 'tacoId' in c.ref && c.ref.tacoId === 410));
  });
});

describe('porção descontando o que já está na refeição', () => {
  it('não sugere dobrar o arroz que já está no prato', () => {
    const arroz: CoachFood = {
      ref: { foodId: 50 },
      name: 'arroz TESTE',
      per100: { kcal: 128, protein: 2.5, carbs: 28, fat: 0.2 },
      unit: 'g',
      step: 25,
      min: 125,
      max: 250,
      kinds: ['principal'],
      usedIn: [3],
      uses: 10,
    };
    const meals: CoachMeal[] = [
      { id: 1, name: 'Café da manhã', time: '07:00', consumed: { kcal: 400, protein: 20, carbs: 60, fat: 10 }, typical: null },
      { id: 2, name: 'Almoço', time: '12:00', consumed: { kcal: 700, protein: 40, carbs: 90, fat: 20 }, typical: null },
      { id: 3, name: 'Janta', time: '20:00', consumed: { kcal: 256, protein: 5, carbs: 56, fat: 0.4 }, typical: null },
    ];
    const base = {
      goals: { kcal: 3000, protein: 100, carbs: 400, fat: 60 },
      objective: 'ganhar' as const,
      meals,
      nowMinutes: null,
      foods: [arroz],
    };
    const comArroz = coach({ ...base, entries: [{ mealId: 3, foodId: 50, name: 'Arroz TESTE', quantity: 200, unit: 'g', kcal: 256, protein: 5 }] });
    for (const s of comArroz?.suggestions ?? []) {
      if (s.kind === 'add' && s.mealId === 3) assert.fail(`sugeriu ${s.text} na janta que já tinha 200 g`);
    }
    const semArroz = coach({ ...base, entries: [] });
    const naJanta = semArroz?.suggestions.find((s) => s.kind === 'add' && s.mealId === 3);
    assert.ok(naJanta && naJanta.kind === 'add' && naJanta.amount <= 250);
  });
});

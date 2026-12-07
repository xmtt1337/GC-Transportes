/// <reference types="node" />
/**
 * Conta no aparelho: cadastro vindo do servidor, cadastro indo para o servidor, apagar
 * tudo, e as recomendações montadas a partir do banco. Dados fictícios (TESTE).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers/db.ts';
import { applyServerProfile, hasDiary, profileForServer } from '../src/db/cloud.ts';
import { foodForSuggestion, loadCoach, typicalByMeal } from '../src/db/coach.ts';
import { wipeAll } from '../src/db/backup.ts';
import { addEntry } from '../src/db/entries.ts';
import { findByTacoId, listFoods } from '../src/db/foods.ts';
import { listMeals } from '../src/db/meals.ts';
import { getGoals, getProfile, latestWeights, saveProfile, setGoals, upsertWeight } from '../src/db/profile.ts';
import { DEFAULT_MEALS, GOALS_EPOCH, REFERENCE_GOALS } from '../src/db/schema.ts';
import { createApi, metasDe, goalsDe, type PerfilServidor } from '../src/lib/api.ts';
import { calculatePlan } from '../src/lib/plan.ts';
import { addDays } from '../src/lib/dates.ts';
import type { Food } from '../src/lib/types.ts';

const HOJE = '2026-12-07';

const perfilServidor: PerfilServidor = {
  sexo: 'm',
  idade: 28,
  idadeEm: '2026-11-20',
  alturaCm: 178,
  pesoKg: 74,
  atividade: 'moderado',
  objetivo: 'ganhar',
  ritmo: 'devagar',
  refeicoes: 4,
  metas: { kcal: 3000, proteina: 150, carboidrato: 410, gordura: 85 },
};

async function byName(db: Awaited<ReturnType<typeof freshDb>>, name: string): Promise<Food> {
  const f = (await listFoods(db)).find((x) => x.name === name);
  assert.ok(f, name);
  return f;
}

describe('cadastro da conta no aparelho', () => {
  it('aparelho novo recebe cadastro, peso, metas e refeições da conta', async () => {
    const db = await freshDb();
    await applyServerProfile(db, 'Pessoa TESTE', perfilServidor, HOJE);
    const p = (await getProfile(db))!;
    assert.equal(p.name, 'Pessoa TESTE');
    assert.equal(p.objective, 'ganhar');
    assert.equal(p.ageSetOn, '2026-11-20');
    assert.equal((await latestWeights(db, 1))[0].weightKg, 74);
    assert.deepEqual(await getGoals(db, '2020-01-01'), { kcal: 3000, protein: 150, carbs: 410, fat: 85 });
    assert.equal((await listMeals(db)).length, 4);
  });

  it('sem metas salvas na conta, calcula pelo cadastro', async () => {
    const db = await freshDb();
    await applyServerProfile(db, 'Pessoa TESTE', { ...perfilServidor, metas: null }, HOJE);
    const plan = calculatePlan({ sex: 'm', age: 28, heightCm: 178, weightKg: 74, activity: 'moderado', objective: 'ganhar', pace: 'devagar' });
    assert.equal((await getGoals(db, HOJE)).kcal, plan.kcal);
  });

  it('peso já registrado no aparelho não é trocado pelo da conta', async () => {
    const db = await freshDb();
    await upsertWeight(db, '2026-12-05', 80);
    await applyServerProfile(db, 'Pessoa TESTE', perfilServidor, HOJE);
    assert.deepEqual((await latestWeights(db, 5)).map((w) => w.weightKg), [80]);
  });

  it('vai para a conta com o último peso e a meta de hoje', async () => {
    const db = await freshDb();
    assert.equal(await profileForServer(db, HOJE), null);
    await saveProfile(db, { name: 'Pessoa TESTE', sex: 'f', age: 35, ageSetOn: HOJE, heightCm: 160, activity: 'leve', objective: 'manter', pace: 'moderado', mealsPerDay: null });
    assert.equal(await profileForServer(db, HOJE), null, 'sem peso ainda');
    await upsertWeight(db, HOJE, 58.4);
    await setGoals(db, { kcal: 1900, protein: 105, carbs: 230, fat: 55 }, GOALS_EPOCH);
    const p = (await profileForServer(db, HOJE))!;
    assert.equal(p.pesoKg, 58.4);
    assert.equal(p.ritmo, 'moderado');
    assert.deepEqual(p.metas, { kcal: 1900, proteina: 105, carboidrato: 230, gordura: 55 });
    assert.deepEqual(goalsDe(metasDe({ kcal: 1, protein: 2, carbs: 3, fat: 4 })!), { kcal: 1, protein: 2, carbs: 3, fat: 4 });
  });

  it('acordar o servidor nunca falha e espera bastante (servidor grátis dorme)', async () => {
    const pedidos: string[] = [];
    const ok = createApi('https://api.teste.invalid/', async (url) => {
      pedidos.push(url);
      return new Response('{"ok":true}', { status: 200 });
    });
    assert.equal(await ok.acordar(), true);
    assert.deepEqual(pedidos, ['https://api.teste.invalid/saude']);
    const fora = createApi('https://api.teste.invalid', async () => {
      throw new TypeError('Network request failed');
    });
    assert.equal(await fora.acordar(), false);
    const parado = createApi('https://api.teste.invalid', async () => new Response('', { status: 503 }));
    assert.equal(await parado.acordar(), false);
  });

  it('apagar tudo volta à instalação nova', async () => {
    const db = await freshDb();
    await applyServerProfile(db, 'Pessoa TESTE', perfilServidor, HOJE);
    const [m] = await listMeals(db);
    await addEntry(db, { date: HOJE, mealId: m.id, food: await byName(db, 'Banana prata'), quantity: 100 });
    assert.equal(await hasDiary(db), true);
    await wipeAll(db);
    assert.equal(await hasDiary(db), false);
    assert.equal(await getProfile(db), null);
    assert.deepEqual(await getGoals(db, HOJE), REFERENCE_GOALS);
    assert.deepEqual((await listMeals(db)).map((x) => x.name), DEFAULT_MEALS.map((x) => x.name));
    assert.equal((await listFoods(db)).length, 15);
  });
});

describe('recomendações a partir do banco', () => {
  async function pronto() {
    const db = await freshDb();
    await saveProfile(db, { name: 'Pessoa TESTE', sex: 'm', age: 25, ageSetOn: HOJE, heightCm: 180, activity: 'moderado', objective: 'ganhar', pace: 'moderado', mealsPerDay: 5 });
    await setGoals(db, { kcal: 3000, protein: 160, carbs: 400, fat: 85 }, GOALS_EPOCH);
    const meals = await listMeals(db);
    return { db, meals, cafe: meals[0], almoco: meals.find((x) => x.name === 'Almoço')!, janta: meals.find((x) => x.name === 'Janta')! };
  }

  it('sem cadastro, dia futuro ou dia vazio: nada a dizer', async () => {
    const db = await freshDb();
    assert.deepEqual(await loadCoach(db, HOJE, new Date(2026, 11, 7, 15, 0), HOJE), { advice: null, hasProfile: false });
    const { db: db2 } = await pronto();
    assert.equal((await loadCoach(db2, addDays(HOJE, 1), new Date(2026, 11, 7, 15, 0), HOJE)).advice, null);
    assert.equal((await loadCoach(db2, HOJE, new Date(2026, 11, 7, 15, 0), HOJE)).advice, null);
  });

  it('média por refeição só com 3 dias ou mais de histórico, refeição pulada conta zero', async () => {
    const { db, cafe, almoco } = await pronto();
    const arroz = await byName(db, 'Arroz branco cozido');
    await addEntry(db, { date: '2026-12-05', mealId: almoco.id, food: arroz, quantity: 200 });
    await addEntry(db, { date: '2026-12-06', mealId: almoco.id, food: arroz, quantity: 100 });
    assert.equal((await typicalByMeal(db, HOJE)).size, 0);
    await addEntry(db, { date: '2026-12-04', mealId: cafe.id, food: arroz, quantity: 100 });
    const t = await typicalByMeal(db, HOJE);
    assert.equal(Math.round(t.get(almoco.id)!.kcal), 128); // (256 + 128 + 0) / 3
    assert.equal(Math.round(t.get(cafe.id)!.kcal), 43);
  });

  it('almoço fraco às 15h: sugere proteína na janta e o botão registra o alimento', async () => {
    const { db, cafe, almoco, janta } = await pronto();
    await addEntry(db, { date: HOJE, mealId: cafe.id, food: await byName(db, 'Aveia em flocos'), quantity: 60 });
    await addEntry(db, { date: HOJE, mealId: almoco.id, food: await byName(db, 'Arroz branco cozido'), quantity: 300 });
    const { advice } = await loadCoach(db, HOJE, new Date(2026, 11, 7, 15, 0), HOJE);
    assert.ok(advice);
    assert.equal(advice.forNextDays, false);
    assert.match(advice.title, /proteína/);
    const add = advice.suggestions.find((s) => s.kind === 'add')!;
    assert.ok(add.kind === 'add');
    assert.ok([janta.id].concat((await listMeals(db)).filter((m) => m.time > '15:00').map((m) => m.id)).includes(add.mealId));
    assert.ok(add.amount <= add.food.max, 'porção realista');
    const food = (await foodForSuggestion(db, add.food))!;
    assert.ok(food.id > 0);
    if ('tacoId' in add.food.ref) assert.equal((await findByTacoId(db, add.food.ref.tacoId))!.id, food.id, 'não duplica');
  });

  it('dia que passou: só opina com metade das refeições registradas, e sem repetir o tipo na mesma refeição', async () => {
    const { db, cafe, almoco, janta } = await pronto();
    const ONTEM = addDays(HOJE, -1);
    const aveia = await byName(db, 'Aveia em flocos');
    const arroz = await byName(db, 'Arroz branco cozido');
    await addEntry(db, { date: ONTEM, mealId: cafe.id, food: aveia, quantity: 80 });
    const agora = new Date(2026, 11, 7, 10, 0);
    assert.equal((await loadCoach(db, ONTEM, agora, HOJE)).advice, null, '1 de 5 refeições: registro incompleto');

    await addEntry(db, { date: ONTEM, mealId: almoco.id, food: arroz, quantity: 250 });
    await addEntry(db, { date: ONTEM, mealId: janta.id, food: arroz, quantity: 250 });
    const { advice } = await loadCoach(db, ONTEM, agora, HOJE);
    assert.ok(advice);
    assert.equal(advice.forNextDays, true);
    assert.match(advice.title, /^Neste dia faltaram \d+ g de proteína/);
    const chaves = advice.suggestions.filter((x) => x.kind === 'add').map((x) => (x.kind === 'add' ? `${x.mealId}|${x.reason}` : ''));
    assert.equal(new Set(chaves).size, chaves.length);
  });
});

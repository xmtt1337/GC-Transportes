/// <reference types="node" />
/**
 * Persistência: migração e dados iniciais, diário com snapshot, edição/exclusão,
 * repetir dia, favoritas, metas com vigência, peso e backup/restauração.
 * Roda os mesmos repositórios do app contra SQLite em memória (node:sqlite).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers/db.ts';
import { DEFAULT_MEALS, GOALS_EPOCH, MEAL_TEMPLATES, REFERENCE_GOALS, migrate } from '../src/db/schema.ts';
import { archiveFood, getFood, importFood, insertFood, listFoods, recentFoods, setFavorite, updateFood } from '../src/db/foods.ts';
import { addEntry, copyEntries, deleteEntry, daySummaries, listEntries, restoreEntry, totalsOf, updateEntry } from '../src/db/entries.ts';
import { applyMealTemplate, archiveMeal, createMeal, listMeals, mealsForDate, suggestMeal, updateMeal } from '../src/db/meals.ts';
import { getGoals, getProfile, getSetting, saveProfile, setGoals, setSetting, upsertWeight, listWeights, deleteWeight, type Profile } from '../src/db/profile.ts';
import { applyFavoriteMeal, createFavoriteFromMeal, deleteFavoriteMeal, getFavoriteMeal, listFavoriteMeals } from '../src/db/favorites.ts';
import { exportBackup, exportEntriesCsv, restoreBackup, validateBackup } from '../src/db/backup.ts';
import { tacoById, tacoToFoodInput } from '../src/lib/reference.ts';
import type { Food } from '../src/lib/types.ts';

const DIA = '2026-12-06';

async function foodByName(db: Awaited<ReturnType<typeof freshDb>>, name: string): Promise<Food> {
  const f = (await listFoods(db)).find((x) => x.name === name);
  assert.ok(f, `alimento ${name} não encontrado`);
  return f;
}

describe('migração e dados iniciais', () => {
  it('cria as 5 refeições do modelo padrão', async () => {
    const db = await freshDb();
    const meals = await listMeals(db);
    assert.deepEqual(meals.map((m) => [m.name, m.time]), DEFAULT_MEALS.map((m) => [m.name, m.time]));
  });

  it('sem cadastro não há meta pessoal: vale a referência de rótulo (2.000 kcal)', async () => {
    const db = await freshDb();
    assert.deepEqual(await getGoals(db, DIA), REFERENCE_GOALS);
    assert.equal(await getProfile(db), null);
  });

  it('alimentos iniciais cadastrados uma vez só, mesmo migrando de novo', async () => {
    const db = await freshDb();
    const n = (await listFoods(db)).length;
    assert.equal(n, 15);
    await migrate(db);
    assert.equal((await listFoods(db)).length, n);
  });
});

describe('diário', () => {
  it('350 g de Arroz branco cozido = 448 kcal e atualiza o total do dia', async () => {
    const db = await freshDb();
    const arroz = await foodByName(db, 'Arroz branco cozido');
    const [almoco] = (await listMeals(db)).filter((m) => m.name === 'Almoço');
    await addEntry(db, { date: DIA, mealId: almoco.id, food: arroz, quantity: 350 });
    const [e] = await listEntries(db, DIA);
    assert.ok(Math.abs(e.total.kcal! - 448) < 1e-9);
    assert.ok(Math.abs(e.total.protein! - 8.75) < 1e-9);
    assert.ok(Math.abs(e.total.carbs! - 98.35) < 1e-9);
    assert.ok(Math.abs(e.total.fat! - 0.7) < 1e-9);
    assert.ok(Math.abs(totalsOf(await listEntries(db, DIA)).kcal - 448) < 1e-9);
  });

  it('editar o cadastro do alimento NÃO altera registros antigos', async () => {
    const db = await freshDb();
    const arroz = await foodByName(db, 'Arroz branco cozido');
    const meal = (await listMeals(db))[2];
    await addEntry(db, { date: DIA, mealId: meal.id, food: arroz, quantity: 100 });
    await updateFood(db, arroz.id, { ...arroz, kcal: 150, protein: 3 });
    const [e] = await listEntries(db, DIA);
    assert.equal(e.total.kcal, 128);
    assert.equal(e.base.kcal, 128);
    // novo registro usa o valor novo
    await addEntry(db, { date: DIA, mealId: meal.id, food: (await getFood(db, arroz.id))!, quantity: 100 });
    const list = await listEntries(db, DIA);
    assert.equal(list[1].total.kcal, 150);
  });

  it('editar a quantidade recalcula pelo snapshot', async () => {
    const db = await freshDb();
    const arroz = await foodByName(db, 'Arroz branco cozido');
    const meal = (await listMeals(db))[0];
    const id = await addEntry(db, { date: DIA, mealId: meal.id, food: arroz, quantity: 100 });
    await updateFood(db, arroz.id, { ...arroz, kcal: 999 });
    await updateEntry(db, id, { quantity: 350 });
    const [e] = await listEntries(db, DIA);
    assert.ok(Math.abs(e.total.kcal! - 448) < 1e-9);
  });

  it('mover para outra refeição', async () => {
    const db = await freshDb();
    const meals = await listMeals(db);
    const banana = await foodByName(db, 'Banana prata');
    const id = await addEntry(db, { date: DIA, mealId: meals[0].id, food: banana, quantity: 120 });
    await updateEntry(db, id, { quantity: 120, mealId: meals[3].id });
    const [e] = await listEntries(db, DIA);
    assert.equal(e.mealId, meals[3].id);
  });

  it('ovo frito: óleo informado soma gordura; sem óleo, nada é presumido', async () => {
    const db = await freshDb();
    const ovo = await foodByName(db, 'Ovo frito');
    const meal = (await listMeals(db))[0];
    await addEntry(db, { date: DIA, mealId: meal.id, food: ovo, quantity: 100, measureCount: 2 });
    await addEntry(db, { date: DIA, mealId: meal.id, food: ovo, quantity: 100, measureCount: 2, oilG: 5 });
    const [semOleo, comOleo] = await listEntries(db, DIA);
    assert.equal(semOleo.oilG, null);
    assert.ok(Math.abs(semOleo.total.fat! - 8.9) < 1e-9);
    assert.ok(Math.abs(comOleo.total.fat! - 13.9) < 1e-9);
    assert.ok(Math.abs(comOleo.total.kcal! - (143 + 44.2)) < 1e-9);
    assert.equal(comOleo.measureCount, 2);
  });

  it('óleo é ignorado em alimento que não tem a opção', async () => {
    const db = await freshDb();
    const banana = await foodByName(db, 'Banana prata');
    await addEntry(db, { date: DIA, mealId: (await listMeals(db))[0].id, food: banana, quantity: 100, oilG: 10 });
    const [e] = await listEntries(db, DIA);
    assert.equal(e.oilG, null);
    assert.equal(e.total.kcal, 98);
  });

  it('quantidade inválida é recusada', async () => {
    const db = await freshDb();
    const banana = await foodByName(db, 'Banana prata');
    await assert.rejects(addEntry(db, { date: DIA, mealId: 1, food: banana, quantity: 0 }));
    await assert.rejects(addEntry(db, { date: DIA, mealId: 1, food: banana, quantity: Number.NaN }));
  });

  it('excluir e desfazer', async () => {
    const db = await freshDb();
    const banana = await foodByName(db, 'Banana prata');
    const id = await addEntry(db, { date: DIA, mealId: 1, food: banana, quantity: 120 });
    const removed = await deleteEntry(db, id);
    assert.equal((await listEntries(db, DIA)).length, 0);
    await restoreEntry(db, removed!);
    const [e] = await listEntries(db, DIA);
    assert.equal(e.quantity, 120);
    assert.equal(e.total.kcal, removed!.total.kcal);
  });

  it('valores desconhecidos são contados, não somados como zero', async () => {
    const db = await freshDb();
    const id = await insertFood(db, {
      ...tacoToFoodInput(tacoById(458)!), // leite integral: em reavaliação na TACO
    });
    await addEntry(db, { date: DIA, mealId: 1, food: (await getFood(db, id))!, quantity: 200 });
    const t = totalsOf(await listEntries(db, DIA));
    assert.equal(t.kcal, 0);
    assert.equal(t.unknown.kcal, 1);
    const [s] = await daySummaries(db, DIA, DIA);
    assert.equal(s.unknownKcal, 1);
  });

  it('repetir outro dia copia registros (todas ou só algumas refeições)', async () => {
    const db = await freshDb();
    const meals = await listMeals(db);
    const aveia = await foodByName(db, 'Aveia em flocos');
    const frango = await foodByName(db, 'Peito de frango grelhado');
    await addEntry(db, { date: '2026-12-05', mealId: meals[0].id, food: aveia, quantity: 80 });
    await addEntry(db, { date: '2026-12-05', mealId: meals[2].id, food: frango, quantity: 150 });
    assert.equal(await copyEntries(db, '2026-12-05', DIA, [meals[2].id]), 1);
    assert.equal((await listEntries(db, DIA)).length, 1);
    assert.equal(await copyEntries(db, '2026-12-05', '2026-12-07'), 2);
    const copia = await listEntries(db, '2026-12-07');
    assert.deepEqual(copia.map((e) => e.quantity), [80, 150]);
  });

  it('resumo por dia para o histórico', async () => {
    const db = await freshDb();
    const banana = await foodByName(db, 'Banana prata');
    await addEntry(db, { date: '2026-12-01', mealId: 1, food: banana, quantity: 100 });
    await addEntry(db, { date: '2026-12-03', mealId: 1, food: banana, quantity: 200 });
    const s = await daySummaries(db, '2026-12-01', '2026-12-31');
    assert.deepEqual(s.map((d) => [d.date, d.kcal, d.count]), [['2026-12-01', 98, 1], ['2026-12-03', 196, 1]]);
  });
});

describe('alimentos', () => {
  it('recentes trazem a última quantidade', async () => {
    const db = await freshDb();
    const aveia = await foodByName(db, 'Aveia em flocos');
    await addEntry(db, { date: DIA, mealId: 1, food: aveia, quantity: 60 });
    await addEntry(db, { date: DIA, mealId: 1, food: aveia, quantity: 80 });
    const [r] = await recentFoods(db, { mealId: 1 });
    assert.equal(r.food.id, aveia.id);
    assert.equal(r.lastQuantity, 80);
  });

  it('importar da TACO não duplica', async () => {
    const db = await freshDb();
    const a = await importFood(db, tacoToFoodInput(tacoById(561)!));
    const b = await importFood(db, tacoToFoodInput(tacoById(561)!));
    assert.equal(a.id, b.id);
  });

  it('excluir alimento arquiva e preserva o diário', async () => {
    const db = await freshDb();
    const banana = await foodByName(db, 'Banana prata');
    await addEntry(db, { date: DIA, mealId: 1, food: banana, quantity: 100 });
    await archiveFood(db, banana.id);
    assert.ok(!(await listFoods(db)).some((f) => f.id === banana.id));
    assert.equal((await listEntries(db, DIA))[0].name, 'Banana prata');
  });

  it('favoritar', async () => {
    const db = await freshDb();
    const banana = await foodByName(db, 'Banana prata');
    await setFavorite(db, banana.id, true);
    assert.equal((await getFood(db, banana.id))!.isFavorite, true);
  });

  it('cadastro recusa valores negativos e nome vazio', async () => {
    const db = await freshDb();
    const base = tacoToFoodInput(tacoById(3)!);
    await assert.rejects(insertFood(db, { ...base, kcal: -1 }));
    await assert.rejects(insertFood(db, { ...base, name: '  ' }));
  });
});

describe('refeições', () => {
  it('editar horário reordena a lista', async () => {
    const db = await freshDb();
    const meals = await listMeals(db);
    await updateMeal(db, meals[0].id, 'Café da manhã', '11:00');
    const again = await listMeals(db);
    assert.equal(again[0].name, 'Lanche da manhã');
    await assert.rejects(updateMeal(db, meals[0].id, 'X', '25:00'));
  });

  it('refeição personalizada e arquivada continua no dia em que foi usada', async () => {
    const db = await freshDb();
    const id = await createMeal(db, 'Ceia', '23:30');
    const banana = await foodByName(db, 'Banana prata');
    await addEntry(db, { date: DIA, mealId: id, food: banana, quantity: 100 });
    await archiveMeal(db, id);
    assert.ok(!(await listMeals(db)).some((m) => m.id === id));
    assert.ok((await mealsForDate(db, DIA)).some((m) => m.id === id));
    assert.ok(!(await mealsForDate(db, '2026-12-07')).some((m) => m.id === id));
  });

  it('sugere a refeição pelo horário', async () => {
    const db = await freshDb();
    const meals = await listMeals(db);
    assert.equal(suggestMeal(meals, 5 * 60)!.name, 'Café da manhã');
    assert.equal(suggestMeal(meals, 12 * 60)!.name, 'Almoço');
    assert.equal(suggestMeal(meals, 23 * 60)!.name, 'Janta');
  });
});

describe('refeições favoritas', () => {
  it('salva a composição e aplica de novo, com ajuste de quantidade só nessa vez', async () => {
    const db = await freshDb();
    const meals = await listMeals(db);
    const almoco = meals[2].id;
    const frango = await foodByName(db, 'Peito de frango grelhado');
    const arroz = await foodByName(db, 'Arroz branco cozido');
    const batata = await foodByName(db, 'Batata-doce cozida');
    const ovo = await foodByName(db, 'Ovo cozido');
    await addEntry(db, { date: '2026-12-05', mealId: almoco, food: frango, quantity: 150 });
    await addEntry(db, { date: '2026-12-05', mealId: almoco, food: arroz, quantity: 350 });
    await addEntry(db, { date: '2026-12-05', mealId: almoco, food: batata, quantity: 100 });
    await addEntry(db, { date: '2026-12-05', mealId: almoco, food: ovo, quantity: 200, measureCount: 4 });

    const favId = await createFavoriteFromMeal(db, 'Meu almoço', '2026-12-05', almoco);
    const fav = (await getFavoriteMeal(db, favId))!;
    assert.deepEqual(fav.items.map((i) => [i.food.name, i.quantity]), [
      ['Peito de frango grelhado', 150],
      ['Arroz branco cozido', 350],
      ['Batata-doce cozida', 100],
      ['Ovo cozido', 200],
    ]);

    // aplica com o arroz em 300 g e sem a batata
    const items = fav.items
      .filter((i) => i.food.name !== 'Batata-doce cozida')
      .map((i) => ({ foodId: i.foodId, quantity: i.food.name.startsWith('Arroz') ? 300 : i.quantity, measureCount: i.measureCount }));
    assert.equal(await applyFavoriteMeal(db, favId, DIA, almoco, items), 3);
    const hoje = await listEntries(db, DIA);
    assert.deepEqual(hoje.map((e) => e.quantity), [150, 300, 200]);
    // a favorita não mudou
    assert.equal((await getFavoriteMeal(db, favId))!.items.length, 4);
    assert.equal((await listFavoriteMeals(db))[0].useCount, 1);

    // aplicar sem ajustes (1 toque)
    await applyFavoriteMeal(db, favId, '2026-12-07', almoco);
    assert.equal((await listEntries(db, '2026-12-07')).length, 4);

    await deleteFavoriteMeal(db, favId);
    assert.equal((await listFavoriteMeals(db)).length, 0);
  });
});

describe('metas e peso', () => {
  it('meta nova vale da data em diante; dias antigos mantêm a anterior', async () => {
    const db = await freshDb();
    await setGoals(db, { kcal: 3900, protein: 190, carbs: 520, fat: 110 }, GOALS_EPOCH);
    await setGoals(db, { kcal: 4200, protein: 200, carbs: 560, fat: 120 }, '2026-12-10');
    assert.equal((await getGoals(db, '2026-12-09')).kcal, 3900);
    assert.equal((await getGoals(db, '2026-12-10')).kcal, 4200);
    assert.equal((await getGoals(db, '2027-01-01')).kcal, 4200);
    await assert.rejects(setGoals(db, { kcal: 0, protein: 1, carbs: 1, fat: 1 }, DIA));
  });

  it('um peso por dia (registrar de novo substitui)', async () => {
    const db = await freshDb();
    await upsertWeight(db, '2026-12-01', 80.4);
    await upsertWeight(db, '2026-12-01', 80.2);
    await upsertWeight(db, '2026-12-06', 81);
    assert.deepEqual((await listWeights(db)).map((w) => [w.date, w.weightKg]), [['2026-12-01', 80.2], ['2026-12-06', 81]]);
    await deleteWeight(db, '2026-12-01');
    assert.equal((await listWeights(db)).length, 1);
    await assert.rejects(upsertWeight(db, DIA, 5));
  });
});

describe('backup', () => {
  it('exporta e restaura tudo, inclusive ids e snapshots', async () => {
    const db = await freshDb();
    const banana = await foodByName(db, 'Banana prata');
    await addEntry(db, { date: DIA, mealId: 1, food: banana, quantity: 120 });
    await upsertWeight(db, DIA, 82.5);
    await setGoals(db, { kcal: 4000, protein: 200, carbs: 530, fat: 115 }, DIA);
    const backup = JSON.parse(JSON.stringify(await exportBackup(db, 'TESTE')));
    assert.equal(validateBackup(backup), null);

    const other = await freshDb();
    const r = await restoreBackup(other, backup);
    assert.equal(r.entries, 1);
    const [e] = await listEntries(other, DIA);
    assert.equal(e.name, 'Banana prata');
    assert.ok(Math.abs(e.total.kcal! - 117.6) < 1e-9);
    assert.equal((await getGoals(other, DIA)).kcal, 4000);
    assert.equal((await listWeights(other))[0].weightKg, 82.5);
    // ids preservados: dá para continuar registrando
    await addEntry(other, { date: DIA, mealId: 1, food: (await getFood(other, banana.id))!, quantity: 50 });
    assert.equal((await listEntries(other, DIA)).length, 2);
  });

  it('cadastro vai junto; conta conectada e sincronização ficam no aparelho', async () => {
    const db = await freshDb();
    await saveProfile(db, { name: 'Pessoa TESTE', sex: 'm', age: 25, ageSetOn: DIA, heightCm: 180, activity: 'moderado', objective: 'ganhar', pace: 'devagar', mealsPerDay: 5 });
    await setSetting(db, 'theme', 'light');
    await setSetting(db, 'account_email', 'origem@teste.invalid');
    const backup = JSON.parse(JSON.stringify(await exportBackup(db, 'TESTE')));
    assert.ok(!backup.tables.settings.some((r: any) => String(r.key).startsWith('account')));

    const other = await freshDb();
    await setSetting(other, 'account_email', 'destino@teste.invalid');
    await setSetting(other, 'cloud_last_upload', '2026-12-06T10:00:00');
    await restoreBackup(other, backup);
    assert.equal((await getProfile(other))!.name, 'Pessoa TESTE');
    assert.equal(await getSetting(other, 'theme'), 'light');
    assert.equal(await getSetting(other, 'account_email'), 'destino@teste.invalid');
    assert.equal(await getSetting(other, 'cloud_last_upload'), '2026-12-06T10:00:00');
  });

  it('backup da versão 1 (sem cadastro) ainda restaura e mantém o cadastro do aparelho', async () => {
    const db = await freshDb();
    await addEntry(db, { date: DIA, mealId: 1, food: await foodByName(db, 'Banana prata'), quantity: 100 });
    const v1 = JSON.parse(JSON.stringify(await exportBackup(db, 'TESTE')));
    v1.version = 1;
    delete v1.tables.profile;

    const other = await freshDb();
    await saveProfile(other, { name: 'Pessoa TESTE', sex: 'f', age: 40, ageSetOn: DIA, heightCm: 160, activity: 'leve', objective: 'manter', pace: 'moderado', mealsPerDay: null });
    const r = await restoreBackup(other, v1);
    assert.equal(r.entries, 1);
    assert.equal((await getProfile(other))!.age, 40);
  });

  it('arquivo inválido não apaga nada', async () => {
    const db = await freshDb();
    await addEntry(db, { date: DIA, mealId: 1, food: await foodByName(db, 'Banana prata'), quantity: 120 });
    await assert.rejects(restoreBackup(db, { format: 'outro' }));
    await assert.rejects(restoreBackup(db, { format: 'xmtt-nutri-backup', version: 1, tables: { meals: [] } }));
    assert.equal((await listEntries(db, DIA)).length, 1);
  });

  it('CSV do diário com separador ; e vírgula decimal', async () => {
    const db = await freshDb();
    await addEntry(db, { date: DIA, mealId: 3, food: await foodByName(db, 'Arroz branco cozido'), quantity: 350 });
    const csv = await exportEntriesCsv(db);
    assert.ok(csv.startsWith('﻿data;refeição'));
    assert.match(csv, /2026-12-06;Almoço;12:30;Arroz branco cozido;;350;g;;;;448;8,75;98,35;0,7;5,6;taco;não/);
  });
});

describe('cadastro', () => {
  // TESTE: pessoa fictícia
  const pessoa: Omit<Profile, 'updatedAt'> = {
    name: '  Pessoa   TESTE ',
    sex: 'f',
    age: 30,
    ageSetOn: '2026-12-01',
    heightCm: 165,
    activity: 'leve',
    objective: 'perder',
    pace: 'moderado',
    mealsPerDay: 4,
  };

  it('salva uma linha só e atualiza no lugar', async () => {
    const db = await freshDb();
    await saveProfile(db, pessoa);
    await saveProfile(db, { ...pessoa, objective: 'manter' });
    const p = (await getProfile(db))!;
    assert.equal(p.name, 'Pessoa TESTE');
    assert.equal(p.objective, 'manter');
    assert.equal(p.mealsPerDay, 4);
    const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM profile', []);
    assert.equal(n!.n, 1);
  });

  it('recusa nome vazio e valores fora da faixa', async () => {
    const db = await freshDb();
    await assert.rejects(saveProfile(db, { ...pessoa, name: '  ' }), /nome/);
    await assert.rejects(saveProfile(db, { ...pessoa, age: 12 }));
    await assert.rejects(saveProfile(db, { ...pessoa, heightCm: 300 }));
    assert.equal(await getProfile(db), null);
  });

  it('modelo de refeições troca a lista só enquanto o diário está vazio', async () => {
    const db = await freshDb();
    assert.equal(await applyMealTemplate(db, MEAL_TEMPLATES[3]), true);
    assert.deepEqual((await listMeals(db)).map((m) => m.name), ['Café da manhã', 'Almoço', 'Janta']);
    const [cafe] = await listMeals(db);
    await addEntry(db, { date: DIA, mealId: cafe.id, food: await foodByName(db, 'Banana prata'), quantity: 100 });
    assert.equal(await applyMealTemplate(db, MEAL_TEMPLATES[6]), false);
    assert.equal((await listMeals(db)).length, 3);
  });
});

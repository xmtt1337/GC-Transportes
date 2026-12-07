/**
 * Ponte entre o banco do aparelho e a conta online: cadastro que veio do servidor,
 * cadastro que vai para o servidor e o que fazer com os dados ao entrar numa conta.
 */
import { calculatePlan } from '../lib/plan.ts';
import { goalsDe, metasDe, type PerfilServidor } from '../lib/api.ts';
import { GOALS_EPOCH, MEAL_TEMPLATES } from './schema.ts';
import { applyMealTemplate } from './meals.ts';
import { bodyOf, getGoals, getProfile, latestWeights, saveProfile, setGoals, upsertWeight } from './profile.ts';
import type { Db } from './types.ts';

/** O aparelho já tem diário (registros de alimentos)? */
export async function hasDiary(db: Db): Promise<boolean> {
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM food_entries', []);
  return !!r?.n;
}

/**
 * Grava no aparelho o cadastro guardado na conta (entrar num aparelho novo sem backup).
 * As metas são as salvas na conta; se não houver, recalcula pelo cadastro.
 */
export async function applyServerProfile(db: Db, nome: string, p: PerfilServidor, today: string): Promise<void> {
  await saveProfile(db, {
    name: nome,
    sex: p.sexo,
    age: p.idade,
    ageSetOn: p.idadeEm,
    heightCm: p.alturaCm,
    activity: p.atividade,
    objective: p.objetivo,
    pace: p.ritmo,
    mealsPerDay: p.refeicoes,
  });
  const weights = await latestWeights(db, 1);
  if (!weights.length) await upsertWeight(db, today, p.pesoKg);
  const profile = (await getProfile(db))!;
  const goals = p.metas ? goalsDe(p.metas) : calculatePlan(bodyOf(profile, p.pesoKg, today));
  await setGoals(db, { kcal: goals.kcal, protein: goals.protein, carbs: goals.carbs, fat: goals.fat }, GOALS_EPOCH);
  const count = p.refeicoes;
  if (count === 3 || count === 4 || count === 5 || count === 6) await applyMealTemplate(db, MEAL_TEMPLATES[count]);
}

/** Cadastro do aparelho no formato do servidor (null sem cadastro ou sem peso). */
export async function profileForServer(db: Db, today: string): Promise<Omit<PerfilServidor, 'atualizadoEm'> | null> {
  const p = await getProfile(db);
  const [w] = await latestWeights(db, 1);
  if (!p || !w) return null;
  return {
    sexo: p.sex,
    idade: p.age,
    idadeEm: p.ageSetOn,
    alturaCm: p.heightCm,
    pesoKg: w.weightKg,
    atividade: p.activity,
    objetivo: p.objective,
    ritmo: p.pace,
    refeicoes: p.mealsPerDay,
    metas: metasDe(await getGoals(db, today)),
  };
}

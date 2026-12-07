/**
 * Cadastro em passos: nome, sexo e idade, altura e peso, rotina, objetivo e ritmo,
 * refeições por dia e, no fim, as metas calculadas com a explicação de cada número.
 * Serve para o primeiro uso e para editar depois (Perfil › Cadastro).
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { hasDiary } from '@/db/cloud';
import { applyMealTemplate } from '@/db/meals';
import { getProfile, goalTimeline, latestWeights, saveProfile, setGoals, upsertWeight, type Profile } from '@/db/profile';
import { GOALS_EPOCH, MEAL_TEMPLATES } from '@/db/schema';
import { todayISO } from '@/lib/dates';
import type { WeightRecord } from '@/lib/types';
import { fmtKcal, fmtNumber, parseDecimal } from '@/lib/format';
import { ACTIVITY, LIMITS, OBJECTIVE, PACE_LABEL, calculatePlan, profileErrors, type Activity, type BodyProfile, type Objective, type Pace, type Sex } from '@/lib/plan';
import { FormError, FormScreen, Lead, OptionList } from '@/features/account/FormParts';
import { useAccount } from '@/state/account';
import { useMutation, useQuery } from '@/state/data';
import { useGate } from '@/state/gate';
import { goBack } from '@/state/nav';
import { LoadingState } from '@/ui/blocks';
import { Button, Field } from '@/ui/controls';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { hairline, space } from '@/ui/theme';

const STEPS = ['Nome', 'Sobre você', 'Altura e peso', 'Rotina', 'Objetivo', 'Refeições', 'Suas metas'] as const;
type MealCount = 3 | 4 | 5 | 6;

const signedKg = (kg: number) => `${kg > 0 ? '+' : kg < 0 ? '−' : ''}${fmtNumber(Math.abs(kg), 2)} kg`;

interface Loaded {
  profile: Profile | null;
  weight: WeightRecord | null;
  hadGoals: boolean;
  diary: boolean;
}

export default function ProfileSetupScreen() {
  const q = useQuery(
    async (db): Promise<Loaded> => {
      const [profile, weights, timeline, diary] = await Promise.all([getProfile(db), latestWeights(db, 1), goalTimeline(db), hasDiary(db)]);
      return { profile, weight: weights[0] ?? null, hadGoals: timeline.length > 0, diary };
    },
    [],
  );
  // o formulário monta uma vez com o que estava salvo (edição) e segue com o próprio estado
  return q.data ? <SetupForm initial={q.data} /> : <LoadingState />;
}

const asMealCount = (m: number | null | undefined): MealCount | null => (m === 3 || m === 4 || m === 5 || m === 6 ? m : null);

function SetupForm({ initial }: { initial: Loaded }) {
  const c = useColors();
  const params = useLocalSearchParams<{ nome?: string }>();
  const mutate = useMutation();
  const { conta } = useAccount();
  const { hasProfile, enterApp } = useGate();
  const today = todayISO();
  const p0 = initial.profile;

  const [step, setStep] = useState(0);
  const [name, setName] = useState(p0?.name ?? params.nome ?? conta?.nome ?? '');
  const [sex, setSex] = useState<Sex | null>(p0?.sex ?? null);
  const [age, setAge] = useState(p0 ? String(p0.age) : '');
  const [height, setHeight] = useState(p0 ? fmtNumber(p0.heightCm, 1) : '');
  const [weight, setWeight] = useState(initial.weight ? fmtNumber(initial.weight.weightKg, 1) : '');
  const [activity, setActivity] = useState<Activity | null>(p0?.activity ?? null);
  const [objective, setObjective] = useState<Objective | null>(p0?.objective ?? null);
  const [pace, setPace] = useState<Pace>(p0?.pace ?? 'moderado');
  const [meals, setMeals] = useState<MealCount | null>(asMealCount(p0?.mealsPerDay));
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'new' | 'keep' | null>(null);

  const body: Partial<BodyProfile> = {
    sex: sex ?? undefined,
    age: parseDecimal(age) ?? undefined,
    heightCm: parseDecimal(height) ?? undefined,
    weightKg: parseDecimal(weight) ?? undefined,
    activity: activity ?? undefined,
    objective: objective ?? undefined,
    pace,
  };
  const errs = profileErrors(body);
  const stepErrors: Record<number, string[]> = {
    0: name.trim() ? [] : ['Informe seu nome.'],
    1: [errs.sex ? 'Escolha o sexo.' : '', errs.age ?? ''].filter(Boolean),
    2: [errs.heightCm ?? '', errs.weightKg ?? ''].filter(Boolean),
    3: errs.activity ? ['Escolha a sua rotina.'] : [],
    4: errs.objective ? ['Escolha o objetivo.'] : errs.pace ? ['Escolha o ritmo.'] : [],
    5: [],
  };
  const complete = !Object.keys(errs).length && !!name.trim();
  const plan = useMemo(() => (complete ? calculatePlan(body as BodyProfile) : null), [complete, sex, age, height, weight, activity, objective, pace]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Variação por semana de cada ritmo, para escolher com números. */
  const paceWeekly = (p: Pace): string | null => {
    if (!sex || !activity || !objective || objective === 'manter') return null;
    const b = { ...body, pace: p, objective } as BodyProfile;
    if (Object.keys(profileErrors(b)).length) return null;
    return `${signedKg(calculatePlan(b).weeklyKg)} por semana`;
  };

  const next = () => {
    setShowErrors(true);
    if (stepErrors[step]?.length) return;
    setShowErrors(false);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const back = () => {
    setShowErrors(false);
    if (step > 0) setStep(step - 1);
    else goBack();
  };

  const save = async (useNewGoals: boolean) => {
    if (!plan) return;
    setBusy(useNewGoals ? 'new' : 'keep');
    setError(null);
    try {
      const w = parseDecimal(weight)!;
      await mutate(async (db) => {
        await saveProfile(db, {
          name,
          sex: sex!,
          age: Math.round(parseDecimal(age)!),
          ageSetOn: today,
          heightCm: parseDecimal(height)!,
          activity: activity!,
          objective: objective!,
          pace: objective === 'manter' ? 'moderado' : pace,
          mealsPerDay: meals,
        });
        const last = initial.weight;
        if (!last || Math.abs(last.weightKg - w) >= 0.05) await upsertWeight(db, today, w);
        if (useNewGoals || !initial.hadGoals) {
          await setGoals(db, { kcal: plan.kcal, protein: plan.protein, carbs: plan.carbs, fat: plan.fat }, initial.hadGoals ? today : GOALS_EPOCH);
        }
        if (meals && !(await hasDiary(db))) await applyMealTemplate(db, MEAL_TEMPLATES[meals]);
      });
      if (hasProfile) goBack();
      else enterApp();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const errorsNow = showErrors ? stepErrors[step] ?? [] : [];
  const isLast = step === STEPS.length - 1;

  return (
    <FormScreen
      title={STEPS[step]}
      subtitle={`Passo ${step + 1} de ${STEPS.length}`}
      onBack={back}
      footer={
        isLast ? (
          <>
            <Button label={initial.hadGoals ? 'Usar estas metas a partir de hoje' : 'Usar estas metas'} onPress={() => save(true)} loading={busy === 'new'} disabled={!!busy || !plan} full />
            {initial.hadGoals ? <Button label="Manter minhas metas atuais" variant="ghost" onPress={() => save(false)} loading={busy === 'keep'} disabled={!!busy} full /> : null}
          </>
        ) : (
          <Button label="Continuar" onPress={next} full />
        )
      }
    >
      {step === 0 ? (
        <>
          <Lead>Como podemos te chamar?</Lead>
          <Field label="Nome" value={name} onChangeText={setName} autoComplete="name" textContentType="givenName" maxLength={60} onSubmitEditing={next} returnKeyType="next" />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Lead>O sexo e a idade entram na fórmula do gasto de energia em repouso.</Lead>
          <OptionList<Sex>
            label="Sexo"
            value={sex}
            onChange={setSex}
            options={[
              { value: 'm', label: 'Masculino' },
              { value: 'f', label: 'Feminino' },
            ]}
          />
          <Field label="Idade" value={age} onChangeText={setAge} keyboardType="number-pad" suffix="anos" maxLength={3} containerStyle={{ width: 160 }} />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Lead>O peso fica registrado no seu histórico de peso de hoje.</Lead>
          <View style={styles.pair}>
            <Field label="Altura" value={height} onChangeText={setHeight} keyboardType="decimal-pad" suffix="cm" containerStyle={{ flex: 1 }} hint={`${LIMITS.heightCm.min} a ${LIMITS.heightCm.max}`} />
            <Field label="Peso" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" suffix="kg" containerStyle={{ flex: 1 }} hint="Em jejum, de manhã" />
          </View>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Lead>Como é a sua semana? Conte o treino e o trabalho.</Lead>
          <OptionList<Activity>
            label="Rotina"
            value={activity}
            onChange={setActivity}
            options={(Object.keys(ACTIVITY) as Activity[]).map((k) => ({ value: k, label: ACTIVITY[k].label, detail: ACTIVITY[k].detail }))}
          />
        </>
      ) : null}

      {step === 4 ? (
        <>
          <OptionList<Objective>
            label="Objetivo"
            value={objective}
            onChange={setObjective}
            options={(Object.keys(OBJECTIVE) as Objective[]).map((k) => ({ value: k, label: OBJECTIVE[k].label, detail: OBJECTIVE[k].detail }))}
          />
          {objective && objective !== 'manter' ? (
            <>
              <Text variant="label" tone="secondary" style={{ marginTop: space[2] }}>
                Ritmo
              </Text>
              <OptionList<Pace>
                label="Ritmo"
                value={pace}
                onChange={setPace}
                options={(['devagar', 'moderado', 'rapido'] as Pace[]).map((p) => ({ value: p, label: PACE_LABEL[p], detail: paceWeekly(p) ?? undefined }))}
              />
              <Text variant="footnote" tone="tertiary">
                {objective === 'ganhar'
                  ? 'Devagar ganha menos gordura junto; rápido serve mais para quem está começando a treinar.'
                  : 'Mais rápido é mais difícil de manter e perde mais músculo; moderado costuma funcionar melhor.'}
              </Text>
            </>
          ) : null}
        </>
      ) : null}

      {step === 5 ? (
        <>
          <Lead>Quantas refeições você costuma fazer por dia? As metas e as sugestões se dividem entre elas.</Lead>
          <OptionList<MealCount>
            label="Refeições por dia"
            value={meals}
            onChange={setMeals}
            options={([3, 4, 5, 6] as MealCount[]).map((n) => ({ value: n, label: `${n} refeições`, detail: MEAL_TEMPLATES[n].map((m) => m.name).join(' · ') }))}
          />
          <Text variant="footnote" tone="tertiary">
            {initial.diary
              ? 'Seu diário já tem registros, então as refeições atuais continuam. Nomes e horários se ajustam em Perfil › Refeições e horários.'
              : 'Nomes e horários se ajustam depois em Perfil › Refeições e horários. Pode pular este passo.'}
          </Text>
        </>
      ) : null}

      {isLast && plan ? (
        <>
          <View style={[styles.result, { borderColor: c.line }]}>
            <Text variant="label" tone="secondary">
              Meta diária
            </Text>
            <Text variant="display" num style={{ marginTop: space[1] }}>
              {`${fmtKcal(plan.kcal)} kcal`}
            </Text>
            <View style={styles.macros}>
              <Macro label="Proteína" value={plan.protein} tone="protein" />
              <Macro label="Carboidrato" value={plan.carbs} tone="carbs" />
              <Macro label="Gordura" value={plan.fat} tone="fat" />
            </View>
          </View>

          <Text variant="label" tone="secondary">
            Como chegamos nisso
          </Text>
          <View style={{ gap: space[2] }}>
            <Line>{`Gasto em repouso: ${fmtKcal(plan.bmr)} kcal (fórmula de Mifflin-St Jeor, pelo seu peso, altura, idade e sexo).`}</Line>
            <Line>{`Com a sua rotina (${ACTIVITY[activity!].label.toLowerCase()}, × ${fmtNumber(ACTIVITY[activity!].factor, 3)}): ${fmtKcal(plan.tdee)} kcal por dia.`}</Line>
            <Line>
              {objective === 'manter'
                ? 'Objetivo manter o peso: a meta é o próprio gasto do dia.'
                : `${OBJECTIVE[objective!].label}, ritmo ${PACE_LABEL[pace].toLowerCase()}: ${plan.adjust > 0 ? '+' : '−'}${fmtNumber(Math.abs(plan.adjust) * 100, 0)}% sobre o gasto, ${signedKg(plan.weeklyKg)} por semana em média.`}
            </Line>
            <Line>{`Proteína: ${fmtNumber(plan.proteinPerKg, 1)} g por kg${plan.refWeightKg < (parseDecimal(weight) ?? 0) ? ` (sobre ${fmtNumber(plan.refWeightKg, 0)} kg)` : ''}. Gordura: cerca de 25% das calorias. Carboidrato: o restante.`}</Line>
            {plan.notes.map((n) => (
              <Line key={n} warn>
                {n}
              </Line>
            ))}
          </View>
          <Text variant="footnote" tone="tertiary">
            É uma estimativa para começar: acompanhe o peso por 2 a 4 semanas e ajuste. Não substitui a orientação de um nutricionista.
          </Text>
          <FormError message={error} />
        </>
      ) : null}

      {errorsNow.map((e) => (
        <FormError key={e} message={e} />
      ))}
    </FormScreen>
  );
}

function Macro({ label, value, tone }: { label: string; value: number; tone: 'protein' | 'carbs' | 'fat' }) {
  return (
    <View style={{ flex: 1 }}>
      <Text variant="headline" num>{`${fmtNumber(value, 0)} g`}</Text>
      <Text variant="footnote" tone={tone}>
        {label}
      </Text>
    </View>
  );
}

function Line({ children, warn }: { children: string; warn?: boolean }) {
  return (
    <Text variant="callout" tone={warn ? 'warning' : 'secondary'} num>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space[3] },
  result: { borderTopWidth: hairline, borderBottomWidth: hairline, paddingVertical: space[4] },
  macros: { flexDirection: 'row', marginTop: space[4], gap: space[3] },
});

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

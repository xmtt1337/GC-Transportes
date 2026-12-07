/**
 * Histórico: calendário com o progresso de cada dia, resumo do dia escolhido (com atalho
 * para o diário) e tendência de calorias, proteína e peso em 7, 30 ou 90 dias.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { daySummaries, listEntries, totalsOf } from '@/db/entries';
import { getGoals, getWeight, goalTimeline, goalsAt, listWeights } from '@/db/profile';
import { addDays, dateRange, diffDays, formatLong, parseISODate, relativeDayLabel, todayISO } from '@/lib/dates';
import { fmtGrams, fmtKcal, fmtNumber, plural } from '@/lib/format';
import { progress } from '@/lib/nutrition';
import { useQuery, useSelectedDate } from '@/state/data';
import { CalendarGrid } from '@/features/calendar/CalendarGrid';
import { useMonthMarks } from '@/features/calendar/CalendarSheet';
import { DailyBars, WeightLine, type BarDay } from '@/features/history/Charts';
import { mean } from '@/features/history/chartMath';
import { SectionLabel, TabHeader } from '@/ui/blocks';
import { Button, ProgressBar, Segmented } from '@/ui/controls';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, space } from '@/ui/theme';

type Period = '7' | '30' | '90';
/** dia "bateu a meta" de calorias: 95% ou mais */
const HIT = 0.95;

export default function HistoryScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const today = todayISO();
  const { setDate } = useSelectedDate();
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(() => {
    const d = parseISODate(today);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [period, setPeriod] = useState<Period>('7');
  const n = Number(period);
  const from = addDays(today, -(n - 1));

  const marks = useMonthMarks(month.y, month.m);
  const dayQ = useQuery(
    async (db) => {
      const [entries, goals, weight] = await Promise.all([listEntries(db, day), getGoals(db, day), getWeight(db, day)]);
      return { totals: totalsOf(entries), count: entries.length, goals, weight };
    },
    [day],
  );
  const trend = useQuery(
    async (db) => {
      const [days, timeline, weights] = await Promise.all([daySummaries(db, from, today), goalTimeline(db), listWeights(db, from, today)]);
      return { days, timeline, weights };
    },
    [from, today],
  );

  const series = useMemo(() => {
    if (!trend.data) return null;
    const byDate = new Map(trend.data.days.map((d) => [d.date, d]));
    const dates = dateRange(from, today);
    const kcal: BarDay[] = [];
    const protein: BarDay[] = [];
    for (const date of dates) {
      const s = byDate.get(date);
      const g = goalsAt(trend.data.timeline, date);
      kcal.push({ date, value: s ? s.kcal : null, goal: g.kcal });
      protein.push({ date, value: s ? s.protein : null, goal: g.protein });
    }
    const logged = trend.data.days;
    const hits = logged.filter((d) => d.kcal >= goalsAt(trend.data!.timeline, d.date).kcal * HIT).length;
    const span = Math.max(1, n - 1);
    const weights = trend.data.weights.map((w) => ({ date: w.date, kg: w.weightKg, t: diffDays(from, w.date) / span }));
    return {
      kcal,
      protein,
      weights,
      logged: logged.length,
      hits,
      avgKcal: mean(logged.map((d) => d.kcal)),
      avgProtein: mean(logged.map((d) => d.protein)),
    };
  }, [trend.data, from, today, n]);

  const openInDiary = () => {
    setDate(day);
    router.navigate('/');
  };

  const d = dayQ.data;
  const rel = relativeDayLabel(day);

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <TabHeader title="Histórico" />
      <ScrollView contentContainerStyle={{ paddingBottom: space[10] }}>
        <View style={styles.block}>
          <CalendarGrid
            year={month.y}
            month0={month.m}
            selected={day}
            marks={marks.data}
            maxDate={today}
            onSelect={setDay}
            onMonthChange={(y, m) => setMonth({ y, m })}
          />
        </View>

        {/* dia escolhido */}
        <View style={[styles.dayPanel, { borderColor: c.line }]}>
          <View style={styles.dayHead}>
            <View style={{ flex: 1 }}>
              <Text variant="headline">{['Hoje', 'Ontem'].includes(rel) ? rel : formatLong(day)}</Text>
              {['Hoje', 'Ontem'].includes(rel) ? (
                <Text variant="footnote" tone="secondary">
                  {formatLong(day)}
                </Text>
              ) : null}
            </View>
            <Button label="Abrir no diário" variant="ghost" size="sm" onPress={openInDiary} />
          </View>
          {d && d.count > 0 ? (
            <>
              <View style={styles.kcalLine}>
                <Text variant="title" num>
                  {fmtKcal(d.totals.kcal)}
                </Text>
                <Text variant="callout" tone="secondary" num>{` / ${fmtKcal(d.goals.kcal)} kcal`}</Text>
              </View>
              <ProgressBar value={progress(d.totals.kcal, d.goals.kcal)} style={{ marginTop: space[2] }} />
              <View style={styles.macroRow}>
                <MacroVsGoal label="Proteína" value={d.totals.protein} goal={d.goals.protein} color={c.protein} />
                <MacroVsGoal label="Carboidratos" value={d.totals.carbs} goal={d.goals.carbs} color={c.carbs} />
                <MacroVsGoal label="Gorduras" value={d.totals.fat} goal={d.goals.fat} color={c.fat} />
              </View>
              <Text variant="footnote" tone="tertiary" num style={{ marginTop: space[3] }}>
                {`${plural(d.count, 'registro', 'registros')}${d.weight ? ` · peso ${fmtNumber(d.weight.weightKg, 1, false)} kg` : ''}`}
              </Text>
            </>
          ) : (
            <Text variant="callout" tone="tertiary" style={{ marginTop: space[2] }}>
              {d?.weight ? `Nada registrado. Peso: ${fmtNumber(d.weight.weightKg, 1, false)} kg.` : 'Nada registrado neste dia.'}
            </Text>
          )}
        </View>

        {/* tendência */}
        <SectionLabel>Tendência</SectionLabel>
        <View style={styles.block}>
          <Segmented
            value={period}
            onChange={setPeriod}
            options={[
              { value: '7', label: '7 dias' },
              { value: '30', label: '30 dias' },
              { value: '90', label: '90 dias' },
            ]}
          />
          {series ? (
            <View style={[styles.stats, { borderColor: c.line }]}>
              <Stat label="Média de calorias" value={series.avgKcal != null ? `${fmtKcal(series.avgKcal)} kcal` : '—'} />
              <Stat label="Média de proteína" value={series.avgProtein != null ? `${fmtGrams(series.avgProtein)} g` : '—'} />
              <Stat label="Dias registrados" value={`${series.logged} de ${n}`} />
              <Stat label="Meta de calorias" value={series.logged ? `${series.hits} de ${series.logged} dias` : '—'} hint="95% ou mais" />
            </View>
          ) : null}
        </View>

        {series ? (
          <>
            <ChartBlock title="Calorias por dia">
              <DailyBars days={series.kcal} color={c.accent} unit="kcal" emptyLabel="Sem registros no período" />
            </ChartBlock>
            <ChartBlock title="Proteína por dia">
              <DailyBars days={series.protein} color={c.protein} unit="g" decimals={1} emptyLabel="Sem registros no período" />
            </ChartBlock>
            <ChartBlock
              title="Peso"
              right={
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/peso')}>
                  <Text variant="callout" tone="accent">
                    Registrar
                  </Text>
                </Pressable>
              }
            >
              {series.weights.length ? (
                <WeightLine points={series.weights} from={from} to={today} emptyLabel="Sem pesagens no período" />
              ) : (
                <Text variant="callout" tone="tertiary" style={{ paddingVertical: space[4] }}>
                  Nenhuma pesagem nos últimos {n} dias.
                </Text>
              )}
            </ChartBlock>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function MacroVsGoal({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="callout" num>
        {fmtGrams(value)}
        <Text variant="footnote" tone="tertiary" num>{` / ${fmtGrams(goal)} g`}</Text>
      </Text>
      <ProgressBar value={progress(value, goal)} color={color} height={3} style={{ marginTop: 4 }} />
    </View>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="bodyMedium" num>
        {value}
      </Text>
      {hint ? (
        <Text variant="caption" tone="tertiary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

function ChartBlock({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.chart, { borderTopColor: c.line }]}>
      <View style={styles.chartHead}>
        <Text variant="bodyMedium" style={{ flex: 1 }}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: gutter },
  dayPanel: { marginTop: space[4], paddingHorizontal: gutter, paddingVertical: space[4], borderTopWidth: hairline, borderBottomWidth: hairline },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  kcalLine: { flexDirection: 'row', alignItems: 'baseline', marginTop: space[3] },
  macroRow: { flexDirection: 'row', gap: space[4], marginTop: space[4] },
  stats: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space[4], borderTopWidth: hairline },
  stat: { width: '50%', paddingVertical: space[3], gap: 2 },
  chart: { marginTop: space[2], paddingHorizontal: gutter, paddingTop: space[4], paddingBottom: space[2], borderTopWidth: hairline },
  chartHead: { flexDirection: 'row', alignItems: 'center', marginBottom: space[1] },
});

export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { addDays, parseISODate, todayISO, toISODate } from '@/lib/dates';
import { daySummaries } from '@/db/entries';
import { goalTimeline, goalsAt } from '@/db/profile';
import { useQuery } from '@/state/data';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/controls';
import { gutter, space } from '@/ui/theme';
import { CalendarGrid, type DayMark } from './CalendarGrid';

/** Marcas de progresso de um mês (consumo / meta vigente em cada dia). */
export function useMonthMarks(year: number, month0: number) {
  const from = toISODate(new Date(year, month0, 1, 12));
  const to = addDays(toISODate(new Date(year, month0 + 1, 1, 12)), -1);
  return useQuery(
    async (db) => {
      const [days, timeline] = await Promise.all([daySummaries(db, from, to), goalTimeline(db)]);
      const m = new Map<string, DayMark>();
      for (const d of days) m.set(d.date, { progress: d.kcal / goalsAt(timeline, d.date).kcal });
      return m;
    },
    [from, to],
  );
}

export function CalendarSheet({
  visible,
  onClose,
  value,
  onSelect,
  title = 'Escolher dia',
}: {
  visible: boolean;
  onClose: () => void;
  value: string;
  onSelect: (d: string) => void;
  title?: string;
}) {
  const initial = useMemo(() => parseISODate(value), [value]);
  const [ym, setYm] = useState({ y: initial.getFullYear(), m: initial.getMonth() });
  useEffect(() => {
    if (visible) setYm({ y: initial.getFullYear(), m: initial.getMonth() });
  }, [visible, initial]);
  const marks = useMonthMarks(ym.y, ym.m);
  const today = todayISO();

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View style={{ paddingHorizontal: gutter - 4 }}>
        <CalendarGrid
          year={ym.y}
          month0={ym.m}
          selected={value}
          marks={marks.data}
          onSelect={(d) => {
            onSelect(d);
            onClose();
          }}
          onMonthChange={(y, m) => setYm({ y, m })}
        />
      </View>
      {value !== today ? (
        <View style={{ paddingHorizontal: gutter, marginTop: space[3] }}>
          <Button
            label="Ir para hoje"
            variant="secondary"
            onPress={() => {
              onSelect(today);
              onClose();
            }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

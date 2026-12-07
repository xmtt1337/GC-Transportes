/**
 * Grade do mês. Cada dia com registro mostra uma barrinha de progresso das calorias
 * em relação à meta daquele dia.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { WEEKDAY_INITIALS, monthGrid, monthLabel, todayISO } from '@/lib/dates';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/controls';
import { useColors } from '@/ui/ThemeProvider';
import { radius, space } from '@/ui/theme';
import { capitalize } from '@/lib/text';

export interface DayMark {
  /** consumo / meta de calorias (0..1+) */
  progress: number;
}

interface Props {
  year: number;
  month0: number;
  selected?: string | null;
  marks?: Map<string, DayMark>;
  onSelect: (date: string) => void;
  onMonthChange: (year: number, month0: number) => void;
  /** dias depois desta data ficam desabilitados */
  maxDate?: string;
}

export function CalendarGrid({ year, month0, selected, marks, onSelect, onMonthChange, maxDate }: Props) {
  const c = useColors();
  const today = todayISO();
  const weeks = monthGrid(year, month0);
  const shift = (delta: number) => {
    const d = new Date(year, month0 + delta, 1);
    onMonthChange(d.getFullYear(), d.getMonth());
  };

  return (
    <View>
      <View style={styles.header}>
        <Text variant="headline" style={{ flex: 1 }}>
          {capitalize(monthLabel(year, month0))}
        </Text>
        <IconButton icon="chevron-left" label="Mês anterior" onPress={() => shift(-1)} />
        <IconButton icon="chevron-right" label="Próximo mês" onPress={() => shift(1)} style={{ marginRight: -8 }} />
      </View>
      <View style={styles.row}>
        {WEEKDAY_INITIALS.map((d, i) => (
          <View key={i} style={styles.cell}>
            <Text variant="caption" tone="tertiary">
              {d}
            </Text>
          </View>
        ))}
      </View>
      {weeks.map((w, wi) => (
        <View key={wi} style={styles.row}>
          {w.map((d, di) => {
            if (!d) return <View key={di} style={styles.cell} />;
            const isSel = d === selected;
            const isToday = d === today;
            const mark = marks?.get(d);
            const disabled = maxDate ? d > maxDate : false;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={d}
                accessibilityState={{ selected: isSel, disabled }}
                disabled={disabled}
                onPress={() => onSelect(d)}
                style={({ pressed }) => [styles.cell, styles.day, isSel && { backgroundColor: c.accentSoft }, pressed && !isSel && { backgroundColor: c.raised }]}
              >
                <Text
                  variant={isToday || isSel ? 'calloutMedium' : 'callout'}
                  num
                  tone={isSel || isToday ? 'accent' : disabled ? 'tertiary' : 'primary'}
                >
                  {Number(d.slice(8))}
                </Text>
                <View style={[styles.track, { backgroundColor: mark ? c.line : 'transparent' }]}>
                  {mark ? (
                    <View
                      style={{
                        width: `${Math.min(1, mark.progress) * 100}%`,
                        height: '100%',
                        backgroundColor: mark.progress >= 0.9 ? c.accent : c.textTertiary,
                      }}
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: space[2] },
  row: { flexDirection: 'row' },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { borderRadius: radius.md, gap: 4 },
  track: { width: 16, height: 2, borderRadius: 1, overflow: 'hidden' },
});

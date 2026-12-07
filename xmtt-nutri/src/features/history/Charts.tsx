/**
 * Gráficos do histórico. Um gráfico = uma série (o título diz o que é), meta em linha
 * fina, eixo e grade discretos. Tocar numa coluna/ponto mostra o valor no topo.
 * Dia sem registro não vira zero: fica sem coluna.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Text as SvgText } from 'react-native-svg';
import { formatDayMonth, formatShort } from '@/lib/dates';
import { fmtNumber } from '@/lib/format';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/ThemeProvider';
import { font } from '@/ui/theme';
import { barWidth, columnPath, lineDomain, niceTicks } from './chartMath';

const AXIS_W = 40;
const TOP = 10;
const BOTTOM = 20;

export interface BarDay {
  date: string;
  value: number | null;
  goal: number | null;
}

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

export function DailyBars({
  days,
  color,
  unit,
  decimals = 0,
  height = 150,
  emptyLabel,
}: {
  days: BarDay[];
  color: string;
  unit: string;
  decimals?: number;
  height?: number;
  emptyLabel: string;
}) {
  const c = useColors();
  const [width, onLayout] = useWidth();
  const lastWithData = useMemo(() => {
    for (let i = days.length - 1; i >= 0; i--) if (days[i].value != null) return i;
    return -1;
  }, [days]);
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked != null && picked < days.length ? picked : lastWithData;

  const maxValue = Math.max(0, ...days.map((d) => d.value ?? 0), ...days.map((d) => (d.goal ?? 0) * 1.08));
  const ticks = niceTicks(maxValue || 1, 3);
  const yMax = ticks[ticks.length - 1];
  const plotW = Math.max(0, width - AXIS_W);
  const plotH = height - TOP - BOTTOM;
  const slot = days.length ? plotW / days.length : 0;
  const bw = barWidth(slot);
  const y = (v: number) => TOP + plotH * (1 - v / yMax);

  // meta em degraus (pode mudar no meio do período)
  const goalSegments: { x1: number; x2: number; y: number }[] = [];
  days.forEach((d, i) => {
    if (d.goal == null) return;
    const x1 = AXIS_W + i * slot;
    const last = goalSegments[goalSegments.length - 1];
    if (last && Math.abs(last.y - y(d.goal)) < 0.01 && Math.abs(last.x2 - x1) < 0.01) last.x2 = x1 + slot;
    else goalSegments.push({ x1, x2: x1 + slot, y: y(d.goal) });
  });

  const selDay = sel >= 0 ? days[sel] : null;
  const fmt = (v: number) => fmtNumber(v, decimals);
  const readout = selDay
    ? selDay.value == null
      ? `${formatShort(selDay.date)} · sem registro`
      : `${formatShort(selDay.date)} · ${fmt(selDay.value)} ${unit}${selDay.goal ? ` · ${fmtNumber((selDay.value / selDay.goal) * 100, 0)}% da meta` : ''}`
    : emptyLabel;
  const labelIdx = days.length > 1 ? [0, Math.floor((days.length - 1) / 2), days.length - 1] : [0];

  return (
    <View>
      <Text variant="footnote" tone={selDay?.value != null ? 'primary' : 'tertiary'} num style={styles.readout} numberOfLines={1}>
        {readout}
      </Text>
      <View onLayout={onLayout} style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {ticks.map((t) => (
              <Line key={`g${t}`} x1={AXIS_W} x2={width} y1={y(t)} y2={y(t)} stroke={c.line} strokeWidth={1} />
            ))}
            {ticks.map((t) => (
              <SvgText key={`t${t}`} x={AXIS_W - 6} y={y(t) + 4} fontSize={10.5} fontFamily={font.regular} fill={c.textTertiary} textAnchor="end">
                {fmtNumber(t, 0)}
              </SvgText>
            ))}
            {days.map((d, i) => {
              if (d.value == null || d.value <= 0) return null;
              const x = AXIS_W + i * slot + (slot - bw) / 2;
              return (
                <Path
                  key={d.date}
                  d={columnPath(x, bw, y(Math.min(d.value, yMax)), y(0))}
                  fill={color}
                  opacity={sel === i || sel < 0 ? 1 : 0.55}
                />
              );
            })}
            {goalSegments.map((s, i) => (
              <Line key={`m${i}`} x1={s.x1} x2={s.x2} y1={s.y} y2={s.y} stroke={c.textSecondary} strokeWidth={1} />
            ))}
            {goalSegments.length ? (
              <SvgText
                x={width}
                y={goalSegments[goalSegments.length - 1].y - 5}
                fontSize={10.5}
                fontFamily={font.medium}
                fill={c.textSecondary}
                textAnchor="end"
              >
                {`meta ${fmt(days[days.length - 1].goal ?? 0)}`}
              </SvgText>
            ) : null}
            {labelIdx.map((i, k) => (
              <SvgText
                key={`x${i}`}
                x={AXIS_W + i * slot + slot / 2}
                y={height - 4}
                fontSize={10.5}
                fontFamily={font.regular}
                fill={c.textTertiary}
                textAnchor={k === 0 && labelIdx.length > 1 ? 'start' : k === labelIdx.length - 1 && labelIdx.length > 1 ? 'end' : 'middle'}
              >
                {formatDayMonth(days[i].date)}
              </SvgText>
            ))}
          </Svg>
        ) : null}
        {/* alvos de toque: a coluna inteira do dia, maior que a barra */}
        <View style={[StyleSheet.absoluteFill, { left: AXIS_W, flexDirection: 'row' }]}>
          {days.map((d, i) => (
            <Pressable
              key={d.date}
              accessibilityRole="button"
              accessibilityLabel={d.value == null ? `${formatShort(d.date)}: sem registro` : `${formatShort(d.date)}: ${fmt(d.value)} ${unit}`}
              onPress={() => setPicked(i)}
              style={{ flex: 1 }}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

export interface WeightPoint {
  date: string;
  kg: number;
  /** posição no período (0..1) */
  t: number;
}

export function WeightLine({ points, height = 150, emptyLabel }: { points: WeightPoint[]; height?: number; emptyLabel: string }) {
  const c = useColors();
  const [width, onLayout] = useWidth();
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked != null && picked < points.length ? picked : points.length - 1;
  const dom = lineDomain(points.map((p) => p.kg));
  const plotW = Math.max(0, width - AXIS_W - 8);
  const plotH = height - TOP - BOTTOM;
  const x = (t: number) => AXIS_W + 4 + plotW * t;
  const y = (v: number) => TOP + plotH * (1 - (v - dom.min) / (dom.max - dom.min || 1));
  const selP = sel >= 0 ? points[sel] : null;
  const first = points[0];
  const readout = selP
    ? `${formatShort(selP.date)} · ${fmtNumber(selP.kg, 1)} kg${first && selP !== first ? ` · ${selP.kg - first.kg >= 0 ? '+' : '−'}${fmtNumber(Math.abs(selP.kg - first.kg), 1)} kg no período` : ''}`
    : emptyLabel;

  const onPress = (lx: number) => {
    if (!points.length) return;
    let best = 0;
    let bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(x(p.t) - lx);
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    });
    setPicked(best);
  };

  return (
    <View>
      <Text variant="footnote" tone={selP ? 'primary' : 'tertiary'} num style={styles.readout} numberOfLines={1}>
        {readout}
      </Text>
      <Pressable onLayout={onLayout} onPress={(e) => onPress(e.nativeEvent.locationX)} style={{ height }} accessibilityLabel="Gráfico de peso. Toque para ver um registro">
        {width > 0 && points.length ? (
          <Svg width={width} height={height} pointerEvents="none">
            {dom.ticks.map((t) => (
              <Line key={`g${t}`} x1={AXIS_W} x2={width} y1={y(t)} y2={y(t)} stroke={c.line} strokeWidth={1} />
            ))}
            {dom.ticks.map((t) => (
              <SvgText key={`t${t}`} x={AXIS_W - 6} y={y(t) + 4} fontSize={10.5} fontFamily={font.regular} fill={c.textTertiary} textAnchor="end">
                {fmtNumber(t, Number.isInteger(t) ? 0 : 1)}
              </SvgText>
            ))}
            {points.length > 1 ? (
              <Polyline
                points={points.map((p) => `${x(p.t)},${y(p.kg)}`).join(' ')}
                fill="none"
                stroke={c.text}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
            {selP ? <Circle cx={x(selP.t)} cy={y(selP.kg)} r={6} fill={c.surface} /> : null}
            {selP ? <Circle cx={x(selP.t)} cy={y(selP.kg)} r={4} fill={c.text} /> : null}
            <SvgText x={AXIS_W} y={height - 4} fontSize={10.5} fontFamily={font.regular} fill={c.textTertiary} textAnchor="start">
              {formatDayMonth(points[0].date)}
            </SvgText>
            {points.length > 1 ? (
              <SvgText x={width} y={height - 4} fontSize={10.5} fontFamily={font.regular} fill={c.textTertiary} textAnchor="end">
                {formatDayMonth(points[points.length - 1].date)}
              </SvgText>
            ) : null}
          </Svg>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { marginBottom: 6 },
});

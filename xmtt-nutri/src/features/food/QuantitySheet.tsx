/**
 * Painel de quantidade: o usuário digita (ou toca num atalho) e vê calorias e macros
 * recalculados na hora. Serve para adicionar e para editar um registro.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View , type TextInputInstance } from 'react-native';
import { portionNutrients } from '@/lib/nutrition';
import { fmtKcal, fmtNumber, fmtPrecise, parseDecimal, toInputText } from '@/lib/format';
import type { Meal, Nutrients, RefUnit, Source } from '@/lib/types';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Button, Chip, Divider, Field, IconButton, Segmented } from '@/ui/controls';
import { FoodIcon } from '@/ui/blocks';
import { Icon } from '@/ui/Icon';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, space } from '@/ui/theme';
import { basisLabel, pluralize, sourceLabel, toMeal } from './labels';

export interface FoodLike extends Nutrients {
  name: string;
  brand: string | null;
  icon: string;
  imageUrl?: string | null;
  refAmount: number;
  refUnit: RefUnit;
  measureLabel: string | null;
  measureAmount: number | null;
  source: Source;
  sourceRef: string | null;
  isEstimate: boolean;
  oilOption: boolean;
}

export interface QuantityValue {
  quantity: number;
  measureCount: number | null;
  oilG: number | null;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  food: FoodLike | null;
  mode: 'add' | 'edit';
  /** destino, para o texto do botão ("Adicionar ao Almoço") */
  targetLabel?: string;
  initial?: Partial<QuantityValue> | null;
  lastUsed?: QuantityValue | null;
  onConfirm: (v: QuantityValue) => Promise<void> | void;
  onDelete?: () => void;
  meals?: Meal[];
  mealId?: number;
  onMealChange?: (id: number) => void;
  favorite?: { value: boolean; onToggle: () => void };
}

const GRAM_PRESETS = [50, 100, 150, 200, 300];
const UNIT_PRESETS = [0.5, 1, 2, 3];
const MEASURE_PRESETS = [1, 2, 3, 4];
const OIL_PRESETS = [2, 5, 10];

export function QuantitySheet(props: Props) {
  const { visible, onClose, food, mode, targetLabel, initial, lastUsed, onConfirm, onDelete, meals, mealId, onMealChange, favorite } = props;
  const c = useColors();
  const inputRef = useRef<TextInputInstance>(null);
  const hasMeasure = !!(food?.measureLabel && food.measureAmount && food.refUnit !== 'un');
  const [useMeasure, setUseMeasure] = useState(false);
  const [text, setText] = useState('');
  const [oilText, setOilText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // estado inicial a cada abertura
  useEffect(() => {
    if (!visible || !food) return;
    const start = initial?.quantity != null ? initial : lastUsed ?? null;
    const measure = hasMeasure && (start ? start.measureCount != null : true);
    setUseMeasure(measure);
    if (measure) setText(toInputText(start?.measureCount ?? 1));
    else if (start?.quantity != null) setText(toInputText(start.quantity));
    else setText(food.refUnit === 'un' ? '1' : '100');
    setOilText(start?.oilG ? toInputText(start.oilG) : '');
    setError(null);
    setBusy(false);
    const t = setTimeout(() => inputRef.current?.focus(), 260);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, food]);

  const typed = parseDecimal(text);
  const oil = food?.oilOption ? parseDecimal(oilText) : null;
  const quantity = typed == null ? null : useMeasure && food?.measureAmount ? typed * food.measureAmount : typed;
  const valid = quantity != null && quantity > 0 && (oil == null || oil >= 0);

  const total = useMemo(() => {
    if (!food || quantity == null || !(quantity > 0)) return null;
    return portionNutrients(food, food.refAmount, quantity, oil);
  }, [food, quantity, oil]);

  if (!food) return null;

  const unitText = useMeasure ? pluralize(food.measureLabel!, typed ?? 2) : food.refUnit;
  const switchMode = (measure: boolean) => {
    if (measure === useMeasure || !food.measureAmount) return;
    if (typed != null && typed > 0) {
      setText(toInputText(measure ? typed / food.measureAmount : typed * food.measureAmount));
    }
    setUseMeasure(measure);
  };

  const presets: { label: string; value: number; recent?: boolean }[] = [];
  if (useMeasure) {
    for (const n of MEASURE_PRESETS) presets.push({ label: `${fmtNumber(n)} ${pluralize(food.measureLabel!, n)}`, value: n });
  } else if (food.refUnit === 'un') {
    for (const n of UNIT_PRESETS) presets.push({ label: `${fmtNumber(n, 1)} un`, value: n });
  } else {
    if (lastUsed && lastUsed.measureCount == null && !GRAM_PRESETS.includes(lastUsed.quantity)) {
      presets.push({ label: `${fmtNumber(lastUsed.quantity, 1)} ${food.refUnit}`, value: lastUsed.quantity, recent: true });
    }
    for (const n of GRAM_PRESETS) presets.push({ label: `${n} ${food.refUnit}`, value: n });
  }

  const confirm = async () => {
    if (!valid || quantity == null) {
      setError('Informe uma quantidade maior que zero.');
      return;
    }
    setBusy(true);
    try {
      await onConfirm({ quantity, measureCount: useMeasure ? typed : null, oilG: oil && oil > 0 ? oil : null });
    } catch (e: any) {
      setError(e?.message ?? 'Não foi possível salvar.');
      setBusy(false);
    }
  };

  const confirmLabel = mode === 'edit' ? 'Salvar' : targetLabel ? `Adicionar ${toMeal(targetLabel)}` : 'Adicionar';

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 640 }} bounces={false}>
        {/* Alimento */}
        <View style={styles.head}>
          <FoodIcon icon={food.icon} imageUrl={food.imageUrl} size={40} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="headline" numberOfLines={2}>
              {food.name}
            </Text>
            <Text variant="footnote" tone="secondary" numberOfLines={1} style={{ marginTop: 2 }}>
              {[food.brand, `${fmtKcal(food.kcal)} kcal ${basisLabel(food)}`].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {favorite ? (
            <IconButton
              icon="star"
              label={favorite.value ? 'Remover dos favoritos' : 'Favoritar'}
              color={favorite.value ? c.accent : c.textTertiary}
              filled={favorite.value}
              onPress={favorite.onToggle}
              style={{ marginRight: -8 }}
            />
          ) : null}
        </View>

        <View style={styles.sourceRow}>
          {food.isEstimate ? <Icon name="warning" size={14} color={c.warning} /> : null}
          <Text variant="footnote" tone={food.isEstimate ? 'warning' : 'tertiary'} style={{ flex: 1 }} numberOfLines={3}>
            {sourceLabel(food.source)}
            {food.sourceRef ? ` · ${food.sourceRef}` : ''}
          </Text>
        </View>

        {/* Quantidade */}
        <View style={styles.section}>
          <View style={styles.qtyRow}>
            <Field
              ref={inputRef}
              large
              value={text}
              onChangeText={(t) => {
                setText(t.replace(/[^\d.,]/g, ''));
                setError(null);
              }}
              keyboardType="decimal-pad"
              inputMode="decimal"
              selectTextOnFocus
              returnKeyType="done"
              onSubmitEditing={confirm}
              suffix={unitText}
              accessibilityLabel="Quantidade"
              containerStyle={{ flex: 1 }}
              error={error}
            />
            {hasMeasure ? (
              <Segmented
                style={{ width: 132, alignSelf: 'flex-start', marginTop: 10 }}
                options={[
                  { value: 'ref', label: food.refUnit },
                  { value: 'measure', label: food.measureLabel! },
                ]}
                value={useMeasure ? 'measure' : 'ref'}
                onChange={(v) => switchMode(v === 'measure')}
              />
            ) : null}
          </View>
          {useMeasure && quantity != null ? (
            <Text variant="footnote" tone="tertiary" num style={{ marginTop: 6 }}>
              {`= ${fmtNumber(quantity, 1)} ${food.refUnit} (1 ${food.measureLabel} = ${fmtNumber(food.measureAmount!, 1)} ${food.refUnit})`}
            </Text>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
            {presets.map((p) => (
              <Chip
                key={p.label}
                label={p.label}
                icon={p.recent ? 'history' : undefined}
                selected={typed === p.value}
                onPress={() => {
                  setText(toInputText(p.value));
                  setError(null);
                }}
              />
            ))}
          </ScrollView>
        </View>

        {/* Óleo do preparo */}
        {food.oilOption ? (
          <View style={styles.section}>
            <Text variant="caption" tone="secondary" style={{ marginBottom: 6 }}>
              Óleo do preparo (opcional)
            </Text>
            <View style={styles.oilRow}>
              <Field
                value={oilText}
                onChangeText={(t) => setOilText(t.replace(/[^\d.,]/g, ''))}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0"
                suffix="g"
                accessibilityLabel="Óleo do preparo em gramas"
                containerStyle={{ width: 108 }}
              />
              {OIL_PRESETS.map((g) => (
                <Chip key={g} label={`${g} g`} selected={oil === g} onPress={() => setOilText(String(g))} />
              ))}
            </View>
            <Text variant="footnote" tone="tertiary" style={{ marginTop: 6 }}>
              Só entra no cálculo se você informar. 1 g de óleo = 8,84 kcal.
            </Text>
          </View>
        ) : null}

        {/* Mover de refeição */}
        {mode === 'edit' && meals && onMealChange ? (
          <View style={styles.section}>
            <Text variant="caption" tone="secondary" style={{ marginBottom: 6 }}>
              Refeição
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
              {meals.map((m) => (
                <Chip key={m.id} label={m.name} selected={m.id === mealId} onPress={() => onMealChange(m.id)} />
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Resultado */}
        <Divider style={{ marginTop: space[5] }} />
        <View style={styles.result}>
          <View>
            <Text variant="title" num>
              {total ? fmtKcal(total.kcal) : '—'}
              <Text variant="callout" tone="secondary">
                {' '}
                kcal
              </Text>
            </Text>
          </View>
          <View style={styles.macros}>
            <Macro label="P" value={total?.protein} color={c.protein} />
            <Macro label="C" value={total?.carbs} color={c.carbs} />
            <Macro label="G" value={total?.fat} color={c.fat} />
          </View>
        </View>
        <Divider />
      </ScrollView>

      <View style={styles.footer}>
        {mode === 'edit' && onDelete ? <Button label="Remover" variant="danger" onPress={onDelete} /> : null}
        <Button label={confirmLabel} onPress={confirm} loading={busy} disabled={!valid} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}

function Macro({ label, value, color }: { label: string; value: number | null | undefined; color: string }) {
  return (
    <View style={styles.macro}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text variant="callout" tone="secondary">
        {label}
      </Text>
      <Text variant="calloutMedium" num>
        {value == null ? '—' : `${fmtPrecise(value)} g`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: gutter, paddingTop: space[1] },
  sourceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: gutter, marginTop: space[3] },
  section: { paddingHorizontal: gutter, marginTop: space[5] },
  qtyRow: { flexDirection: 'row', gap: space[3] },
  chips: { gap: space[2], marginTop: space[3], paddingRight: gutter },
  oilRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingVertical: space[4],
    gap: space[3],
  },
  macros: { flexDirection: 'row', gap: space[4], flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  macro: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 1 },
  footer: { flexDirection: 'row', gap: space[3], paddingHorizontal: gutter, paddingTop: space[4] },
});

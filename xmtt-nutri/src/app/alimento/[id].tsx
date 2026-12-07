/**
 * Cadastro e edição de alimento. `id = novo` cria; com `data` e `refeicao` o botão
 * vira "Salvar e adicionar" e abre a quantidade logo em seguida.
 * Parâmetros opcionais: nome, codigo (barras), rascunho (FoodInput em JSON, ex.: Open Food Facts incompleto).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/state/nav';
import { addEntry } from '@/db/entries';
import { archiveFood, getFood, insertFood, restoreFood, setFavorite, updateFood } from '@/db/foods';
import { listMeals } from '@/db/meals';
import { categoryLabel, suggestIcon } from '@/lib/categories';
import { fmtGrams, fmtKcal, fmtNumber } from '@/lib/format';
import { portionNutrients } from '@/lib/nutrition';
import type { Food, FoodInput, Source } from '@/lib/types';
import { useData, useMutation, useQuery } from '@/state/data';
import { buildFood, emptyForm, formFromFood, kcalSuggestion, per100Preview, type FoodFormState } from '@/features/food/formModel';
import { CategoryPickerSheet, IconPickerSheet } from '@/features/food/pickers';
import { QuantitySheet, type QuantityValue } from '@/features/food/QuantitySheet';
import { StackHeader, SectionLabel, ListRow, FoodIcon, LoadingState, EmptyState } from '@/ui/blocks';
import { Button, CheckRow, Chip, Field, IconButton, Segmented } from '@/ui/controls';
import { ConfirmSheet } from '@/ui/dialogs';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, hairline, radius, space } from '@/ui/theme';

const SOURCES: { value: Source; label: string }[] = [
  { value: 'label', label: 'Rótulo' },
  { value: 'taco', label: 'TACO' },
  { value: 'tbca', label: 'TBCA' },
  { value: 'off', label: 'Open Food Facts' },
  { value: 'manual', label: 'Outra' },
];

const NUTRIENT_ROWS = [
  { key: 'kcal', label: 'Energia', unit: 'kcal' },
  { key: 'protein', label: 'Proteína', unit: 'g' },
  { key: 'carbs', label: 'Carboidratos', unit: 'g' },
  { key: 'fat', label: 'Gorduras totais', unit: 'g' },
  { key: 'fiber', label: 'Fibra', unit: 'g', optional: true },
] as const;

function parseDraft(text: string | undefined): FoodInput | null {
  if (!text) return null;
  try {
    const d = JSON.parse(text);
    return d && typeof d === 'object' && typeof d.name === 'string' ? (d as FoodInput) : null;
  } catch {
    return null;
  }
}

export default function FoodFormScreen() {
  const params = useLocalSearchParams<{ id: string; nome?: string; codigo?: string; rascunho?: string; data?: string; refeicao?: string }>();
  const isNew = params.id === 'novo';
  const foodId = isNew ? null : Number(params.id);
  const addTarget = params.data && params.refeicao ? { date: params.data, mealId: Number(params.refeicao) } : null;

  const c = useColors();
  const insets = useSafeAreaInsets();
  const { db } = useData();
  const mutate = useMutation();
  const toast = useToast();

  const existing = useQuery((db) => (foodId ? getFood(db, foodId) : Promise.resolve(null)), [foodId]);
  const meals = useQuery((db) => listMeals(db), []);

  const [form, setForm] = useState<FoodFormState | null>(() => {
    if (!isNew) return null;
    const draft = parseDraft(params.rascunho);
    if (draft) return formFromFood(draft);
    return emptyForm(params.nome ?? '', params.codigo ?? '');
  });
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [iconSheet, setIconSheet] = useState(false);
  const [catSheet, setCatSheet] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [created, setCreated] = useState<Food | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!isNew && existing.data && !form) setForm(formFromFood(existing.data));
  }, [existing.data, form, isNew]);

  const result = useMemo(() => (form ? buildFood(form) : null), [form]);
  const suggestion = form ? kcalSuggestion(form) : null;
  const preview = form ? per100Preview(form) : null;

  if (!isNew && !existing.loading && !existing.data) {
    return (
      <View style={[styles.fill, { paddingTop: insets.top }]}>
        <StackHeader title="Alimento" />
        <EmptyState icon="alert" title="Alimento não encontrado" message="Ele pode ter sido apagado por uma restauração de backup." />
      </View>
    );
  }
  if (!form || !result) {
    return (
      <View style={[styles.fill, { paddingTop: insets.top }]}>
        <StackHeader title="Alimento" />
        <LoadingState />
      </View>
    );
  }

  const set = <K extends keyof FoodFormState>(k: K, v: FoodFormState[K]) =>
    setForm((f) => {
      if (!f) return f;
      const next = { ...f, [k]: v };
      if ((k === 'name' || k === 'category') && !f.iconTouched) next.icon = suggestIcon(next.name, next.category);
      return next;
    });

  const err = (k: keyof FoodFormState) => (showErrors ? result.errors[k] ?? null : null);
  const refUnitLabel = form.basis === '100ml' || (form.basis === 'portion' && form.portionUnit === 'ml') ? 'ml' : 'g';
  const targetMeal = addTarget ? meals.data?.find((m) => m.id === addTarget.mealId) : undefined;

  const save = async () => {
    setShowErrors(true);
    if (!result.input) {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    const input = result.input;
    setBusy(true);
    try {
      if (foodId) {
        await mutate((db) => updateFood(db, foodId, input));
        toast({ message: 'Alimento atualizado. Registros antigos mantêm os valores da época.' });
        goBack();
      } else {
        const id = await mutate((db) => insertFood(db, input));
        const food = await getFood(db, id);
        if (addTarget && food) setCreated(food);
        else {
          toast({ message: `${input.name} cadastrado` });
          goBack();
        }
      }
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : 'Não foi possível salvar.' });
    } finally {
      setBusy(false);
    }
  };

  const addCreated = async (v: QuantityValue) => {
    if (!created || !addTarget) return;
    await mutate((db) => addEntry(db, { date: addTarget.date, mealId: addTarget.mealId, food: created, ...v }));
    const kcal = portionNutrients(created, created.refAmount, v.quantity, created.oilOption ? v.oilG : null).kcal;
    toast({ message: `${created.name} · ${fmtKcal(kcal)} kcal em ${targetMeal?.name ?? 'refeição'}` });
    setCreated(null);
    goBack();
  };

  const archive = async () => {
    if (!foodId) return;
    const name = form.name;
    await mutate((db) => archiveFood(db, foodId));
    toast({ message: `${name} arquivado`, action: { label: 'Desfazer', onPress: () => mutate((db) => restoreFood(db, foodId)) } });
    goBack();
  };

  const favorite = existing.data?.isFavorite ?? false;

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <StackHeader
        title={isNew ? 'Novo alimento' : 'Editar alimento'}
        subtitle={isNew && targetMeal ? `Para ${targetMeal.name}` : undefined}
        right={
          foodId ? (
            <IconButton
              icon="star"
              label={favorite ? 'Remover dos favoritos' : 'Favoritar'}
              tone={favorite ? 'accent' : 'default'}
              filled={favorite}
              onPress={() => mutate((db) => setFavorite(db, foodId, !favorite))}
            />
          ) : undefined
        }
      />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space[8] }}>
          {/* identificação */}
          <View style={styles.block}>
            <View style={styles.nameRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Trocar ícone"
                onPress={() => setIconSheet(true)}
                style={({ pressed }) => [pressed && { opacity: 0.7 }]}
              >
                <FoodIcon icon={form.icon} imageUrl={form.imageUrl} size={48} />
                <View style={[styles.iconEdit, { backgroundColor: c.raised2, borderColor: c.bg }]}>
                  <Icon name="pencil" size={10} color={c.textSecondary} />
                </View>
              </Pressable>
              <Field
                containerStyle={{ flex: 1 }}
                placeholder="Nome do alimento"
                value={form.name}
                onChangeText={(t) => set('name', t)}
                autoCapitalize="sentences"
                autoFocus={isNew && !form.name}
                error={err('name')}
                accessibilityLabel="Nome"
              />
            </View>
            <Field
              containerStyle={{ marginTop: space[3] }}
              placeholder="Marca (opcional)"
              value={form.brand}
              onChangeText={(t) => set('brand', t)}
              accessibilityLabel="Marca"
            />
          </View>
          <ListRow
            title="Categoria"
            trailing={
              <Text variant="callout" tone="secondary">
                {categoryLabel(form.category)}
              </Text>
            }
            chevron
            onPress={() => setCatSheet(true)}
          />

          {/* valores */}
          <SectionLabel>Valores nutricionais</SectionLabel>
          <View style={styles.block}>
            <Segmented
              value={form.basis}
              onChange={(v) => set('basis', v)}
              options={[
                { value: '100g', label: '100 g' },
                { value: '100ml', label: '100 ml' },
                { value: 'portion', label: 'Porção' },
                { value: 'unit', label: 'Unidade' },
              ]}
            />
            {form.basis === 'portion' ? (
              <View style={styles.portionRow}>
                <Field
                  containerStyle={{ flex: 1 }}
                  label="Tamanho da porção da embalagem"
                  placeholder="ex.: 30"
                  keyboardType="decimal-pad"
                  value={form.portionAmount}
                  onChangeText={(t) => set('portionAmount', t)}
                  error={err('portionAmount')}
                />
                <Segmented
                  size="sm"
                  style={{ width: 96, marginTop: 20 }}
                  value={form.portionUnit}
                  onChange={(v) => set('portionUnit', v)}
                  options={[
                    { value: 'g', label: 'g' },
                    { value: 'ml', label: 'ml' },
                  ]}
                />
              </View>
            ) : null}
            <Text variant="footnote" tone="tertiary" style={{ marginTop: space[3] }}>
              {form.basis === 'unit'
                ? 'Valores de 1 unidade. Em branco fica desconhecido, não zero.'
                : form.basis === 'portion'
                  ? 'Copie a coluna da porção do rótulo. Em branco fica desconhecido, não zero.'
                  : `Valores de 100 ${refUnitLabel}. Em branco fica desconhecido, não zero.`}
            </Text>
          </View>

          <View style={[styles.table, { borderColor: c.line }]}>
            {NUTRIENT_ROWS.map((r, i) => (
              <View key={r.key} style={[styles.nutRow, i > 0 && { borderTopWidth: hairline, borderTopColor: c.line }]}>
                <View style={{ flex: 1 }}>
                  <Text variant="body">{r.label}</Text>
                  {'optional' in r ? (
                    <Text variant="caption" tone="tertiary">
                      opcional
                    </Text>
                  ) : null}
                  {err(r.key) ? (
                    <Text variant="footnote" tone="danger">
                      {err(r.key)}
                    </Text>
                  ) : null}
                </View>
                <Field
                  containerStyle={{ width: 132 }}
                  keyboardType="decimal-pad"
                  placeholder="—"
                  value={form[r.key]}
                  onChangeText={(t) => set(r.key, t)}
                  suffix={r.unit}
                  style={{ textAlign: 'right' }}
                  accessibilityLabel={`${r.label} em ${r.unit}`}
                />
              </View>
            ))}
          </View>

          {suggestion != null ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setForm((f) => (f ? { ...f, kcal: fmtNumber(suggestion, 0).replace(/\./g, ''), isEstimate: true } : f))}
              style={({ pressed }) => [styles.inlineAction, pressed && { opacity: 0.6 }]}
            >
              <Text variant="callout" tone="accent">{`Calcular energia pelos macros (≈ ${fmtKcal(suggestion)} kcal)`}</Text>
            </Pressable>
          ) : null}

          {preview && preview.kcal != null ? (
            <Text variant="footnote" tone="secondary" num style={styles.note}>
              {`Em 100 ${form.portionUnit}: ${fmtKcal(preview.kcal)} kcal · P ${fmtGrams(preview.protein)} · C ${fmtGrams(preview.carbs)} · G ${fmtGrams(preview.fat)}`}
            </Text>
          ) : null}

          {result.warnings.length ? (
            <View style={[styles.warnBox, { borderColor: c.warning }]}>
              <Icon name="warning" size={16} color={c.warning} />
              <View style={{ flex: 1, gap: 2 }}>
                {result.warnings.map((w) => (
                  <Text key={w} variant="footnote" tone="warning">
                    {w}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}

          {/* medida caseira */}
          {form.basis !== 'unit' ? (
            <>
              <SectionLabel>Medida caseira</SectionLabel>
              <View style={styles.block}>
                <View style={styles.measureRow}>
                  <Field
                    containerStyle={{ flex: 1 }}
                    placeholder="fatia, colher, unidade"
                    value={form.measureLabel}
                    onChangeText={(t) => set('measureLabel', t)}
                    error={err('measureLabel')}
                    accessibilityLabel="Nome da medida caseira"
                  />
                  <Field
                    containerStyle={{ width: 120 }}
                    placeholder="peso"
                    keyboardType="decimal-pad"
                    value={form.measureAmount}
                    onChangeText={(t) => set('measureAmount', t)}
                    suffix={refUnitLabel}
                    error={err('measureAmount')}
                    accessibilityLabel={`Peso da medida em ${refUnitLabel}`}
                    style={{ textAlign: 'right' }}
                  />
                </View>
                <Text variant="footnote" tone="tertiary" style={{ marginTop: space[2] }}>
                  Opcional. Permite registrar como “2 fatias” em vez de gramas.
                </Text>
              </View>
            </>
          ) : null}

          {/* preparo e origem */}
          <SectionLabel>Preparo e origem</SectionLabel>
          <View style={styles.block}>
            <CheckRow
              label="Pode levar óleo no preparo"
              hint="Ao registrar, você informa os gramas de óleo. Sem informar, nada é somado."
              value={form.oilOption}
              onChange={(v) => set('oilOption', v)}
            />
            <CheckRow
              label="Valores estimados"
              hint="Marque quando não vierem do rótulo ou de uma tabela oficial."
              value={form.isEstimate}
              onChange={(v) => set('isEstimate', v)}
            />
            <Text variant="caption" tone="secondary" style={{ marginTop: space[4], marginBottom: space[2] }}>
              Origem dos valores
            </Text>
            <View style={styles.chips}>
              {SOURCES.map((s) => (
                <Chip key={s.value} label={s.label} selected={form.source === s.value} onPress={() => set('source', s.value)} />
              ))}
            </View>
            <Field
              containerStyle={{ marginTop: space[3] }}
              placeholder="Referência (opcional): tabela, data, observação"
              value={form.sourceRef}
              onChangeText={(t) => set('sourceRef', t)}
              accessibilityLabel="Referência da origem"
              multiline
            />
            <Field
              containerStyle={{ marginTop: space[3] }}
              label="Código de barras"
              placeholder="opcional"
              keyboardType="number-pad"
              value={form.barcode}
              onChangeText={(t) => set('barcode', t)}
              error={err('barcode')}
            />
          </View>

          {foodId ? (
            <>
              <Text variant="footnote" tone="tertiary" style={[styles.note, { marginTop: space[6] }]}>
                Alterar este cadastro não muda o que já foi registrado no diário.
              </Text>
              <ListRow
                title="Arquivar alimento"
                titleTone="danger"
                subtitle="Some das buscas. O histórico continua igual."
                leading={<Icon name="trash" size={18} color={c.danger} />}
                onPress={() => setConfirmArchive(true)}
              />
            </>
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, space[3]) }]}>
          {showErrors && !result.input ? (
            <Text variant="footnote" tone="danger" style={{ marginBottom: space[2] }}>
              Corrija os campos marcados.
            </Text>
          ) : null}
          <Button label={isNew && addTarget ? 'Salvar e adicionar' : 'Salvar'} onPress={save} loading={busy} full />
        </View>
      </KeyboardAvoidingView>

      <IconPickerSheet
        visible={iconSheet}
        onClose={() => setIconSheet(false)}
        value={form.icon}
        onPick={(icon) => setForm((f) => (f ? { ...f, icon, iconTouched: true } : f))}
      />
      <CategoryPickerSheet visible={catSheet} onClose={() => setCatSheet(false)} value={form.category} onPick={(k) => set('category', k)} />
      <ConfirmSheet
        visible={confirmArchive}
        onClose={() => setConfirmArchive(false)}
        title={`Arquivar ${form.name}?`}
        message="O alimento sai das buscas e listas. Tudo o que já foi registrado no diário continua igual."
        confirmLabel="Arquivar"
        danger
        onConfirm={archive}
      />
      <QuantitySheet
        visible={!!created}
        onClose={() => {
          setCreated(null);
          goBack();
        }}
        food={created}
        mode="add"
        targetLabel={targetMeal?.name}
        onConfirm={addCreated}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: gutter },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: space[2] },
  iconEdit: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], marginTop: space[4] },
  table: { marginTop: space[3], borderTopWidth: hairline, borderBottomWidth: hairline },
  nutRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: gutter, paddingVertical: space[2], minHeight: 60 },
  inlineAction: { paddingHorizontal: gutter, paddingTop: space[3] },
  note: { paddingHorizontal: gutter, marginTop: space[3] },
  warnBox: {
    flexDirection: 'row',
    gap: space[2],
    marginHorizontal: gutter,
    marginTop: space[4],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: hairline,
  },
  measureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  footer: { paddingHorizontal: gutter, paddingTop: space[3], borderTopWidth: hairline },
});

/**
 * Leitura de código de barras: procura primeiro nos alimentos do aparelho, depois no
 * Open Food Facts. Sem câmera (ou sem permissão) dá para digitar o código.
 * Parâmetros: data + refeicao (diário) ou favorita (incluir na refeição favorita).
 */
import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/state/nav';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { addEntry } from '@/db/entries';
import { addItemToFavorite, getFavoriteMeal } from '@/db/favorites';
import { findByBarcode, importFood } from '@/db/foods';
import { listMeals } from '@/db/meals';
import { fmtKcal } from '@/lib/format';
import { portionNutrients } from '@/lib/nutrition';
import { OffError, fetchOffProduct, isValidBarcode, offToFoodInput, type OffProduct } from '@/lib/off';
import type { Food, FoodInput } from '@/lib/types';
import { useData, useMutation, useQuery } from '@/state/data';
import { QuantitySheet, type QuantityValue } from '@/features/food/QuantitySheet';
import { Button, Field, IconButton } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { useToast } from '@/ui/Toast';
import { useColors } from '@/ui/ThemeProvider';
import { gutter, radius, space } from '@/ui/theme';

type Phase =
  | { kind: 'scan' }
  | { kind: 'looking'; code: string }
  | { kind: 'notfound'; code: string }
  | { kind: 'offline'; code: string }
  | { kind: 'error'; code: string; message: string }
  | { kind: 'incomplete'; code: string; product: OffProduct };

type Picked = { kind: 'local'; food: Food } | { kind: 'draft'; input: FoodInput };

export default function ScannerScreen() {
  const params = useLocalSearchParams<{ data?: string; refeicao?: string; favorita?: string }>();
  const favId = params.favorita ? Number(params.favorita) : null;
  const target = !favId && params.data && params.refeicao ? { date: params.data, mealId: Number(params.refeicao) } : null;
  /** aberto pela aba Alimentos: o código leva ao cadastro, sem registrar no diário */
  const browsing = !favId && !target;
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { db } = useData();
  const mutate = useMutation();
  const toast = useToast();
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>({ kind: 'scan' });
  const [picked, setPicked] = useState<Picked | null>(null);
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const busy = useRef(false);

  const meta = useQuery(async (db) => ({ meals: await listMeals(db), fav: favId ? await getFavoriteMeal(db, favId) : null }), [favId]);
  const targetName = favId ? meta.data?.fav?.name : meta.data?.meals.find((m) => m.id === target?.mealId)?.name;

  const lookup = useCallback(
    async (code: string) => {
      if (busy.current) return;
      busy.current = true;
      setPhase({ kind: 'looking', code });
      try {
        const local = await findByBarcode(db, code);
        if (local) {
          if (browsing) router.replace({ pathname: '/alimento/[id]', params: { id: String(local.id) } });
          else {
            setPicked({ kind: 'local', food: local });
            setPhase({ kind: 'scan' });
          }
          return;
        }
        const product = await fetchOffProduct(code);
        if (!product) setPhase({ kind: 'notfound', code });
        else if (browsing) openForm({ rascunho: JSON.stringify(offToFoodInput(product)) });
        else if (product.quality === 'ok') {
          setPicked({ kind: 'draft', input: offToFoodInput(product) });
          setPhase({ kind: 'scan' });
        } else setPhase({ kind: 'incomplete', code, product });
      } catch (e) {
        if (e instanceof OffError && e.kind === 'offline') setPhase({ kind: 'offline', code });
        else setPhase({ kind: 'error', code, message: e instanceof Error ? e.message : 'Falha na consulta.' });
      } finally {
        busy.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, browsing],
  );

  const onScanned = useCallback(
    (r: BarcodeScanningResult) => {
      const code = r.data.trim();
      if (busy.current || !isValidBarcode(code)) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      lookup(code);
    },
    [lookup],
  );

  const submitManual = () => {
    const code = manual.replace(/\D/g, '');
    if (!isValidBarcode(code)) {
      setManualError('Código inválido. Confira os números (8, 12 ou 13 dígitos).');
      return;
    }
    setManualError(null);
    lookup(code);
  };

  const openForm = (extra: { codigo?: string; rascunho?: string }) => {
    router.replace({
      pathname: '/alimento/[id]',
      params: { id: 'novo', ...extra, ...(target ? { data: target.date, refeicao: String(target.mealId) } : {}) },
    });
  };

  const confirm = async (v: QuantityValue) => {
    if (!picked) return;
    const food = picked.kind === 'local' ? picked.food : await mutate((db) => importFood(db, picked.input));
    if (favId) {
      await mutate((db) => addItemToFavorite(db, favId, { foodId: food.id, ...v }));
      toast({ message: `${food.name} incluído em ${targetName ?? 'favorita'}` });
    } else if (target) {
      await mutate((db) => addEntry(db, { date: target.date, mealId: target.mealId, food, ...v }));
      const kcal = portionNutrients(food, food.refAmount, v.quantity, food.oilOption ? v.oilG : null).kcal;
      toast({ message: `${food.name} · ${fmtKcal(kcal)} kcal em ${targetName ?? 'refeição'}` });
    } else {
      toast({ message: `${food.name} salvo nos seus alimentos` });
    }
    setPicked(null);
    goBack();
  };

  const scanning = phase.kind === 'scan' && !picked;
  const canUseCamera = Platform.OS !== 'web' && permission?.granted;
  const pickedFood = picked ? (picked.kind === 'local' ? picked.food : picked.input) : null;

  return (
    <View style={[styles.fill, { backgroundColor: '#000' }]}>
      {canUseCamera ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
          onBarcodeScanned={scanning ? onScanned : undefined}
        />
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + space[2] }]}>
        <IconButton icon="x" label="Fechar" color="#fff" size={24} onPress={goBack} style={{ marginLeft: -8 }} />
        <View style={{ flex: 1, marginLeft: space[1] }}>
          <Text variant="headline" style={{ color: '#fff' }}>
            Código de barras
          </Text>
          {targetName ? (
            <Text variant="footnote" style={{ color: 'rgba(255,255,255,0.7)' }}>
              {favId ? `Incluir em ${targetName}` : `Para ${targetName}`}
            </Text>
          ) : null}
        </View>
      </View>

      {canUseCamera ? (
        <View style={styles.frameWrap} pointerEvents="none">
          <View style={[styles.frame, { borderColor: phase.kind === 'looking' ? c.accent : 'rgba(255,255,255,0.85)' }]} />
          <Text variant="footnote" style={styles.frameHint}>
            Aponte para o código do produto
          </Text>
        </View>
      ) : (
        <View style={styles.noCamera}>
          <Icon name="scan" size={28} color="rgba(255,255,255,0.6)" />
          <Text variant="callout" align="center" style={{ color: 'rgba(255,255,255,0.8)', marginTop: space[3], maxWidth: 280 }}>
            {Platform.OS === 'web'
              ? 'A câmera funciona no aplicativo instalado. Aqui, digite o código.'
              : permission && !permission.granted && !permission.canAskAgain
                ? 'A câmera está bloqueada para o XMTT Nutri. Libere nas configurações do Android ou digite o código.'
                : 'Para ler o código, o app precisa da câmera. Nada é gravado nem enviado.'}
          </Text>
          {Platform.OS !== 'web' && permission && !permission.granted ? (
            permission.canAskAgain ? (
              <Button label="Permitir câmera" size="sm" onPress={requestPermission} style={{ marginTop: space[4] }} />
            ) : (
              <Button label="Abrir configurações" variant="secondary" size="sm" onPress={() => Linking.openSettings()} style={{ marginTop: space[4] }} />
            )
          ) : null}
        </View>
      )}

      <View style={[styles.panel, { backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, space[3]) + space[2] }]}>
        <PhaseMessage
          phase={phase}
          onRetry={() => phase.kind !== 'scan' && phase.kind !== 'looking' && lookup(phase.code)}
          onScanAgain={() => setPhase({ kind: 'scan' })}
          onCreate={(code) => openForm({ codigo: code })}
          onComplete={(p) => openForm({ rascunho: JSON.stringify(offToFoodInput(p)) })}
          onUseAnyway={(p) => {
            setPicked({ kind: 'draft', input: offToFoodInput(p) });
            setPhase({ kind: 'scan' });
          }}
        />
        <View style={styles.manualRow}>
          <Field
            containerStyle={{ flex: 1 }}
            placeholder="Digitar o código"
            keyboardType="number-pad"
            value={manual}
            onChangeText={(t) => {
              setManual(t);
              setManualError(null);
            }}
            onSubmitEditing={submitManual}
            returnKeyType="search"
            error={manualError}
            accessibilityLabel="Código de barras"
          />
          <Button label="Buscar" variant="secondary" onPress={submitManual} disabled={!manual.trim() || phase.kind === 'looking'} />
        </View>
      </View>

      <QuantitySheet
        visible={!!picked}
        onClose={() => setPicked(null)}
        food={pickedFood}
        mode="add"
        targetLabel={favId ? undefined : targetName}
        onConfirm={confirm}
      />
    </View>
  );
}

function PhaseMessage({
  phase,
  onRetry,
  onScanAgain,
  onCreate,
  onComplete,
  onUseAnyway,
}: {
  phase: Phase;
  onRetry: () => void;
  onScanAgain: () => void;
  onCreate: (code: string) => void;
  onComplete: (p: OffProduct) => void;
  onUseAnyway: (p: OffProduct) => void;
}) {
  const c = useColors();
  if (phase.kind === 'scan') {
    return (
      <Text variant="footnote" tone="secondary" style={styles.msg}>
        Procura nos seus alimentos e no Open Food Facts (precisa de internet).
      </Text>
    );
  }
  if (phase.kind === 'looking') {
    return (
      <Text variant="callout" tone="secondary" num style={styles.msg}>
        {`Procurando ${phase.code}…`}
      </Text>
    );
  }
  const actions = (primary: { label: string; onPress: () => void }, secondary?: { label: string; onPress: () => void }) => (
    <View style={styles.actions}>
      <Button label={primary.label} size="sm" onPress={primary.onPress} />
      {secondary ? <Button label={secondary.label} size="sm" variant="secondary" onPress={secondary.onPress} /> : null}
      <Button label="Ler outro" size="sm" variant="ghost" onPress={onScanAgain} />
    </View>
  );
  if (phase.kind === 'notfound') {
    return (
      <View style={styles.msg}>
        <Text variant="bodyMedium">Produto não encontrado</Text>
        <Text variant="footnote" tone="secondary" num>
          {`${phase.code} não está nos seus alimentos nem no Open Food Facts. Cadastre com os valores do rótulo.`}
        </Text>
        {actions({ label: 'Cadastrar produto', onPress: () => onCreate(phase.code) })}
      </View>
    );
  }
  if (phase.kind === 'offline') {
    return (
      <View style={styles.msg}>
        <View style={styles.inline}>
          <Icon name="wifi-off" size={16} color={c.textSecondary} />
          <Text variant="bodyMedium">Sem internet</Text>
        </View>
        <Text variant="footnote" tone="secondary">
          O código não está nos seus alimentos. Tente de novo com internet ou cadastre pelo rótulo.
        </Text>
        {actions({ label: 'Tentar de novo', onPress: onRetry }, { label: 'Cadastrar', onPress: () => onCreate(phase.code) })}
      </View>
    );
  }
  if (phase.kind === 'error') {
    return (
      <View style={styles.msg}>
        <Text variant="bodyMedium">Não foi possível consultar</Text>
        <Text variant="footnote" tone="secondary">
          {phase.message}
        </Text>
        {actions({ label: 'Tentar de novo', onPress: onRetry }, { label: 'Cadastrar', onPress: () => onCreate(phase.code) })}
      </View>
    );
  }
  const p = phase.product;
  const hasKcal = p.per100.kcal != null;
  return (
    <View style={styles.msg}>
      <Text variant="bodyMedium" numberOfLines={2}>
        {p.name}
      </Text>
      <Text variant="footnote" tone="warning">
        {p.quality === 'inconsistente'
          ? 'Os valores do Open Food Facts parecem não bater. Confira com o rótulo antes de usar.'
          : 'Dados incompletos no Open Food Facts. Complete com o rótulo; o que faltar fica como desconhecido.'}
      </Text>
      {actions({ label: 'Conferir e completar', onPress: () => onComplete(p) }, hasKcal ? { label: 'Usar assim', onPress: () => onUseAnyway(p) } : undefined)}
    </View>
  );
}

const FRAME_W = 260;
const FRAME_H = 160;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, paddingBottom: space[2] },
  frameWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { width: FRAME_W, height: FRAME_H, borderWidth: 2, borderRadius: radius.lg },
  frameHint: { color: 'rgba(255,255,255,0.85)', marginTop: space[3] },
  noCamera: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: gutter },
  panel: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingTop: space[4], paddingHorizontal: gutter },
  msg: { gap: space[1], marginBottom: space[4] },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  manualRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
});

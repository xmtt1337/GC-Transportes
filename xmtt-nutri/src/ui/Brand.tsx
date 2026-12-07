/**
 * Identidade XMTT: o monograma XM (vetorizado a partir da marca da empresa) e a
 * assinatura tipográfica do produto. Usada com parcimônia: abertura, Perfil e Sobre.
 */
import Svg, { Polygon } from 'react-native-svg';
import { View } from 'react-native';
import { Text } from './Text';
import { useColors } from './ThemeProvider';
import { font } from './theme';

/** Proporção da marca: 1095 × 575 (≈ 1,9 : 1). */
const W = 1095;
const H = 575;
const X_POINTS = '0,0 147,0 296,196 445,0 592,0 376,290 590,575 441,575 296,384 151,575 2,575 216,290';
const M_POINTS = '594,82 655,82 790,274 984,0 1095,0 1095,575 974,575 974,227 790,485 607,227 607,527 485,369 485,227';

export function XMMark({ height = 20, color }: { height?: number; color?: string }) {
  const c = useColors();
  const width = (height * W) / H;
  const fill = color ?? c.text;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`} accessibilityLabel="XM">
      <Polygon points={X_POINTS} fill={fill} />
      <Polygon points={M_POINTS} fill={fill} />
    </Svg>
  );
}

/** "XM | Nutri" — marca do produto. */
export function ProductLockup({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const c = useColors();
  const h = size === 'lg' ? 26 : size === 'md' ? 18 : 13;
  const fs = size === 'lg' ? 26 : size === 'md' ? 19 : 14;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: h * 0.55 }}>
      <XMMark height={h} color={c.accent} />
      <View style={{ width: 1, height: h * 1.05, backgroundColor: c.lineStrong }} />
      <Text style={{ fontFamily: font.medium, fontSize: fs, lineHeight: fs * 1.15, letterSpacing: -0.3, color: c.text }}>Nutri</Text>
    </View>
  );
}

/** Assinatura discreta: "XMTT Systems". */
export function XmttSignature({ tone = 'tertiary' }: { tone?: 'tertiary' | 'secondary' }) {
  return (
    <Text variant="caption" tone={tone} style={{ letterSpacing: 1.2, fontFamily: font.semibold, fontSize: 11 }}>
      XMTT SYSTEMS
    </Text>
  );
}

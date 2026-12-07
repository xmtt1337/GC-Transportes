/**
 * Sistema visual do XMTT Nutri.
 *
 * Princípios: grafite como base, verde só onde há ação ou progresso, cores de macro
 * dessaturadas e usadas em pontos pequenos. Hierarquia por peso de fonte, não por
 * tamanho. Separadores finos no lugar de cartões.
 */
import { StyleSheet, type TextStyle } from 'react-native';

export interface Palette {
  bg: string;
  surface: string;
  raised: string;
  raised2: string;
  line: string;
  lineStrong: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentPressed: string;
  accentSoft: string;
  onAccent: string;
  danger: string;
  warning: string;
  protein: string;
  carbs: string;
  fat: string;
  overlay: string;
  inverse: string;
  onInverse: string;
}

export const dark: Palette = {
  bg: '#111315',
  surface: '#171A1D',
  raised: '#1D2125',
  raised2: '#262A2F',
  line: '#22262A',
  lineStrong: '#30353A',
  text: '#E9EBED',
  textSecondary: '#A0A6AC',
  textTertiary: '#6E757C',
  accent: '#3DD68C',
  accentPressed: '#33BC7A',
  accentSoft: 'rgba(61,214,140,0.12)',
  onAccent: '#06130C',
  danger: '#EF6262',
  warning: '#E2A54E',
  protein: '#7EA8DF',
  carbs: '#D3B16D',
  fat: '#C38DB5',
  overlay: 'rgba(0,0,0,0.6)',
  inverse: '#E9EBED',
  onInverse: '#111315',
};

export const light: Palette = {
  bg: '#F5F6F7',
  surface: '#FFFFFF',
  raised: '#ECEEF0',
  raised2: '#E1E4E7',
  line: '#E3E6E9',
  lineStrong: '#D0D5D9',
  text: '#15181A',
  textSecondary: '#59616A',
  textTertiary: '#8A929A',
  accent: '#14905A',
  accentPressed: '#107A4C',
  accentSoft: 'rgba(20,144,90,0.10)',
  onAccent: '#FFFFFF',
  danger: '#D03E3E',
  warning: '#B2761C',
  protein: '#3A72C2',
  carbs: '#A47D2A',
  fat: '#9F4E86',
  overlay: 'rgba(12,14,16,0.38)',
  inverse: '#1B1F22',
  onInverse: '#F5F6F7',
};

export const font = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
} as const;

/** Escala tipográfica. Números usam algarismos tabulares (alinhamento em colunas). */
export const type = {
  display: { fontFamily: font.semibold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  title: { fontFamily: font.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.2 },
  headline: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22, letterSpacing: -0.1 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  bodyMedium: { fontFamily: font.medium, fontSize: 15, lineHeight: 21 },
  callout: { fontFamily: font.regular, fontSize: 14, lineHeight: 19 },
  calloutMedium: { fontFamily: font.medium, fontSize: 14, lineHeight: 19 },
  footnote: { fontFamily: font.regular, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: font.medium, fontSize: 12, lineHeight: 16 },
  label: { fontFamily: font.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40 } as const;

/** Margem lateral padrão das telas. */
export const gutter = 20;

export const radius = { xs: 4, sm: 6, md: 8, lg: 12 } as const;

export const hairline = StyleSheet.hairlineWidth;

export const icon = { size: 20, small: 16, stroke: 1.75 } as const;

export const motion = { fast: 140, base: 200 } as const;

export const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

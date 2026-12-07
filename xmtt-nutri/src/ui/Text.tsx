import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useColors } from './ThemeProvider';
import { tabular, type as typeScale, type Palette, type TypeVariant } from './theme';

type Tone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'danger' | 'warning' | 'onAccent' | 'protein' | 'carbs' | 'fat';

const toneKey: Record<Tone, keyof Palette> = {
  primary: 'text',
  secondary: 'textSecondary',
  tertiary: 'textTertiary',
  accent: 'accent',
  danger: 'danger',
  warning: 'warning',
  onAccent: 'onAccent',
  protein: 'protein',
  carbs: 'carbs',
  fat: 'fat',
};

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
  /** algarismos tabulares, para números alinhados */
  num?: boolean;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', tone = 'primary', num, align, style, ...rest }: AppTextProps) {
  const c = useColors();
  return (
    <RNText
      {...rest}
      style={[typeScale[variant], { color: c[toneKey[tone]] }, num && tabular, align ? { textAlign: align } : null, style]}
    />
  );
}

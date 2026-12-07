/**
 * Categorias e ícones dos alimentos. Os ícones são nomes-chave; a interface
 * converte para o componente Lucide correspondente (src/ui/FoodIcon.tsx).
 */
import { normalize } from './text.ts';

export const CATEGORIES = [
  { key: 'cereais', label: 'Cereais e derivados', icon: 'wheat' },
  { key: 'carnes', label: 'Carnes e aves', icon: 'drumstick' },
  { key: 'pescados', label: 'Peixes e frutos do mar', icon: 'fish' },
  { key: 'ovos', label: 'Ovos', icon: 'egg' },
  { key: 'laticinios', label: 'Leite e derivados', icon: 'milk' },
  { key: 'leguminosas', label: 'Leguminosas', icon: 'bean' },
  { key: 'vegetais', label: 'Verduras e legumes', icon: 'carrot' },
  { key: 'frutas', label: 'Frutas', icon: 'apple' },
  { key: 'oleaginosas', label: 'Castanhas e sementes', icon: 'nut' },
  { key: 'gorduras', label: 'Óleos e gorduras', icon: 'droplet' },
  { key: 'doces', label: 'Doces e açucarados', icon: 'candy' },
  { key: 'bebidas', label: 'Bebidas', icon: 'cup-soda' },
  { key: 'suplementos', label: 'Suplementos', icon: 'dumbbell' },
  { key: 'preparados', label: 'Pratos preparados', icon: 'cooking-pot' },
  { key: 'industrializados', label: 'Industrializados', icon: 'package' },
  { key: 'outros', label: 'Outros', icon: 'utensils' },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]['key'];

/** Ícones oferecidos no cadastro manual. */
export const ICON_KEYS = [
  'wheat', 'croissant', 'sandwich', 'drumstick', 'beef', 'ham', 'fish', 'egg', 'egg-fried',
  'milk', 'bean', 'carrot', 'leafy-green', 'salad', 'apple', 'banana', 'cherry', 'citrus',
  'grape', 'nut', 'droplet', 'candy', 'cookie', 'cake', 'ice-cream-cone', 'cup-soda',
  'coffee', 'glass-water', 'dumbbell', 'cooking-pot', 'soup', 'pizza', 'popcorn', 'package',
  'utensils',
] as const;

export type IconKey = (typeof ICON_KEYS)[number];

export function categoryLabel(key: string): string {
  return CATEGORIES.find((c) => c.key === key)?.label ?? 'Outros';
}

export function categoryIcon(key: string): IconKey {
  return (CATEGORIES.find((c) => c.key === key)?.icon ?? 'utensils') as IconKey;
}

export function isIconKey(s: string): s is IconKey {
  return (ICON_KEYS as readonly string[]).includes(s);
}

/** Categoria do app para cada grupo da TACO. */
export const TACO_GROUP_TO_CATEGORY: Record<string, CategoryKey> = {
  'Cereais e derivados': 'cereais',
  'Verduras, hortaliças e derivados': 'vegetais',
  'Frutas e derivados': 'frutas',
  'Gorduras e óleos': 'gorduras',
  'Pescados e frutos do mar': 'pescados',
  'Carnes e derivados': 'carnes',
  'Leite e derivados': 'laticinios',
  Bebidas: 'bebidas',
  'Ovos e derivados': 'ovos',
  'Produtos açucarados': 'doces',
  Miscelâneas: 'outros',
  'Outros industrializados': 'industrializados',
  'Alimentos preparados': 'preparados',
  'Leguminosas e derivados': 'leguminosas',
  'Nozes e sementes': 'oleaginosas',
};

/** Regras por palavra-chave: o primeiro termo que aparece no nome define o ícone. */
const KEYWORD_ICONS: [string, IconKey][] = [
  ['ovo', 'egg'],
  ['banana', 'banana'],
  ['laranja', 'citrus'],
  ['limao', 'citrus'],
  ['tangerina', 'citrus'],
  ['mexerica', 'citrus'],
  ['uva', 'grape'],
  ['cereja', 'cherry'],
  ['acerola', 'cherry'],
  ['morango', 'cherry'],
  ['pao', 'croissant'],
  ['torrada', 'croissant'],
  ['biscoito', 'cookie'],
  ['bolo', 'cake'],
  ['sorvete', 'ice-cream-cone'],
  ['chocolate', 'candy'],
  ['cafe', 'coffee'],
  ['cha ', 'coffee'],
  ['leite', 'milk'],
  ['iogurte', 'milk'],
  ['queijo', 'milk'],
  ['agua', 'glass-water'],
  ['suco', 'cup-soda'],
  ['refrigerante', 'cup-soda'],
  ['frango', 'drumstick'],
  ['peru', 'drumstick'],
  ['presunto', 'ham'],
  ['mortadela', 'ham'],
  ['salame', 'ham'],
  ['linguica', 'ham'],
  ['carne', 'beef'],
  ['bovina', 'beef'],
  ['porco', 'ham'],
  ['peixe', 'fish'],
  ['alface', 'leafy-green'],
  ['couve', 'leafy-green'],
  ['espinafre', 'leafy-green'],
  ['rucula', 'leafy-green'],
  ['salada', 'salad'],
  ['sopa', 'soup'],
  ['pizza', 'pizza'],
  ['pipoca', 'popcorn'],
  ['arroz', 'wheat'],
  ['aveia', 'wheat'],
  ['farinha', 'wheat'],
  ['macarrao', 'wheat'],
  ['feijao', 'bean'],
  ['amendoim', 'nut'],
  ['castanha', 'nut'],
  ['azeite', 'droplet'],
  ['oleo', 'droplet'],
];

/** Ícone sugerido para um alimento pelo nome; senão, o da categoria. */
export function suggestIcon(name: string, category: string): IconKey {
  const n = ` ${normalize(name)} `;
  if (n.includes(' ovo') && n.includes(' frito')) return 'egg-fried';
  for (const [kw, icon] of KEYWORD_ICONS) {
    if (n.includes(` ${kw}`)) return icon;
  }
  return categoryIcon(category);
}

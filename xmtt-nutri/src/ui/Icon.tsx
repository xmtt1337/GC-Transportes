/**
 * Ícones Lucide com tamanho e traço padronizados. Só os ícones usados são importados.
 */
import {
  Apple, ArrowDownToLine, Banana, Barcode, Bean, Beef, BookmarkPlus, CalendarDays, Camera, Candy, Carrot, Check,
  ChevronDown, ChevronLeft, ChevronRight, Cherry, CircleAlert, Citrus, Clock, Coffee, CookingPot, Cookie, Copy,
  Croissant, CupSoda, Database, Droplet, Drumstick, Dumbbell, Egg, EggFried, Ellipsis, FileUp, Fish, GlassWater,
  Grape, Ham, History, IceCreamCone, Info, LeafyGreen, Milk, Minus, Moon, NotebookText, Nut, Package, Pencil,
  Pizza, Plus, Popcorn, Salad, Sandwich, ScanBarcode, Scale, Search, Settings, Share2, Soup, Star, Sun, SunMoon,
  Target, Trash2, TriangleAlert, Undo2, UserRound, Utensils, WifiOff, Wheat, X, Cake, ListPlus, type LucideIcon,
} from 'lucide-react-native';
import { useColors } from './ThemeProvider';
import { icon as iconTokens } from './theme';

export const ICONS = {
  apple: Apple,
  'arrow-down-to-line': ArrowDownToLine,
  banana: Banana,
  barcode: Barcode,
  bean: Bean,
  beef: Beef,
  'bookmark-plus': BookmarkPlus,
  cake: Cake,
  calendar: CalendarDays,
  camera: Camera,
  candy: Candy,
  carrot: Carrot,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  cherry: Cherry,
  alert: CircleAlert,
  citrus: Citrus,
  clock: Clock,
  coffee: Coffee,
  'cooking-pot': CookingPot,
  cookie: Cookie,
  copy: Copy,
  croissant: Croissant,
  'cup-soda': CupSoda,
  database: Database,
  droplet: Droplet,
  drumstick: Drumstick,
  dumbbell: Dumbbell,
  egg: Egg,
  'egg-fried': EggFried,
  ellipsis: Ellipsis,
  'file-up': FileUp,
  fish: Fish,
  'glass-water': GlassWater,
  grape: Grape,
  ham: Ham,
  history: History,
  'ice-cream-cone': IceCreamCone,
  info: Info,
  'leafy-green': LeafyGreen,
  'list-plus': ListPlus,
  milk: Milk,
  minus: Minus,
  moon: Moon,
  notebook: NotebookText,
  nut: Nut,
  package: Package,
  pencil: Pencil,
  pizza: Pizza,
  plus: Plus,
  popcorn: Popcorn,
  salad: Salad,
  sandwich: Sandwich,
  scan: ScanBarcode,
  scale: Scale,
  search: Search,
  settings: Settings,
  share: Share2,
  soup: Soup,
  star: Star,
  sun: Sun,
  'sun-moon': SunMoon,
  target: Target,
  trash: Trash2,
  warning: TriangleAlert,
  undo: Undo2,
  user: UserRound,
  utensils: Utensils,
  'wifi-off': WifiOff,
  wheat: Wheat,
  x: X,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName | string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  fill?: string;
}

export function Icon({ name, size = iconTokens.size, color, strokeWidth = iconTokens.stroke, fill }: IconProps) {
  const c = useColors();
  const Cmp = (ICONS as Record<string, LucideIcon>)[name] ?? Utensils;
  return <Cmp size={size} color={color ?? c.textSecondary} strokeWidth={strokeWidth} fill={fill ?? 'none'} />;
}

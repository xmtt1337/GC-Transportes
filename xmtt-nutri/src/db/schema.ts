/**
 * Estrutura do banco local (SQLite) e migrações. A versão fica no PRAGMA user_version.
 */
import { SEED_FOODS } from '../data/seed-foods.ts';
import { nowStamp } from '../lib/dates.ts';
import type { Db } from './types.ts';
import { insertFood } from './foods.ts';

export const DEFAULT_GOALS = { kcal: 3900, protein: 190, carbs: 520, fat: 110 };

export const DEFAULT_MEALS: { name: string; time: string }[] = [
  { name: 'Café da manhã', time: '06:30' },
  { name: 'Lanche da manhã', time: '08:30' },
  { name: 'Almoço', time: '12:00' },
  { name: 'Café da tarde', time: '15:00' },
  { name: 'Lanche da tarde', time: '18:00' },
  { name: 'Janta', time: '22:00' },
];

/** Data inicial da primeira meta: vale para qualquer dia anterior às mudanças. */
export const GOALS_EPOCH = '2000-01-01';

const V1 = `
CREATE TABLE IF NOT EXISTS foods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  brand TEXT,
  search_key TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'outros',
  icon TEXT NOT NULL DEFAULT 'utensils',
  basis TEXT NOT NULL DEFAULT '100g' CHECK (basis IN ('100g','100ml','unit','portion')),
  ref_amount REAL NOT NULL DEFAULT 100 CHECK (ref_amount > 0),
  ref_unit TEXT NOT NULL DEFAULT 'g' CHECK (ref_unit IN ('g','ml','un')),
  measure_label TEXT,
  measure_amount REAL,
  kcal REAL,
  protein REAL,
  carbs REAL,
  fat REAL,
  fiber REAL,
  source TEXT NOT NULL DEFAULT 'manual',
  source_ref TEXT,
  is_estimate INTEGER NOT NULL DEFAULT 0,
  oil_option INTEGER NOT NULL DEFAULT 0,
  barcode TEXT,
  image_url TEXT,
  taco_id INTEGER,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_foods_barcode ON foods(barcode);
CREATE INDEX IF NOT EXISTS idx_foods_taco ON foods(taco_id);

CREATE TABLE IF NOT EXISTS meals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  time TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS food_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  meal_id INTEGER NOT NULL REFERENCES meals(id),
  food_id INTEGER REFERENCES foods(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  brand TEXT,
  icon TEXT NOT NULL,
  source TEXT NOT NULL,
  is_estimate INTEGER NOT NULL DEFAULT 0,
  ref_amount REAL NOT NULL,
  ref_unit TEXT NOT NULL,
  base_kcal REAL,
  base_protein REAL,
  base_carbs REAL,
  base_fat REAL,
  base_fiber REAL,
  measure_label TEXT,
  measure_amount REAL,
  quantity REAL NOT NULL CHECK (quantity >= 0),
  measure_count REAL,
  oil_g REAL,
  kcal REAL,
  protein REAL,
  carbs REAL,
  fat REAL,
  fiber REAL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_date ON food_entries(date, meal_id);
CREATE INDEX IF NOT EXISTS idx_entries_food ON food_entries(food_id);

CREATE TABLE IF NOT EXISTS daily_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  start_date TEXT NOT NULL UNIQUE,
  kcal REAL NOT NULL,
  protein REAL NOT NULL,
  carbs REAL NOT NULL,
  fat REAL NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS weight_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  weight_kg REAL NOT NULL CHECK (weight_kg > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS favorite_meals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  use_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS favorite_meal_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  favorite_meal_id INTEGER NOT NULL REFERENCES favorite_meals(id) ON DELETE CASCADE,
  food_id INTEGER NOT NULL REFERENCES foods(id),
  quantity REAL NOT NULL CHECK (quantity >= 0),
  measure_count REAL,
  oil_g REAL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

/** Tabelas na ordem segura para apagar/recriar (filhas antes das mães). */
export const TABLES_DELETE_ORDER = [
  'favorite_meal_items',
  'favorite_meals',
  'food_entries',
  'weight_records',
  'daily_goals',
  'meals',
  'foods',
  'settings',
] as const;

export const SCHEMA_VERSION = 1;

/** Cria as tabelas e os dados iniciais. Idempotente. */
export async function migrate(db: Db): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const version = row?.user_version ?? 0;
  if (version >= SCHEMA_VERSION) return;

  await db.withTransactionAsync(async () => {
    if (version < 1) {
      await db.execAsync(V1);
      await seed(db);
    }
  });
  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
}

async function seed(db: Db): Promise<void> {
  const now = nowStamp();
  const meals = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM meals', []);
  if (!meals?.n) {
    for (const [i, m] of DEFAULT_MEALS.entries()) {
      await db.runAsync('INSERT INTO meals (name, time, position, created_at) VALUES (?, ?, ?, ?)', [m.name, m.time, i, now]);
    }
  }
  const goals = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM daily_goals', []);
  if (!goals?.n) {
    const g = DEFAULT_GOALS;
    await db.runAsync(
      'INSERT INTO daily_goals (start_date, kcal, protein, carbs, fat, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [GOALS_EPOCH, g.kcal, g.protein, g.carbs, g.fat, now],
    );
  }
  const foods = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM foods', []);
  if (!foods?.n) {
    for (const f of SEED_FOODS) await insertFood(db, f);
  }
}

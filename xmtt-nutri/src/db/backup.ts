/**
 * Backup completo (JSON), restauração e exportação em CSV.
 */
import { nowStamp } from '../lib/dates.ts';
import { fmtNumber } from '../lib/format.ts';
import { TABLES_DELETE_ORDER } from './schema.ts';
import type { Db, SqlParam } from './types.ts';

export const BACKUP_FORMAT = 'xmtt-nutri-backup';
export const BACKUP_VERSION = 1;

/** Colunas de cada tabela que entram no backup (e que são aceitas na restauração). */
export const TABLE_COLUMNS: Record<(typeof TABLES_DELETE_ORDER)[number], string[]> = {
  foods: [
    'id', 'name', 'brand', 'search_key', 'category', 'icon', 'basis', 'ref_amount', 'ref_unit', 'measure_label',
    'measure_amount', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'source', 'source_ref', 'is_estimate', 'oil_option',
    'barcode', 'image_url', 'taco_id', 'is_favorite', 'archived', 'created_at', 'updated_at',
  ],
  meals: ['id', 'name', 'time', 'position', 'archived', 'created_at'],
  food_entries: [
    'id', 'date', 'meal_id', 'food_id', 'name', 'brand', 'icon', 'source', 'is_estimate', 'ref_amount', 'ref_unit',
    'base_kcal', 'base_protein', 'base_carbs', 'base_fat', 'base_fiber', 'measure_label', 'measure_amount', 'quantity',
    'measure_count', 'oil_g', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'position', 'created_at', 'updated_at',
  ],
  daily_goals: ['id', 'start_date', 'kcal', 'protein', 'carbs', 'fat', 'created_at'],
  weight_records: ['id', 'date', 'weight_kg', 'created_at', 'updated_at'],
  favorite_meals: ['id', 'name', 'use_count', 'last_used_at', 'created_at', 'updated_at'],
  favorite_meal_items: ['id', 'favorite_meal_id', 'food_id', 'quantity', 'measure_count', 'oil_g', 'position'],
  settings: ['key', 'value'],
};

/** Ordem de inserção: mães antes das filhas. */
const INSERT_ORDER = [...TABLES_DELETE_ORDER].reverse();

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  app: string;
  tables: Record<string, Record<string, SqlParam>[]>;
}

export async function exportBackup(db: Db, appVersion: string): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  for (const t of INSERT_ORDER) {
    tables[t] = await db.getAllAsync<Record<string, SqlParam>>(`SELECT ${TABLE_COLUMNS[t].join(', ')} FROM ${t}`, []);
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: nowStamp(), app: `XMTT Nutri ${appVersion}`, tables };
}

/** Confere o arquivo antes de apagar qualquer coisa. Devolve a mensagem de erro ou null. */
export function validateBackup(data: unknown): string | null {
  if (!data || typeof data !== 'object') return 'Arquivo inválido.';
  const d = data as Partial<BackupFile>;
  if (d.format !== BACKUP_FORMAT) return 'Este arquivo não é um backup do XMTT Nutri.';
  if (typeof d.version !== 'number' || d.version > BACKUP_VERSION) return 'Backup de uma versão mais nova do app. Atualize o app antes.';
  if (!d.tables || typeof d.tables !== 'object') return 'Backup sem dados.';
  for (const t of INSERT_ORDER) {
    const rows = (d.tables as any)[t];
    if (!Array.isArray(rows)) return `Backup incompleto (falta ${t}).`;
    for (const row of rows) {
      if (!row || typeof row !== 'object') return `Linha inválida em ${t}.`;
      for (const v of Object.values(row)) {
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') return `Valor inválido em ${t}.`;
      }
    }
  }
  if ((d.tables as any).meals.length === 0) return 'Backup sem refeições.';
  return null;
}

/** Substitui todos os dados pelos do backup, numa transação (falhou = nada muda). */
export async function restoreBackup(db: Db, data: unknown): Promise<{ entries: number; foods: number }> {
  const err = validateBackup(data);
  if (err) throw new Error(err);
  const tables = (data as BackupFile).tables;
  await db.withTransactionAsync(async () => {
    for (const t of TABLES_DELETE_ORDER) await db.runAsync(`DELETE FROM ${t}`, []);
    for (const t of INSERT_ORDER) {
      const cols = TABLE_COLUMNS[t];
      const sql = `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      for (const row of tables[t]) {
        await db.runAsync(sql, cols.map((c) => (row[c] === undefined ? null : row[c])));
      }
    }
  });
  return { entries: tables.food_entries.length, foods: tables.foods.length };
}

function csvCell(v: string | number | null): string {
  if (v == null) return '';
  const s = typeof v === 'number' ? fmtNumber(v, 2) : v;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV (ponto e vírgula, vírgula decimal — abre direto no Excel em pt-BR). */
export function toCsv(header: string[], rows: (string | number | null)[][]): string {
  const lines = [header.map(csvCell).join(';'), ...rows.map((r) => r.map(csvCell).join(';'))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export async function exportEntriesCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<any>(
    `SELECT e.date, m.name AS meal, m.time, e.name, e.brand, e.quantity, e.ref_unit, e.measure_count, e.measure_label,
       e.oil_g, e.kcal, e.protein, e.carbs, e.fat, e.fiber, e.source, e.is_estimate
     FROM food_entries e JOIN meals m ON m.id = e.meal_id
     ORDER BY e.date, m.time, e.position, e.id`,
    [],
  );
  return toCsv(
    ['data', 'refeição', 'horário', 'alimento', 'marca', 'quantidade', 'unidade', 'medidas', 'medida', 'óleo (g)', 'kcal', 'proteína (g)', 'carboidrato (g)', 'gordura (g)', 'fibra (g)', 'fonte', 'estimado'],
    rows.map((r: any) => [
      r.date, r.meal, r.time, r.name, r.brand, r.quantity, r.ref_unit, r.measure_count, r.measure_label, r.oil_g,
      r.kcal, r.protein, r.carbs, r.fat, r.fiber, r.source, r.is_estimate ? 'sim' : 'não',
    ]),
  );
}

export async function exportWeightsCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<{ date: string; weight_kg: number }>('SELECT date, weight_kg FROM weight_records ORDER BY date', []);
  return toCsv(['data', 'peso (kg)'], rows.map((r) => [r.date, r.weight_kg]));
}

/**
 * Interface mínima de banco usada pelos repositórios. No app é o SQLiteDatabase do
 * expo-sqlite; nos testes, um adaptador do node:sqlite (testes/helpers/db.ts).
 */
export type SqlParam = string | number | null;

export interface RunResult {
  lastInsertRowId: number;
  changes: number;
}

export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlParam[]): Promise<RunResult>;
  getAllAsync<T>(sql: string, params: SqlParam[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: SqlParam[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export const bool = (v: unknown): boolean => v === 1 || v === true || v === '1';
export const int = (b: boolean | undefined | null): number => (b ? 1 : 0);

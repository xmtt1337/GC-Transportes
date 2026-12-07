/// <reference types="node" />
/**
 * Banco SQLite em memória (node:sqlite) com a mesma interface usada no app.
 * Permite testar migrações e repositórios sem emulador.
 */
import { DatabaseSync } from 'node:sqlite';
import type { Db, SqlParam } from '../../src/db/types.ts';
import { migrate } from '../../src/db/schema.ts';

export function memoryDb(): Db {
  const raw = new DatabaseSync(':memory:');
  const plain = <T>(row: unknown): T => (row == null ? (row as T) : ({ ...(row as object) } as T));
  return {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: SqlParam[]) {
      const r = raw.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async getAllAsync<T>(sql: string, params: SqlParam[]) {
      return raw.prepare(sql).all(...params).map((r) => plain<T>(r));
    },
    async getFirstAsync<T>(sql: string, params: SqlParam[]) {
      const r = raw.prepare(sql).get(...params);
      return r === undefined ? null : plain<T>(r);
    },
    async withTransactionAsync(task: () => Promise<void>) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

export async function freshDb(): Promise<Db> {
  const db = memoryDb();
  await migrate(db);
  return db;
}

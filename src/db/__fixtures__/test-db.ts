/// <reference types="node" />
/**
 * In-memory SQLite for repo tests. Uses Node's built-in node:sqlite and runs the
 * app's real migrations, so the schema and PRAGMA foreign_keys match production.
 */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from '@/db/migrations';

type Params = Parameters<SQLiteDatabase['runAsync']>[1];

const bind = (params: Params) => (params ?? []) as unknown as SQLInputValue[];

/** Wraps a raw node:sqlite connection in the expo-sqlite interface, without running migrations. */
export function adaptRaw(raw: DatabaseSync): SQLiteDatabase {
  const db = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: Params) {
      const result = raw.prepare(sql).run(...bind(params));
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
    },
    async getFirstAsync(sql: string, params: Params) {
      return raw.prepare(sql).get(...bind(params)) ?? null;
    },
    async getAllAsync(sql: string, params: Params) {
      return raw.prepare(sql).all(...bind(params));
    },
    async withTransactionAsync(task: () => Promise<void>) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };

  return db as unknown as SQLiteDatabase;
}

export async function createTestDatabase(): Promise<SQLiteDatabase> {
  const testDb = adaptRaw(new DatabaseSync(':memory:'));
  await migrateDatabase(testDb);
  return testDb;
}

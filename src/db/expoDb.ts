import * as SQLite from 'expo-sqlite';
import type { DatabaseAdapter, SqlParam } from './schema';

export async function openExpoDatabaseAdapter(
  dbName = 'utility_bill_mate.db'
): Promise<DatabaseAdapter> {
  const rootDb = await SQLite.openDatabaseAsync(dbName);
  await rootDb.execAsync('PRAGMA foreign_keys = ON;');
  let txChain: Promise<void> = Promise.resolve();

  return {
    async exec(sql: string): Promise<void> {
      await rootDb.execAsync(sql);
    },
    async run(sql: string, params: SqlParam[] = []): Promise<void> {
      await rootDb.runAsync(sql, params);
    },
    async getAll<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      return rootDb.getAllAsync<T>(sql, params);
    },
    async getFirst<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
      return rootDb.getFirstAsync<T>(sql, params);
    },
    async withTransaction(fn: () => Promise<void>): Promise<void> {
      const prev = txChain;
      let release!: () => void;
      txChain = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;
      try {
        // Keep transactions on rootDb so PRAGMA foreign_keys = ON remains active across BEGIN
        await rootDb.execAsync('PRAGMA foreign_keys = ON;');
        await rootDb.withTransactionAsync(fn);
      } finally {
        release();
      }
    },
  };
}

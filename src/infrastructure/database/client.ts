import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

export interface CreateDbOptions {
  /** Conexiones máximas del pool. */
  max?: number;
}

export function createDb(url: string, options: CreateDbOptions = {}) {
  const client = postgres(url, { max: options.max ?? 10 });
  const db = drizzle(client, { schema, casing: 'snake_case' });
  return {
    db,
    close: () => client.end({ timeout: 5 }),
  };
}

export type DbConnection = ReturnType<typeof createDb>;
export type Database = DbConnection['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Cualquier cosa sobre la que se pueden ejecutar consultas: el pool o una transacción. */
export type DbExecutor = Database | Transaction;

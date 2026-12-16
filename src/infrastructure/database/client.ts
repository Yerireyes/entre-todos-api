import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

/**
 * Rol que adopta la API al abrir cada conexión (migración 0005). No es dueño de las tablas: las
 * políticas de Row-Level Security se le aplican.
 */
export const API_DB_ROLE = 'entre_todos_app';

export interface CreateDbOptions {
  /** Conexiones máximas del pool. */
  max?: number;
  /** Rol que adopta cada conexión al abrirse. Sin él, se trabaja como el usuario de conexión. */
  role?: string;
}

export function createDb(url: string, options: CreateDbOptions = {}) {
  const client = postgres(url, {
    max: options.max ?? 10,
    // Se envía al abrir la conexión: equivale a `SET ROLE` y vale para toda la sesión.
    connection: options.role ? { role: options.role } : {},
  });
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

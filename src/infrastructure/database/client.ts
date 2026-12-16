import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

/**
 * Usuario con el que se conecta la API (migración 0005; `migrate` le pone LOGIN y contraseña
 * desde `API_DATABASE_URL`). No es dueño de las tablas ni tiene BYPASSRLS: las políticas de
 * Row-Level Security se le aplican.
 */
export const API_DB_ROLE = 'entre_todos_app';

/** Rol al que cambia `asSystem` (migración 0008): ve todas las filas por su propia política. */
export const SYSTEM_DB_ROLE = 'entre_todos_system';

export interface CreateDbOptions {
  /** Conexiones máximas del pool. */
  max?: number;
}

export function createDb(url: string, options: CreateDbOptions = {}) {
  const client = postgres(url, {
    max: options.max ?? 10,
    // Cierra las conexiones sin uso: así Postgres gestionado (Neon) puede suspenderse y no gasta
    // horas de cómputo, y la plataforma puede dormir el proceso cuando no hay tráfico.
    idle_timeout: 30,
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

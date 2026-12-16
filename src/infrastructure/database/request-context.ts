import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import { SYSTEM_DB_ROLE, type Database, type Transaction } from './client.js';

/*
 * Contexto de base de datos de cada petición (ADR 0006).
 *
 * Las políticas de Row-Level Security leen `app.user_id`, y una variable fijada con
 * `set_config(..., true)` solo vale dentro de su transacción y su conexión. Por eso cada petición
 * autenticada corre entera dentro de una transacción, guardada aquí, y el `Database` que reciben
 * los repositorios manda cada consulta a ella (`contextualDatabase`). Los repositorios no saben
 * nada de esto: sus propias transacciones pasan a ser savepoints de la de la petición.
 */
const storage = new AsyncLocalStorage<Transaction>();

/**
 * Envuelve el pool: cada acceso se resuelve contra la transacción de la petición en curso, si la
 * hay, o contra el pool si no (worker, rutas públicas).
 */
export function contextualDatabase(root: Database): Database {
  return new Proxy(root, {
    get(target, property) {
      const executor: object = storage.getStore() ?? target;
      const value: unknown = Reflect.get(executor, property);
      return typeof value === 'function' ? value.bind(executor) : value;
    },
  });
}

/** Ejecuta `work` en una transacción con el contexto del usuario `userId`. */
export function runWithUserContext<T>(
  db: Database,
  userId: string,
  work: () => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return storage.run(tx, work);
  });
}

/**
 * Ejecuta `work` con el rol de sistema, que ve todas las familias (su política `sistema`). Solo
 * para lo que de verdad cruza familias y no puede esperar a tener contexto (p. ej. crear una
 * familia, cuyo fundador aún no existe). Cada uso debe justificarse en un comentario.
 *
 * Dentro de una petición es un savepoint, y `SET LOCAL` dura hasta el final de la transacción
 * de la petición: al terminar bien se vuelve al rol que había (el de la API). Si falla, deshacer
 * el savepoint ya deshace el cambio de rol.
 */
export function asSystem<T>(db: Database, work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const [previous] = await tx.execute<{ role: string }>(sql`select current_user as role`);
    await tx.execute(sql`set local role ${sql.identifier(SYSTEM_DB_ROLE)}`);
    const result = await storage.run(tx, () => work(tx));
    await tx.execute(sql`set local role ${sql.identifier(previous!.role)}`);
    return result;
  });
}

/**
 * Falla si la conexión se salta Row-Level Security (superusuario, BYPASSRLS o dueño de las
 * tablas). La API lo comprueba al arrancar: mejor no arrancar que exponer otras familias por una
 * variable de entorno equivocada.
 */
export async function assertRestrictedConnection(db: Database): Promise<void> {
  const [row] = await db.execute<{ role: string; bypasses: boolean }>(sql`
    select r.rolname as role,
           r.rolsuper or r.rolbypassrls
             or exists (select 1 from pg_tables where schemaname = 'public' and tableowner = r.rolname)
             as bypasses
      from pg_roles r
     where r.rolname = current_user
  `);
  if (!row || row.bypasses) {
    throw new Error(
      `La API se conecta como "${row?.role ?? '?'}", que se salta Row-Level Security: revisa API_DATABASE_URL`,
    );
  }
}

import { randomUUID } from 'node:crypto';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import { defer, lastValueFrom } from 'rxjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  API_DB_ROLE,
  SYSTEM_DB_ROLE,
  type Database,
} from '../../src/infrastructure/database/client.js';
import { DatabaseContextInterceptor } from '../../src/infrastructure/database/database-context.interceptor.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import {
  asSystem,
  assertRestrictedConnection,
  runWithUserContext,
} from '../../src/infrastructure/database/request-context.js';
import { createTestApp, ownerDb } from './app.js';

let app: NestFastifyApplication;
let db: Database;

beforeAll(async () => {
  app = await createTestApp();
  db = app.get<Database>(DATABASE);
});
afterAll(async () => {
  await app?.close();
});

interface ContextRow extends Record<string, unknown> {
  role: string;
  userId: string | null;
  txid: string;
}

/** Rol, usuario del contexto y transacción en curso, vistos desde la base de datos. */
async function whoAmI(): Promise<ContextRow> {
  const [row] = await db.execute<ContextRow>(sql`
    select current_user as role,
           nullif(current_setting('app.user_id', true), '') as "userId",
           txid_current()::text as txid
  `);
  return row!;
}

/** Contexto de ejecución mínimo de una petición HTTP con (o sin) usuario autenticado. */
function httpContext(userId?: string): ExecutionContext {
  const request = { auth: userId ? { userId, sessionId: randomUUID() } : undefined };
  return { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
}

describe('contexto de base de datos (e2e)', () => {
  it('sin contexto, la API trabaja con el rol restringido y sin usuario', async () => {
    const outside = await whoAmI();
    expect(outside).toMatchObject({ role: API_DB_ROLE, userId: null });
  });

  it('el interceptor corre el controlador en una transacción con el usuario de la petición', async () => {
    const interceptor = new DatabaseContextInterceptor(db);
    const userId = randomUUID();
    const handler: CallHandler = {
      handle: () => defer(async () => [await whoAmI(), await whoAmI()]),
    };

    const [first, second] = (await lastValueFrom(
      interceptor.intercept(httpContext(userId), handler),
    )) as [ContextRow, ContextRow];

    expect(first).toMatchObject({ role: API_DB_ROLE, userId });
    // Las dos consultas van por la misma transacción (y por tanto la misma conexión).
    expect(second.txid).toBe(first.txid);
    // Al terminar, el contexto no se filtra a la siguiente consulta.
    expect((await whoAmI()).userId).toBeNull();
  });

  it('una ruta pública no abre contexto', async () => {
    const interceptor = new DatabaseContextInterceptor(db);
    const handler: CallHandler = { handle: () => defer(whoAmI) };
    const row = (await lastValueFrom(interceptor.intercept(httpContext(), handler))) as ContextRow;
    expect(row.userId).toBeNull();
  });

  it('asSystem trabaja con el rol de sistema y después vuelve al rol de la API', async () => {
    const userId = randomUUID();
    const seen = await runWithUserContext(db, userId, async () => {
      const inside = await asSystem(db, () => whoAmI());
      const after = await whoAmI();
      return { inside, after };
    });

    expect(seen.inside.role).toBe(SYSTEM_DB_ROLE);
    expect(seen.after).toMatchObject({ role: API_DB_ROLE, userId });
    expect(seen.after.txid).toBe(seen.inside.txid);
  });

  it('si asSystem falla, deshacer el savepoint devuelve el rol de la API', async () => {
    const after = await runWithUserContext(db, randomUUID(), async () => {
      await expect(
        asSystem(db, async (tx) => {
          await tx.execute(sql`select 1 / 0`);
        }),
      ).rejects.toThrow('Failed query: select 1 / 0');
      return whoAmI();
    });
    expect(after.role).toBe(API_DB_ROLE);
  });

  it('la API se conecta con un usuario que no se salta Row-Level Security', async () => {
    await expect(assertRestrictedConnection(db)).resolves.toBeUndefined();
  });

  it('con el dueño de las tablas (o un superusuario) la API no arrancaría', async () => {
    await expect(assertRestrictedConnection(ownerDb())).rejects.toThrow(
      'que se salta Row-Level Security',
    );
  });
});

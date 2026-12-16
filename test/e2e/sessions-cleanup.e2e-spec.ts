import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { sessions, users } from '../../src/infrastructure/database/schema.js';
import { SessionsCleanupService } from '../../src/modules/auth/application/sessions-cleanup.service.js';
import { DrizzleExpiredSessionsCleaner } from '../../src/modules/auth/infrastructure/drizzle-expired-sessions.cleaner.js';
import { createTestApp, uniqueEmail } from './app.js';

let app: NestFastifyApplication;
let db: Database;

beforeAll(async () => {
  app = await createTestApp();
  db = app.get<Database>(DATABASE);
});
afterAll(async () => {
  await app?.close();
});

const DAY = 86_400_000;

/** Crea una cuenta por la API y devuelve su id. */
async function registerUser(): Promise<string> {
  const email = uniqueEmail('sesiones');
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, name: 'Ana', password: randomUUID() },
  });
  expect(res.statusCode).toBe(201);
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return user!.id;
}

/** Inserta una sesión que vence en `expiresAt` (revocada si se indica) y devuelve su id. */
async function insertSession(userId: string, expiresAt: Date, revokedAt: Date | null = null) {
  const [row] = await db
    .insert(sessions)
    .values({ userId, tokenHash: randomUUID(), expiresAt, revokedAt })
    .returning({ id: sessions.id });
  return row!.id;
}

describe('limpieza de sesiones vencidas (e2e)', () => {
  it('borra las vencidas hace más de 30 días, revocadas o no, y conserva el resto', async () => {
    const now = new Date();
    const ago = (days: number) => new Date(now.getTime() - days * DAY);
    const userId = await registerUser();

    const old = await insertSession(userId, ago(31));
    const oldRotated = await insertSession(userId, ago(45), ago(60));
    const recentlyExpired = await insertSession(userId, ago(29));
    const revokedButRecent = await insertSession(userId, ago(1), ago(10));

    const cleanup = new SessionsCleanupService(new DrizzleExpiredSessionsCleaner(db));
    // Lotes de 1 para recorrer el bucle contra la base de datos real.
    expect(await cleanup.purgeExpired(now, 1)).toBeGreaterThanOrEqual(2);

    const left = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    const leftIds = left.map((s) => s.id);
    expect(leftIds).not.toContain(old);
    expect(leftIds).not.toContain(oldRotated);
    expect(leftIds).toEqual(expect.arrayContaining([recentlyExpired, revokedButRecent]));
    // La sesión que abrió el registro sigue viva.
    expect(leftIds).toHaveLength(3);

    // Idempotente: una segunda pasada no encuentra nada de esta cuenta.
    await cleanup.purgeExpired(now);
    const again = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(inArray(sessions.id, leftIds));
    expect(again).toHaveLength(3);
  });
});

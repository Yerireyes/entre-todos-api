import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Family, FamilySummary } from '../../src/contracts/index.js';
import { DEFAULT_TASKS } from '../../src/domain/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { members, tasks } from '../../src/infrastructure/database/schema.js';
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

const json = <T>(res: { body: string }) => JSON.parse(res.body) as T;

/** Registra un usuario nuevo y devuelve su cabecera de autorización. */
async function signUp(name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(name.toLowerCase()), name, password: randomUUID() },
  });
  const { accessToken, user } = json<{ accessToken: string; user: { id: string } }>(res);
  return { userId: user.id, headers: { authorization: `Bearer ${accessToken}` } };
}

function createFamily(headers: Record<string, string>, payload: object) {
  return app.inject({ method: 'POST', url: '/api/v1/families', headers, payload });
}

describe('familias (e2e)', () => {
  it('exigen sesión', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/families/mine' });
    expect(res.statusCode).toBe(401);
  });

  it('crear: la familia nace con su admin, los valores por defecto y el catálogo base', async () => {
    const ana = await signUp('Ana');

    const res = await createFamily(ana.headers, {
      name: '  Casa Reyes ',
      timezone: 'America/Lima',
    });

    expect(res.statusCode).toBe(201);
    const family = json<Family>(res);
    expect(family).toMatchObject({
      name: 'Casa Reyes',
      timezone: 'America/Lima',
      weekStartsOn: 1,
      periodType: 'weekly',
      targetPoints: null,
      settings: { childLogsRequireApproval: true, adultsCanManageCatalog: false },
    });
    expect(family.members).toEqual([
      expect.objectContaining({
        displayName: 'Ana',
        role: 'admin',
        capacityPercent: 100,
        hasAccount: true,
        isMe: true,
        active: true,
      }),
    ]);

    const [catalog] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(tasks)
      .where(eq(tasks.familyId, family.id));
    expect(catalog?.count).toBe(DEFAULT_TASKS.length);
  });

  it('crear: valida los datos', async () => {
    const ana = await signUp('Ana');

    const res = await createFamily(ana.headers, {
      name: 'X',
      timezone: 'Lima',
      weekStartsOn: 7,
      periodType: 'daily',
    });

    expect(res.statusCode).toBe(400);
    expect(
      json<{ issues: Array<{ path: string }> }>(res)
        .issues.map((i) => i.path)
        .toSorted(),
    ).toEqual(['name', 'periodType', 'timezone', 'weekStartsOn']);
  });

  it('mis familias: vacía al principio y después con mi rol en cada una', async () => {
    const ana = await signUp('Ana');
    const empty = await app.inject({ method: 'GET', url: '/api/v1/families/mine', ...ana });
    expect(json<FamilySummary[]>(empty)).toEqual([]);

    const casa = json<Family>(await createFamily(ana.headers, { name: 'Casa', timezone: 'UTC' }));
    const playa = json<Family>(
      await createFamily(ana.headers, {
        name: 'Playa',
        timezone: 'Europe/Madrid',
        periodType: 'monthly',
      }),
    );

    const res = await app.inject({ method: 'GET', url: '/api/v1/families/mine', ...ana });
    expect(res.statusCode).toBe(200);
    expect(json<FamilySummary[]>(res)).toEqual([
      { id: casa.id, name: 'Casa', myMemberId: casa.members[0]!.id, myRole: 'admin' },
      { id: playa.id, name: 'Playa', myMemberId: playa.members[0]!.id, myRole: 'admin' },
    ]);
  });

  it('detalle: solo lo ven sus miembros activos', async () => {
    const ana = await signUp('Ana');
    const beto = await signUp('Beto');
    const family = json<Family>(await createFamily(ana.headers, { name: 'Casa', timezone: 'UTC' }));
    const url = `/api/v1/families/${family.id}`;

    const own = await app.inject({ method: 'GET', url, ...ana });
    expect(own.statusCode).toBe(200);
    expect(json<Family>(own)).toEqual(family);

    // Beto no es miembro: la familia "no existe" para él.
    expect((await app.inject({ method: 'GET', url, ...beto })).statusCode).toBe(404);

    // Beto se une como adulto: ya la ve, con su miembro marcado.
    await db
      .insert(members)
      .values({ familyId: family.id, userId: beto.userId, displayName: 'Beto', role: 'adult' });
    const seen = json<Family>(await app.inject({ method: 'GET', url, ...beto }));
    expect(seen.members.map((m) => [m.displayName, m.isMe])).toEqual([
      ['Ana', false],
      ['Beto', true],
    ]);

    // Dado de baja, deja de verla y desaparece de sus familias.
    await db
      .update(members)
      .set({ active: false })
      .where(and(eq(members.familyId, family.id), eq(members.userId, beto.userId)));
    expect((await app.inject({ method: 'GET', url, ...beto })).statusCode).toBe(404);
    const mine = await app.inject({ method: 'GET', url: '/api/v1/families/mine', ...beto });
    expect(json<FamilySummary[]>(mine)).toEqual([]);
  });

  it('detalle: 404 si no existe y 400 si el id no es un UUID', async () => {
    const ana = await signUp('Ana');
    const missing = await app.inject({
      method: 'GET',
      url: `/api/v1/families/${randomUUID()}`,
      ...ana,
    });
    expect(missing.statusCode).toBe(404);
    expect(json<{ message: string }>(missing).message).toBe('No encontramos esa familia');

    const invalid = await app.inject({ method: 'GET', url: '/api/v1/families/123', ...ana });
    expect(invalid.statusCode).toBe(400);
  });
});

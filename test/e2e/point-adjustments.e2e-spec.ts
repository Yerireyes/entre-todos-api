import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiError,
  Family,
  PeriodProgress,
  PointAdjustment,
  PointAdjustmentPage,
} from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { members } from '../../src/infrastructure/database/schema.js';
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
const code = (res: { body: string }) => json<ApiError>(res).code;
type Headers = Record<string, string>;

async function signUp(name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(name.toLowerCase()), name, password: randomUUID() },
  });
  const { accessToken, user } = json<{ accessToken: string; user: { id: string } }>(res);
  return { userId: user.id, headers: { authorization: `Bearer ${accessToken}` } as Headers };
}

/** Une a un usuario con cuenta a la familia con ese rol; devuelve su sesión y su miembro. */
async function join(familyId: string, name: string, role: 'adult' | 'child') {
  const user = await signUp(name);
  const [row] = await db
    .insert(members)
    .values({ familyId, userId: user.userId, displayName: name, role })
    .returning({ id: members.id });
  return { ...user, memberId: row!.id };
}

/** Ana (admin) con Beto (adulto) y Mateo (niño). */
async function family() {
  const ana = await signUp('Ana');
  const created = json<Family>(
    await app.inject({
      method: 'POST',
      url: '/api/v1/families',
      headers: ana.headers,
      payload: { name: 'Casa', timezone: 'America/Lima', targetPoints: 60 },
    }),
  );
  const base = `/api/v1/families/${created.id}`;
  return {
    ana: { ...ana, memberId: created.members[0]!.id },
    beto: await join(created.id, 'Beto', 'adult'),
    mateo: await join(created.id, 'Mateo', 'child'),
    url: `${base}/point-adjustments`,
    progressUrl: `${base}/periods/current`,
  };
}

const post = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'POST', url, headers, payload });
const get = (url: string, headers: Headers) => app.inject({ method: 'GET', url, headers });
const to = (memberId: string) => ({ memberId, points: 3, reason: 'Ayudó en la cocina' });

describe('ajustes de puntos (e2e)', () => {
  it('un admin da un bono y un descuento, que cuentan en el periodo en curso', async () => {
    const f = await family();

    const bonus = await post(f.url, f.ana.headers, {
      memberId: f.mateo.memberId,
      points: 7,
      reason: ' Ordenó el garaje sin que se lo pidieran ',
    });
    expect(bonus.statusCode).toBe(201);
    expect(json<PointAdjustment>(bonus)).toMatchObject({
      memberId: f.mateo.memberId,
      points: 7,
      reason: 'Ordenó el garaje sin que se lo pidieran',
      createdByMemberId: f.ana.memberId,
    });
    const discount = await post(f.url, f.ana.headers, {
      memberId: f.mateo.memberId,
      points: -2,
      reason: 'Dejó la ropa en el suelo',
    });
    expect(discount.statusCode).toBe(201);

    const progress = json<PeriodProgress>(await get(f.progressUrl, f.mateo.headers));
    const { period } = progress;
    expect(progress.members.find((m) => m.memberId === f.mateo.memberId)).toMatchObject({
      earnedPoints: 5,
      pendingPoints: 0,
    });
    const { effectiveAt } = json<PointAdjustment>(discount);
    expect(effectiveAt >= period.start && effectiveAt < period.end).toBe(true);

    // Cualquier miembro ve por qué cambiaron los puntos, del más reciente al más antiguo.
    const page = json<PointAdjustmentPage>(await get(f.url, f.mateo.headers));
    expect(page.items.map((a) => a.points)).toEqual([-2, 7]);
    expect(page.nextCursor).toBeNull();

    const zero = await post(f.url, f.ana.headers, {
      memberId: f.mateo.memberId,
      points: 0,
      reason: 'Nada',
    });
    expect(zero.statusCode).toBe(400);
  });

  it('solo un admin, nunca a sí mismo, y a un miembro activo de su familia', async () => {
    const f = await family();
    const other = await family();
    const outsider = await signUp('Zoe');

    for (const [headers, memberId] of [
      [f.beto.headers, f.mateo.memberId],
      [f.mateo.headers, f.beto.memberId],
      [f.ana.headers, f.ana.memberId],
    ] as const) {
      const res = await post(f.url, headers, to(memberId));
      expect({ status: res.statusCode, code: code(res) }).toEqual({
        status: 403,
        code: 'cannot_adjust_points',
      });
    }

    await db.update(members).set({ active: false }).where(eq(members.id, f.beto.memberId));
    for (const memberId of [f.beto.memberId, other.mateo.memberId]) {
      const res = await post(f.url, f.ana.headers, to(memberId));
      expect({ status: res.statusCode, code: code(res) }).toEqual({
        status: 404,
        code: 'member_not_found',
      });
    }

    const denied = await get(f.url, outsider.headers);
    expect({ status: denied.statusCode, code: code(denied) }).toEqual({
      status: 404,
      code: 'family_not_found',
    });
    expect(json<PointAdjustmentPage>(await get(f.url, f.ana.headers)).items).toEqual([]);
  });

  it('pagina el historial y filtra por miembro', async () => {
    const f = await family();
    for (const points of [1, 2, 3]) {
      await post(f.url, f.ana.headers, { memberId: f.mateo.memberId, points, reason: 'Bien' });
    }
    await post(f.url, f.ana.headers, { memberId: f.beto.memberId, points: 9, reason: 'Bien' });

    const mine = `${f.url}?memberId=${f.mateo.memberId}&limit=2`;
    const first = json<PointAdjustmentPage>(await get(mine, f.mateo.headers));
    expect(first.items.map((a) => a.points)).toEqual([3, 2]);
    const second = json<PointAdjustmentPage>(
      await get(`${mine}&cursor=${first.nextCursor}`, f.mateo.headers),
    );
    expect(second.items.map((a) => a.points)).toEqual([1]);
    expect(second.nextCursor).toBeNull();

    const all = json<PointAdjustmentPage>(await get(f.url, f.beto.headers));
    expect(all.items.map((a) => a.points)).toEqual([9, 3, 2, 1]);
  });
});

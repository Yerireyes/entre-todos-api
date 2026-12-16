import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiError, ClosedPeriodPage, Family } from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import {
  members,
  penalties,
  penaltyAssignments,
  periodResults,
} from '../../src/infrastructure/database/schema.js';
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
type Headers = Record<string, string>;
const DAY = 86_400_000;

async function signUp(name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(name.toLowerCase()), name, password: randomUUID() },
  });
  const { accessToken, user } = json<{ accessToken: string; user: { id: string } }>(res);
  return { userId: user.id, headers: { authorization: `Bearer ${accessToken}` } as Headers };
}

/** Ana (admin) con Beto (adulto, sin cuenta) y Mateo (niño, sin cuenta). */
async function family() {
  const ana = await signUp('Ana');
  const created = json<Family>(
    await app.inject({
      method: 'POST',
      url: '/api/v1/families',
      headers: ana.headers,
      payload: { name: 'Casa', timezone: 'America/Lima', targetPoints: 40 },
    }),
  );
  const [mateo, beto] = await db
    .insert(members)
    .values([
      { familyId: created.id, displayName: 'Mateo', role: 'child' },
      { familyId: created.id, displayName: 'Beto', role: 'adult' },
    ])
    .returning({ id: members.id });
  const [penalty] = await db
    .select({ id: penalties.id, name: penalties.name })
    .from(penalties)
    .where(eq(penalties.familyId, created.id))
    .limit(1);
  return {
    familyId: created.id,
    ana: { ...ana, memberId: created.members[0]!.id },
    betoId: beto!.id,
    mateoId: mateo!.id,
    penalty: penalty!,
    base: `/api/v1/families/${created.id}`,
  };
}

type Fam = Awaited<ReturnType<typeof family>>;

/** Cierra a mano la semana que empieza en `start`, como lo haría el worker. */
async function close(f: Fam, start: Date, earned: Record<string, number>) {
  const rows = await db
    .insert(periodResults)
    .values(
      Object.entries(earned).map(([memberId, earnedPoints]) => ({
        familyId: f.familyId,
        memberId,
        periodStart: start,
        periodEnd: new Date(start.getTime() + 7 * DAY),
        targetPoints: 15,
        earnedPoints,
        met: earnedPoints >= 15,
      })),
    )
    .returning({ id: periodResults.id, memberId: periodResults.memberId });
  return new Map(rows.map((row) => [row.memberId, row.id]));
}

const get = (url: string, headers: Headers) => app.inject({ method: 'GET', url, headers });
const week1 = new Date('2026-11-30T05:00:00.000Z');
const week2 = new Date('2026-12-07T05:00:00.000Z');

describe('historial de periodos (e2e)', () => {
  it('cada periodo con la meta, los puntos y las penitencias de cada miembro', async () => {
    const f = await family();
    await close(f, week1, { [f.mateoId]: 20, [f.ana.memberId]: 30, [f.betoId]: 16 });
    const results = await close(f, week2, { [f.mateoId]: 4, [f.ana.memberId]: 18, [f.betoId]: 15 });
    const [assignment] = await db
      .insert(penaltyAssignments)
      .values({
        familyId: f.familyId,
        memberId: f.mateoId,
        penaltyId: f.penalty.id,
        periodResultId: results.get(f.mateoId)!,
      })
      .returning({ id: penaltyAssignments.id });
    // Beto se da de baja después: su historial sigue ahí.
    await db.update(members).set({ active: false }).where(eq(members.id, f.betoId));

    const page = json<ClosedPeriodPage>(await get(`${f.base}/periods`, f.ana.headers));

    expect(page.nextCursor).toBeNull();
    expect(page.items.map((p) => p.start)).toEqual([week2.toISOString(), week1.toISOString()]);
    expect(page.items[0]).toEqual({
      start: week2.toISOString(),
      end: new Date(week2.getTime() + 7 * DAY).toISOString(),
      members: [
        { memberId: f.ana.memberId, targetPoints: 15, earnedPoints: 18, met: true, penalties: [] },
        { memberId: f.betoId, targetPoints: 15, earnedPoints: 15, met: true, penalties: [] },
        {
          memberId: f.mateoId,
          targetPoints: 15,
          earnedPoints: 4,
          met: false,
          penalties: [{ id: assignment!.id, name: f.penalty.name, status: 'pending' }],
        },
      ],
    });

    // Al resolver la penitencia, el historial muestra su estado actual.
    await app.inject({
      method: 'POST',
      url: `${f.base}/penalty-assignments/${assignment!.id}/resolve`,
      headers: f.ana.headers,
      payload: { resolution: 'forgiven' },
    });
    const after = json<ClosedPeriodPage>(await get(`${f.base}/periods`, f.ana.headers));
    expect(after.items[0]!.members[2]!.penalties[0]!.status).toBe('forgiven');
  });

  it('pagina por periodo y no mezcla familias', async () => {
    const f = await family();
    const other = await family();
    for (const start of [week1, week2, new Date(week2.getTime() + 7 * DAY)]) {
      await close(f, start, { [f.ana.memberId]: 20 });
    }
    await close(other, week1, { [other.ana.memberId]: 20 });

    const first = json<ClosedPeriodPage>(await get(`${f.base}/periods?limit=2`, f.ana.headers));
    expect(first.items).toHaveLength(2);
    const second = json<ClosedPeriodPage>(
      await get(`${f.base}/periods?limit=2&cursor=${first.nextCursor}`, f.ana.headers),
    );
    expect(second.items.map((p) => p.start)).toEqual([week1.toISOString()]);
    expect(second.nextCursor).toBeNull();
    expect(second.items[0]!.members.map((m) => m.memberId)).toEqual([f.ana.memberId]);
  });

  it('vacío sin periodos cerrados; 404 a quien no es miembro', async () => {
    const f = await family();
    const outsider = await signUp('Zoe');

    const empty = json<ClosedPeriodPage>(await get(`${f.base}/periods`, f.ana.headers));
    expect(empty).toEqual({ items: [], nextCursor: null });

    const denied = await get(`${f.base}/periods`, outsider.headers);
    expect(denied.statusCode).toBe(404);
    expect(json<ApiError>(denied).code).toBe('family_not_found');
  });
});

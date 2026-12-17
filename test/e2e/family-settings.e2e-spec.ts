import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Family, PeriodProgress } from '../../src/contracts/index.js';
import { DEFAULT_FAMILY_SETTINGS, familyPeriodAt } from '../../src/domain/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { families, members } from '../../src/infrastructure/database/schema.js';
import { DrizzlePeriodsRepository } from '../../src/modules/periods/infrastructure/drizzle-periods.repository.js';
import { createTestApp, ownerDb, uniqueEmail } from './app.js';

let app: NestFastifyApplication;
let db: Database;

beforeAll(async () => {
  app = await createTestApp();
  db = ownerDb();
});
afterAll(async () => {
  await app?.close();
});

type Headers = Record<string, string>;
const json = <T>(res: { body: string }) => JSON.parse(res.body) as T;
const code = (res: { body: string }) => json<{ code: string }>(res).code;

async function signUp(name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(name.toLowerCase()), name, password: randomUUID() },
  });
  const { accessToken, user } = json<{ accessToken: string; user: { id: string } }>(res);
  return { userId: user.id, headers: { authorization: `Bearer ${accessToken}` } };
}

/** Familia de Ana (admin) con meta 70, semanal de lunes en Lima, y Beto como adulto. */
async function family() {
  const ana = await signUp('Ana');
  const beto = await signUp('Beto');
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/families',
    headers: ana.headers,
    payload: { name: 'Casa Reyes', timezone: 'America/Lima', targetPoints: 70 },
  });
  const created = json<Family>(res);
  await db
    .insert(members)
    .values({ familyId: created.id, userId: beto.userId, displayName: 'Beto', role: 'adult' });
  return { id: created.id, url: `/api/v1/families/${created.id}`, ana, beto };
}

const patch = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'PATCH', url, headers, payload });

/** Fin de la semana en curso (lunes 00:00 en Lima): desde ahí vale un cambio programado. */
async function nextPeriodStart(familyId: string): Promise<string> {
  const [row] = await db.select().from(families).where(eq(families.id, familyId));
  const period = familyPeriodAt(
    {
      ...row!,
      weekStartsOn: 1,
      pendingChange: null,
    },
    new Date(),
  );
  return period.end.toISOString();
}

describe('editar la familia (e2e)', () => {
  it('el nombre y los ajustes cambian al momento', async () => {
    const f = await family();

    const res = await patch(f.url, f.ana.headers, {
      name: '  Los Reyes ',
      settings: { childLogsRequireApproval: false },
    });

    expect(res.statusCode).toBe(200);
    expect(json<Family>(res)).toMatchObject({
      name: 'Los Reyes',
      settings: { ...DEFAULT_FAMILY_SETTINGS, childLogsRequireApproval: false },
      targetPoints: 70,
      pendingChange: null,
    });
  });

  it('la meta y los periodos quedan programados para el próximo periodo, y se pueden anular', async () => {
    const f = await family();
    const effectiveFrom = await nextPeriodStart(f.id);

    const first = await patch(f.url, f.ana.headers, { targetPoints: 120 });
    expect(json<Family>(first)).toMatchObject({
      targetPoints: 70,
      pendingChange: { effectiveFrom, targetPoints: 120 },
    });

    // Se combina con lo programado; volver al valor vigente lo quita del cambio.
    await patch(f.url, f.ana.headers, { weekStartsOn: 4, periodType: 'biweekly' });
    const third = await patch(f.url, f.ana.headers, { targetPoints: 70 });
    expect(json<Family>(third).pendingChange).toEqual({
      effectiveFrom,
      weekStartsOn: 4,
      periodType: 'biweekly',
    });

    // Lo ve cualquier miembro.
    const seen = await app.inject({ method: 'GET', url: f.url, headers: f.beto.headers });
    expect(json<Family>(seen).pendingChange).toEqual(json<Family>(third).pendingChange);

    const cancel = await app.inject({
      method: 'DELETE',
      url: `${f.url}/pending-change`,
      headers: f.ana.headers,
    });
    expect(cancel.statusCode).toBe(204);
    const after = await app.inject({ method: 'GET', url: f.url, headers: f.ana.headers });
    expect(json<Family>(after)).toMatchObject({
      weekStartsOn: 1,
      periodType: 'weekly',
      pendingChange: null,
    });
  });

  it('valida el cuerpo: sin campos, mensual o meta fuera de rango → 400', async () => {
    const f = await family();
    for (const payload of [{}, { periodType: 'monthly' }, { targetPoints: -1 }, { name: 'A' }]) {
      const res = await patch(f.url, f.ana.headers, payload);
      expect({ payload, status: res.statusCode }).toEqual({ payload, status: 400 });
    }
  });

  it('solo un admin puede editarla; a quien no es miembro, 404', async () => {
    const f = await family();
    const notAdmin = await patch(f.url, f.beto.headers, { name: 'Otra' });
    expect([notAdmin.statusCode, code(notAdmin)]).toEqual([403, 'not_family_admin']);
    const cancel = await app.inject({
      method: 'DELETE',
      url: `${f.url}/pending-change`,
      headers: f.beto.headers,
    });
    expect(cancel.statusCode).toBe(403);

    const stranger = await signUp('Zoe');
    const res = await patch(f.url, stranger.headers, { name: 'Otra' });
    expect([res.statusCode, code(res)]).toEqual([404, 'family_not_found']);
  });

  it('concurrencia: dos ediciones a la vez se suman en el cambio programado', async () => {
    const f = await family();
    await db.update(members).set({ role: 'admin' }).where(eq(members.userId, f.beto.userId));

    // El test retiene la familia bloqueada mientras lanza las dos peticiones. Sin el bloqueo del
    // repositorio, ambas leerían que no hay nada programado y la segunda borraría lo de la primera.
    let requests!: Promise<unknown>;
    await db.transaction(async (tx) => {
      await tx
        .select({ id: families.id })
        .from(families)
        .where(eq(families.id, f.id))
        .for('update');
      requests = Promise.all([
        patch(f.url, f.ana.headers, { targetPoints: 120 }),
        patch(f.url, f.beto.headers, { weekStartsOn: 4 }),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    await requests;

    const seen = json<Family>(
      await app.inject({ method: 'GET', url: f.url, headers: f.ana.headers }),
    );
    expect(seen.pendingChange).toMatchObject({ targetPoints: 120, weekStartsOn: 4 });
  });
});

/** Programa un cambio que entró en vigor hace un minuto (el worker aún no lo aplicó). */
async function dueChange(familyId: string, change: object) {
  const effectiveFrom = new Date(Date.now() - 60_000).toISOString();
  await db
    .update(families)
    .set({ pendingChange: { effectiveFrom, ...change } })
    .where(eq(families.id, familyId));
  return effectiveFrom;
}

/** Día de la semana de hoy en Lima (0 = domingo). */
function limaWeekday(): number {
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    weekday: 'short',
  }).format(new Date());
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(day);
}

describe('cambio programado ya en vigor (e2e)', () => {
  it('el progreso ya usa la meta nueva y la familia la muestra aplicada', async () => {
    const f = await family();
    await dueChange(f.id, { targetPoints: 140 });

    const progress = await app.inject({
      method: 'GET',
      url: `${f.url}/periods/current`,
      headers: f.ana.headers,
    });
    expect(json<PeriodProgress>(progress).familyTargetPoints).toBe(140);

    const seen = await app.inject({ method: 'GET', url: f.url, headers: f.ana.headers });
    expect(json<Family>(seen)).toMatchObject({ targetPoints: 140, pendingChange: null });
  });

  it('un cambio de día de inicio abre un periodo de transición con la meta proporcional', async () => {
    const f = await family();
    // Semanas que empiezan dentro de 3 días (en Lima): la transición dura entre 2 y 3 días.
    const effectiveFrom = await dueChange(f.id, { weekStartsOn: (limaWeekday() + 3) % 7 });

    const progress = json<PeriodProgress>(
      await app.inject({ method: 'GET', url: `${f.url}/periods/current`, headers: f.ana.headers }),
    );
    expect(progress.period.start).toBe(effectiveFrom);
    expect(progress.familyTargetPoints).toBeGreaterThanOrEqual(20);
    expect(progress.familyTargetPoints).toBeLessThanOrEqual(30);
  });

  it('hasta que el worker lo aplique no se programa otro ni se anula (409); el nombre sí cambia', async () => {
    const f = await family();
    await dueChange(f.id, { targetPoints: 140 });

    const res = await patch(f.url, f.ana.headers, { targetPoints: 90 });
    expect([res.statusCode, code(res)]).toEqual([409, 'period_change_in_progress']);
    const cancel = await app.inject({
      method: 'DELETE',
      url: `${f.url}/pending-change`,
      headers: f.ana.headers,
    });
    expect([cancel.statusCode, code(cancel)]).toEqual([409, 'period_change_in_progress']);

    const renamed = await patch(f.url, f.ana.headers, { name: 'Los Reyes' });
    expect(json<Family>(renamed)).toMatchObject({ name: 'Los Reyes', targetPoints: 140 });
  });

  it('el worker lee el cambio programado y lo aplica solo si sigue siendo el mismo', async () => {
    const f = await family();
    const effectiveFrom = await dueChange(f.id, { weekStartsOn: 4 });
    const repository = new DrizzlePeriodsRepository(db);

    const listed = (await repository.listFamilies()).find((item) => item.id === f.id);
    expect(listed?.pendingChange).toEqual({
      weekStartsOn: 4,
      effectiveFrom: new Date(effectiveFrom),
    });

    const applied = {
      timezone: 'America/Lima',
      weekStartsOn: 4 as const,
      periodType: 'weekly' as const,
      targetPoints: 70,
      periodAnchor: new Date(effectiveFrom),
      periodsSince: new Date(effectiveFrom),
    };
    // Con otra fecha (el cambio ya no es ese) no hace nada.
    await repository.applyPendingChange(f.id, new Date(0), applied);
    const [untouched] = await db.select().from(families).where(eq(families.id, f.id));
    expect(untouched).toMatchObject({ weekStartsOn: 1, pendingChange: { weekStartsOn: 4 } });

    await repository.applyPendingChange(f.id, new Date(effectiveFrom), applied);
    const [row] = await db.select().from(families).where(eq(families.id, f.id));
    expect(row).toMatchObject({
      weekStartsOn: 4,
      periodsSince: new Date(effectiveFrom),
      pendingChange: null,
    });
  });
});

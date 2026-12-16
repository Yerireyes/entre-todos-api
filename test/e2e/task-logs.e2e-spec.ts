import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiError,
  Family,
  FamilyCatalog,
  PeriodProgress,
  TaskLog,
  TaskLogPage,
} from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { members, taskLogs } from '../../src/infrastructure/database/schema.js';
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
type Response = { statusCode: number; body: string };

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

/** Ana (admin) crea una familia con meta 70; se unen Beto (adulto) y Mateo (niño). */
async function family() {
  const ana = await signUp('Ana');
  const created = json<Family>(
    await app.inject({
      method: 'POST',
      url: '/api/v1/families',
      headers: ana.headers,
      payload: { name: 'Casa', timezone: 'America/Lima', targetPoints: 70 },
    }),
  );
  const base = `/api/v1/families/${created.id}`;
  const beto = await join(created.id, 'Beto', 'adult');
  const mateo = await join(created.id, 'Mateo', 'child');
  const catalog = json<FamilyCatalog>(
    await app.inject({ method: 'GET', url: `${base}/catalog`, headers: ana.headers }),
  );
  const task = (name: string) => catalog.tasks.find((t) => t.name === name)!;
  return {
    familyId: created.id,
    ana: { ...ana, memberId: created.members[0]!.id },
    beto,
    mateo,
    logsUrl: `${base}/task-logs`,
    progressUrl: `${base}/periods/current`,
    tasksUrl: `${base}/tasks`,
    barrer: task('Barrer la sala'),
    basura: task('Sacar la basura'),
  };
}

const post = (url: string, headers: Headers, payload: object) =>
  app.inject({ method: 'POST', url, headers, payload });
const get = (url: string, headers: Headers) => app.inject({ method: 'GET', url, headers });
const review = (logsUrl: string, logId: string, headers: Headers, status: string) =>
  post(`${logsUrl}/${logId}/review`, headers, { status });

describe('registros de tareas (e2e)', () => {
  it('registrar: los puntos quedan congelados aunque la tarea cambie después', async () => {
    const f = await family();

    const res = await post(f.logsUrl, f.beto.headers, { taskId: f.barrer.id, note: 'Con escoba' });

    expect(res.statusCode).toBe(201);
    const log = json<TaskLog>(res);
    expect(log).toMatchObject({
      taskName: 'Barrer la sala',
      doneByMemberId: f.beto.memberId,
      loggedByMemberId: f.beto.memberId,
      pointsAwarded: f.barrer.points,
      note: 'Con escoba',
      status: 'approved',
      reviewedByMemberId: null,
    });

    await app.inject({
      method: 'PATCH',
      url: `${f.tasksUrl}/${f.barrer.id}`,
      headers: f.ana.headers,
      payload: { points: 9 },
    });
    const page = json<TaskLogPage>(await get(f.logsUrl, f.ana.headers));
    expect(page.items.map((l) => l.pointsAwarded)).toEqual([f.barrer.points]);
  });

  it('un niño queda pendiente hasta que un adulto lo aprueba; el progreso lo refleja', async () => {
    const f = await family();

    const pending = json<TaskLog>(await post(f.logsUrl, f.mateo.headers, { taskId: f.basura.id }));
    expect(pending.status).toBe('pending');

    const before = json<PeriodProgress>(await get(f.progressUrl, f.mateo.headers));
    const mateoBefore = before.members.find((m) => m.memberId === f.mateo.memberId)!;
    expect(mateoBefore).toMatchObject({ earnedPoints: 0, pendingPoints: f.basura.points });

    const own = await review(f.logsUrl, pending.id, f.mateo.headers, 'approved');
    expect(own.statusCode).toBe(403);
    expect(code(own)).toBe('cannot_review_task_log');

    const approved = await review(f.logsUrl, pending.id, f.beto.headers, 'approved');
    expect(approved.statusCode).toBe(200);
    expect(json<TaskLog>(approved)).toMatchObject({
      status: 'approved',
      reviewedByMemberId: f.beto.memberId,
    });

    const after = json<PeriodProgress>(await get(f.progressUrl, f.ana.headers));
    expect(after.members.find((m) => m.memberId === f.mateo.memberId)).toMatchObject({
      earnedPoints: f.basura.points,
      pendingPoints: 0,
    });

    const again = await review(f.logsUrl, pending.id, f.ana.headers, 'rejected');
    expect(again.statusCode).toBe(409);
    expect(code(again)).toBe('task_log_already_reviewed');
  });

  it('progreso: metas por capacidad en el orden de la familia y periodo en Lima', async () => {
    const f = await family();

    const progress = json<PeriodProgress>(await get(f.progressUrl, f.beto.headers));

    expect(progress.familyTargetPoints).toBe(70);
    expect(progress.members.map((m) => m.memberId)).toEqual([
      f.ana.memberId,
      f.beto.memberId,
      f.mateo.memberId,
    ]);
    expect(progress.members.reduce((sum, m) => sum + m.targetPoints, 0)).toBe(70);
    // Semana que empieza el lunes a medianoche de Lima (UTC-5).
    const start = new Date(progress.period.start);
    expect(start.getUTCDay()).toBe(1);
    expect(start.getUTCHours()).toBe(5);
    expect(new Date(progress.period.end).getTime() - start.getTime()).toBe(7 * 86_400_000);
  });

  it('permisos: un niño no registra por otro; un adulto sí, y queda aprobado', async () => {
    const f = await family();
    const outsider = await signUp('Zoe');

    const denied = await post(f.logsUrl, f.mateo.headers, {
      taskId: f.barrer.id,
      doneByMemberId: f.beto.memberId,
    });
    expect(denied.statusCode).toBe(403);
    expect(code(denied)).toBe('cannot_log_for_member');

    const forMateo = await post(f.logsUrl, f.beto.headers, {
      taskId: f.barrer.id,
      doneByMemberId: f.mateo.memberId,
    });
    expect(forMateo.statusCode).toBe(201);
    expect(json<TaskLog>(forMateo)).toMatchObject({
      doneByMemberId: f.mateo.memberId,
      loggedByMemberId: f.beto.memberId,
      status: 'approved',
    });

    for (const res of [
      await post(f.logsUrl, outsider.headers, { taskId: f.barrer.id }),
      await get(f.logsUrl, outsider.headers),
      await get(f.progressUrl, outsider.headers),
    ]) {
      expect(res.statusCode).toBe(404);
      expect(code(res)).toBe('family_not_found');
    }
  });

  it('registrar: tarea desactivada o ajena, miembro inexistente y fechas fuera del periodo', async () => {
    const f = await family();
    const other = await family();
    const { period } = json<PeriodProgress>(await get(f.progressUrl, f.ana.headers));

    await app.inject({
      method: 'PATCH',
      url: `${f.tasksUrl}/${f.basura.id}`,
      headers: f.ana.headers,
      payload: { active: false },
    });
    const cases: Array<[object, number, string | undefined]> = [
      [{ taskId: f.basura.id }, 409, 'task_inactive'],
      [{ taskId: other.barrer.id }, 404, 'task_not_found'],
      [{ taskId: f.barrer.id, doneByMemberId: other.ana.memberId }, 404, 'member_not_found'],
      [
        { taskId: f.barrer.id, doneAt: new Date(Date.parse(period.start) - 1).toISOString() },
        422,
        'log_outside_period',
      ],
      [
        { taskId: f.barrer.id, doneAt: new Date(Date.now() + 86_400_000).toISOString() },
        400,
        undefined,
      ],
    ];
    for (const [payload, status, errorCode] of cases) {
      const res = await post(f.logsUrl, f.ana.headers, payload);
      expect({ payload, status: res.statusCode }).toEqual({ payload, status });
      expect(code(res)).toBe(errorCode);
    }
    expect(json<TaskLogPage>(await get(f.logsUrl, f.ana.headers)).items).toHaveLength(0);
  });

  it('historial: paginado por cursor del más reciente al más antiguo, con filtros', async () => {
    const f = await family();
    const { period } = json<PeriodProgress>(await get(f.progressUrl, f.ana.headers));
    // Instantes al principio del periodo en curso: siempre válidos y en el pasado.
    const at = (ms: number) => new Date(Date.parse(period.start) + ms).toISOString();
    for (const [ms, who] of [
      [1, f.beto],
      [2, f.mateo],
      [3, f.beto],
    ] as const) {
      await post(f.logsUrl, who.headers, { taskId: f.barrer.id, doneAt: at(ms) });
    }

    const first = json<TaskLogPage>(await get(`${f.logsUrl}?limit=2`, f.ana.headers));
    expect(first.items.map((l) => l.doneAt)).toEqual([at(3), at(2)]);
    const second = json<TaskLogPage>(
      await get(`${f.logsUrl}?limit=2&cursor=${first.nextCursor}`, f.ana.headers),
    );
    expect(second.items.map((l) => l.doneAt)).toEqual([at(1)]);
    expect(second.nextCursor).toBeNull();

    const pending = json<TaskLogPage>(await get(`${f.logsUrl}?status=pending`, f.beto.headers));
    expect(pending.items.map((l) => l.doneByMemberId)).toEqual([f.mateo.memberId]);
    const ofBeto = json<TaskLogPage>(
      await get(`${f.logsUrl}?memberId=${f.beto.memberId}`, f.beto.headers),
    );
    expect(ofBeto.items).toHaveLength(2);

    const invalid = await get(`${f.logsUrl}?cursor=nope&limit=500`, f.ana.headers);
    expect(invalid.statusCode).toBe(400);
    expect(
      json<ApiError>(invalid)
        .issues!.map((i) => i.path)
        .toSorted(),
    ).toEqual(['cursor', 'limit']);
  });

  it('concurrencia: dos adultos revisan a la vez el mismo registro y solo uno decide', async () => {
    const f = await family();
    const log = json<TaskLog>(await post(f.logsUrl, f.mateo.headers, { taskId: f.barrer.id }));

    // El test retiene el registro bloqueado mientras llegan las dos revisiones. Sin el bloqueo
    // del repositorio, ambas verían `pending` y la última pisaría a la primera.
    let requests!: Promise<[Response, Response]>;
    await db.transaction(async (tx) => {
      await tx
        .select({ id: taskLogs.id })
        .from(taskLogs)
        .where(eq(taskLogs.id, log.id))
        .for('update');
      requests = Promise.all([
        review(f.logsUrl, log.id, f.ana.headers, 'approved'),
        review(f.logsUrl, log.id, f.beto.headers, 'rejected'),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const results = await requests;

    expect(results.map((r) => r.statusCode).toSorted()).toEqual([200, 409]);
    const winner = json<TaskLog>(results.find((r) => r.statusCode === 200)!);
    const [row] = await db.select().from(taskLogs).where(eq(taskLogs.id, log.id));
    expect(row!.status).toBe(winner.status);
    expect(row!.reviewedByMemberId).toBe(winner.reviewedByMemberId);
  });
});

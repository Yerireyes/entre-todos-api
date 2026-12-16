import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Family } from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { DATABASE } from '../../src/infrastructure/database/database.module.js';
import { runWithUserContext } from '../../src/infrastructure/database/request-context.js';
import {
  families,
  memberInvites,
  members,
  penalties,
  penaltyAssignments,
  penaltyRules,
  periodResults,
  pointAdjustments,
  taskCategories,
  taskLogs,
  tasks,
} from '../../src/infrastructure/database/schema.js';
import { createTestApp, ownerDb, uniqueEmail } from './app.js';

let app: NestFastifyApplication;
/** Como la API: rol restringido, con las políticas de Row-Level Security. */
let apiDb: Database;
/** Como dueño de las tablas, para preparar los datos. */
let owner: Database;

beforeAll(async () => {
  app = await createTestApp();
  apiDb = app.get<Database>(DATABASE);
  owner = ownerDb();
});
afterAll(async () => {
  await app?.close();
});

const json = <T>(res: { body: string }) => JSON.parse(res.body) as T;

/** Crea una cuenta y una familia por la API. */
async function familyOf(name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(name.toLowerCase()), name, password: randomUUID() },
  });
  const { accessToken, user } = json<{ accessToken: string; user: { id: string } }>(res);
  const family = json<Family>(
    await app.inject({
      method: 'POST',
      url: '/api/v1/families',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { name: `Casa de ${name}`, timezone: 'America/Lima' },
    }),
  );
  return { userId: user.id, familyId: family.id, adminId: family.members[0]!.id };
}

/** La familia de Bruno, con al menos una fila en cada tabla de familia. */
async function populatedFamily() {
  const bruno = await familyOf('Bruno');
  const { familyId, adminId } = bruno;
  const [child] = await owner
    .insert(members)
    .values({ familyId, displayName: 'Nina', role: 'child' })
    .returning({ id: members.id });
  const [task] = await owner
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.familyId, familyId))
    .limit(1);
  const [penalty] = await owner
    .select({ id: penalties.id })
    .from(penalties)
    .where(eq(penalties.familyId, familyId))
    .limit(1);
  const now = new Date();
  await owner.insert(memberInvites).values({
    memberId: child!.id,
    tokenHash: randomUUID(),
    expiresAt: new Date(now.getTime() + 86_400_000),
  });
  await owner.insert(taskLogs).values({
    familyId,
    taskId: task!.id,
    doneByMemberId: child!.id,
    loggedByMemberId: adminId,
    pointsAwarded: 10,
    doneAt: now,
  });
  await owner
    .insert(pointAdjustments)
    .values({ familyId, memberId: child!.id, points: 5, reason: 'Bono de prueba' });
  const [result] = await owner
    .insert(periodResults)
    .values({
      familyId,
      memberId: child!.id,
      periodStart: new Date('2026-11-30T05:00:00Z'),
      periodEnd: new Date('2026-12-07T05:00:00Z'),
      targetPoints: 20,
      earnedPoints: 5,
      met: false,
    })
    .returning({ id: periodResults.id });
  await owner.insert(penaltyAssignments).values({
    familyId,
    memberId: child!.id,
    penaltyId: penalty!.id,
    periodResultId: result!.id,
  });
  return { ...bruno, memberIds: [adminId, child!.id] };
}

/** Las 10 tablas con `family_id` (o `id`, en `families`), leídas sin ningún filtro. */
const familyColumns = {
  families: () => apiDb.select({ familyId: families.id }).from(families),
  members: () => apiDb.select({ familyId: members.familyId }).from(members),
  task_categories: () => apiDb.select({ familyId: taskCategories.familyId }).from(taskCategories),
  tasks: () => apiDb.select({ familyId: tasks.familyId }).from(tasks),
  task_logs: () => apiDb.select({ familyId: taskLogs.familyId }).from(taskLogs),
  point_adjustments: () =>
    apiDb.select({ familyId: pointAdjustments.familyId }).from(pointAdjustments),
  penalties: () => apiDb.select({ familyId: penalties.familyId }).from(penalties),
  penalty_rules: () => apiDb.select({ familyId: penaltyRules.familyId }).from(penaltyRules),
  period_results: () => apiDb.select({ familyId: periodResults.familyId }).from(periodResults),
  penalty_assignments: () =>
    apiDb.select({ familyId: penaltyAssignments.familyId }).from(penaltyAssignments),
};

/** Familias que ve `userId` en cada tabla, y los miembros de las invitaciones que ve. */
function visibleTo(userId: string) {
  return runWithUserContext(apiDb, userId, async () => {
    const byTable: Record<string, Set<string>> = {};
    for (const [table, read] of Object.entries(familyColumns)) {
      byTable[table] = new Set((await read()).map((row) => row.familyId));
    }
    // `member_invites` no tiene `family_id`: se mira de qué miembros son, sin unir con `members`
    // (la unión ya filtraría por la política de `members` y escondería un fallo de la suya).
    const invites = await apiDb.select({ memberId: memberInvites.memberId }).from(memberInvites);
    return { byTable, inviteMemberIds: new Set(invites.map((row) => row.memberId)) };
  });
}

describe('Row-Level Security (e2e)', () => {
  it('cada usuario solo ve filas de sus familias en las 11 tablas, aunque la consulta no filtre', async () => {
    const ana = await familyOf('Ana');
    const bruno = await populatedFamily();

    const seenByAna = await visibleTo(ana.userId);
    for (const [table, familyIds] of Object.entries(seenByAna.byTable)) {
      // El nombre de la tabla va en el objeto para que el fallo diga cuál es.
      expect({ table, seesBruno: familyIds.has(bruno.familyId) }).toEqual({
        table,
        seesBruno: false,
      });
    }
    const brunoInvites = bruno.memberIds.filter((id) => seenByAna.inviteMemberIds.has(id));
    expect({ table: 'member_invites', brunoInvites }).toEqual({
      table: 'member_invites',
      brunoInvites: [],
    });
    // Las políticas no esconden todo: Ana sí ve lo de su familia.
    for (const table of ['families', 'members', 'task_categories', 'tasks', 'penalties']) {
      expect({ table, familyIds: seenByAna.byTable[table] }).toEqual({
        table,
        familyIds: new Set([ana.familyId]),
      });
    }

    const seenByBruno = await visibleTo(bruno.userId);
    for (const [table, familyIds] of Object.entries(seenByBruno.byTable)) {
      expect({ table, familyIds }).toEqual({ table, familyIds: new Set([bruno.familyId]) });
    }
    expect(seenByBruno.inviteMemberIds.size).toBe(1);
  });

  it('no se puede escribir en una familia ajena', async () => {
    const ana = await familyOf('Ana');
    const bruno = await populatedFamily();
    const [brunoTask] = await owner
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.familyId, bruno.familyId))
      .limit(1);

    // Insertar: la política lo rechaza.
    await expect(
      runWithUserContext(apiDb, ana.userId, () =>
        apiDb.insert(tasks).values({ familyId: bruno.familyId, name: 'Colarse', points: 5 }),
      ),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('row-level security') },
    });

    // Cambiar o borrar: las filas ajenas no existen para Ana.
    const touched = await runWithUserContext(apiDb, ana.userId, async () => ({
      updated: await apiDb
        .update(tasks)
        .set({ points: 99 })
        .where(eq(tasks.id, brunoTask!.id))
        .returning({ id: tasks.id }),
      deleted: await apiDb
        .delete(taskLogs)
        .where(eq(taskLogs.familyId, bruno.familyId))
        .returning({ id: taskLogs.id }),
    }));
    expect(touched).toEqual({ updated: [], deleted: [] });

    // Mover una fila propia a la familia de Bruno tampoco.
    const [anaTask] = await owner
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.familyId, ana.familyId))
      .limit(1);
    await expect(
      runWithUserContext(apiDb, ana.userId, () =>
        apiDb.update(tasks).set({ familyId: bruno.familyId }).where(eq(tasks.id, anaTask!.id)),
      ),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('row-level security') },
    });

    const [unchanged] = await owner.select().from(tasks).where(eq(tasks.id, brunoTask!.id));
    expect(unchanged!.points).not.toBe(99);
  });

  it('sin contexto no se ve ninguna familia', async () => {
    await familyOf('Ana');
    const [{ total }] = (await owner.execute<{ total: number }>(
      sql`select count(*)::int as total from families`,
    )) as unknown as [{ total: number }];
    expect(total).toBeGreaterThan(0);

    await expect(apiDb.select({ id: families.id }).from(families)).resolves.toEqual([]);
  });

  it('un miembro dado de baja deja de ver la familia', async () => {
    const bruno = await populatedFamily();
    const carla = await familyOf('Carla');
    const [member] = await owner
      .insert(members)
      .values({ familyId: bruno.familyId, userId: carla.userId, displayName: 'Carla' })
      .returning({ id: members.id });

    expect((await visibleTo(carla.userId)).byTable.families).toEqual(
      new Set([carla.familyId, bruno.familyId]),
    );

    await owner.update(members).set({ active: false }).where(eq(members.id, member!.id));
    expect((await visibleTo(carla.userId)).byTable.families).toEqual(new Set([carla.familyId]));
  });
});

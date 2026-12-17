import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  FamilyNotFoundError,
  MemberNotFoundError,
  TaskNotFoundError,
} from '../../../application/errors.js';
import { DEFAULT_FAMILY_SETTINGS, type MemberRole } from '../../../domain/index.js';
import { PeriodProgressService } from './period-progress.service.js';
import {
  CannotLogForMemberError,
  CannotReviewTaskLogError,
  LogOutsidePeriodError,
  TaskInactiveError,
  TaskLogAlreadyReviewedError,
  TaskLogNotFoundError,
} from './task-logs.errors.js';
import { TaskLogsService } from './task-logs.service.js';
import {
  FixedClock,
  InMemoryFamilyContexts,
  InMemoryPeriodPoints,
  InMemoryTaskLogs,
} from './testing/in-memory.js';

const familyId = randomUUID();
const ana = { userId: randomUUID(), memberId: randomUUID() };
const beto = { userId: randomUUID(), memberId: randomUUID() };
const mateo = { userId: randomUUID(), memberId: randomUUID() };
const barrer = randomUUID();

/** Semana de la familia (Lima, empieza el lunes) que contiene el reloj de los tests. */
const week = { start: '2026-12-14T05:00:00.000Z', end: '2026-12-21T05:00:00.000Z' };

let families: InMemoryFamilyContexts;
let logs: InMemoryTaskLogs;
let points: InMemoryPeriodPoints;
let clock: FixedClock;
let service: TaskLogsService;

function join(person: { userId: string; memberId: string }, role: MemberRole) {
  families.grant(familyId, person.userId, {
    actor: { memberId: person.memberId, role },
    settings: { ...DEFAULT_FAMILY_SETTINGS },
    targetPoints: 70,
    periodType: 'weekly',
    timezone: 'America/Lima',
    weekStartsOn: 1,
    periodAnchor: null,
    periodsSince: null,
    pendingChange: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
  });
  logs.members.set(person.memberId, { familyId, active: true });
}

beforeEach(() => {
  families = new InMemoryFamilyContexts();
  logs = new InMemoryTaskLogs();
  points = new InMemoryPeriodPoints();
  clock = new FixedClock();
  service = new TaskLogsService(families, logs, clock);
  join(ana, 'admin');
  join(beto, 'adult');
  join(mateo, 'child');
  logs.tasks.set(barrer, { familyId, name: 'Barrer la sala', points: 3, active: true });
});

describe('TaskLogsService', () => {
  describe('registrar', () => {
    it('una tarea propia, ahora, con los puntos de la tarea en ese momento', async () => {
      const log = await service.create(beto.userId, familyId, { taskId: barrer });

      expect(log).toMatchObject({
        taskId: barrer,
        taskName: 'Barrer la sala',
        doneByMemberId: beto.memberId,
        loggedByMemberId: beto.memberId,
        pointsAwarded: 3,
        doneAt: clock.current.toISOString(),
        note: null,
        status: 'approved',
      });

      // Editar la tarea después no cambia el registro.
      logs.tasks.get(barrer)!.points = 9;
      const [stored] = await logs.list(familyId, {}, null, 10);
      expect(stored!.pointsAwarded).toBe(3);
    });

    it('lo de un niño queda pendiente; si lo registra un adulto por él, no', async () => {
      const own = await service.create(mateo.userId, familyId, { taskId: barrer });
      expect(own.status).toBe('pending');

      const byAdult = await service.create(beto.userId, familyId, {
        taskId: barrer,
        doneByMemberId: mateo.memberId,
        note: 'Lo vi barrer',
      });
      expect(byAdult).toMatchObject({
        doneByMemberId: mateo.memberId,
        loggedByMemberId: beto.memberId,
        status: 'approved',
        note: 'Lo vi barrer',
      });
    });

    it('sin aprobación de por medio si la familia no la pide', async () => {
      families.entries.get(`${familyId}:${mateo.userId}`)!.settings.childLogsRequireApproval =
        false;
      const log = await service.create(mateo.userId, familyId, { taskId: barrer });
      expect(log.status).toBe('approved');
    });

    it('rechaza lo que no cumple las reglas', async () => {
      const create = (userId: string, body: object) =>
        service.create(userId, familyId, { taskId: barrer, ...body });

      await expect(create(mateo.userId, { doneByMemberId: beto.memberId })).rejects.toBeInstanceOf(
        CannotLogForMemberError,
      );
      await expect(create(beto.userId, { doneByMemberId: randomUUID() })).rejects.toBeInstanceOf(
        MemberNotFoundError,
      );
      await expect(create(beto.userId, { taskId: randomUUID() })).rejects.toBeInstanceOf(
        TaskNotFoundError,
      );
      await expect(create(beto.userId, { doneAt: '2026-12-14T04:59:59Z' })).rejects.toBeInstanceOf(
        LogOutsidePeriodError,
      );
      logs.tasks.get(barrer)!.active = false;
      await expect(create(beto.userId, {})).rejects.toBeInstanceOf(TaskInactiveError);
      await expect(
        service.create(randomUUID(), familyId, { taskId: barrer }),
      ).rejects.toBeInstanceOf(FamilyNotFoundError);
      expect(logs.logs).toHaveLength(0);
    });

    it('acepta una fecha anterior si cae en el periodo en curso', async () => {
      const log = await service.create(beto.userId, familyId, {
        taskId: barrer,
        doneAt: '2026-12-14T00:00:00-05:00',
      });
      expect(log.doneAt).toBe(week.start);
    });
  });

  describe('historial', () => {
    it('pagina del más reciente al más antiguo y filtra', async () => {
      for (const hour of [10, 11, 12]) {
        clock.current = new Date(`2026-12-16T${hour}:00:00Z`);
        await service.create(hour === 11 ? mateo.userId : beto.userId, familyId, {
          taskId: barrer,
        });
      }
      const page = (cursor?: string) =>
        service.list(ana.userId, familyId, { limit: 2, ...(cursor ? { cursor } : {}) });

      const first = await page();
      expect(first.items.map((l) => l.doneAt.slice(11, 13))).toEqual(['12', '11']);
      expect(first.nextCursor).not.toBeNull();
      const second = await page(first.nextCursor!);
      expect(second.items.map((l) => l.doneAt.slice(11, 13))).toEqual(['10']);
      expect(second.nextCursor).toBeNull();

      const pending = await service.list(ana.userId, familyId, { limit: 30, status: 'pending' });
      expect(pending.items.map((l) => l.doneByMemberId)).toEqual([mateo.memberId]);
      const ofBeto = await service.list(ana.userId, familyId, {
        limit: 30,
        memberId: beto.memberId,
      });
      expect(ofBeto.items).toHaveLength(2);
    });
  });

  describe('revisar', () => {
    it('un adulto aprueba o rechaza lo pendiente de un niño', async () => {
      const log = await service.create(mateo.userId, familyId, { taskId: barrer });

      const approved = await service.review(beto.userId, familyId, log.id, { status: 'approved' });

      expect(approved).toMatchObject({
        status: 'approved',
        reviewedByMemberId: beto.memberId,
        reviewedAt: clock.current.toISOString(),
      });
      await expect(
        service.review(ana.userId, familyId, log.id, { status: 'rejected' }),
      ).rejects.toBeInstanceOf(TaskLogAlreadyReviewedError);
    });

    it('ni el niño ni quien hizo la tarea revisan; un registro ajeno da 404', async () => {
      const log = await service.create(mateo.userId, familyId, { taskId: barrer });
      await expect(
        service.review(mateo.userId, familyId, log.id, { status: 'approved' }),
      ).rejects.toBeInstanceOf(CannotReviewTaskLogError);

      const own = await service.create(beto.userId, familyId, { taskId: barrer });
      logs.logs.find((l) => l.id === own.id)!.status = 'pending';
      await expect(
        service.review(beto.userId, familyId, own.id, { status: 'approved' }),
      ).rejects.toBeInstanceOf(CannotReviewTaskLogError);

      await expect(
        service.review(beto.userId, familyId, randomUUID(), { status: 'approved' }),
      ).rejects.toBeInstanceOf(TaskLogNotFoundError);
    });
  });
});

describe('PeriodProgressService', () => {
  it('meta y puntos de cada miembro en el periodo en curso, en el orden de la familia', async () => {
    const progress = new PeriodProgressService(families, points, clock);
    points.data = {
      members: [
        {
          memberId: mateo.memberId,
          role: 'child',
          capacityPercent: 40,
          targetPoints: null,
          createdAt: new Date(3),
        },
        {
          memberId: beto.memberId,
          role: 'adult',
          capacityPercent: 100,
          targetPoints: null,
          createdAt: new Date(2),
        },
        {
          memberId: ana.memberId,
          role: 'admin',
          capacityPercent: 100,
          targetPoints: 10,
          createdAt: new Date(1),
        },
      ],
      earned: [{ memberId: beto.memberId, points: 50 }],
      pending: [{ memberId: mateo.memberId, points: 3 }],
    };

    const result = await progress.current(beto.userId, familyId);

    expect(result.period).toEqual(week);
    expect(points.requested[0]).toEqual({ start: new Date(week.start), end: new Date(week.end) });
    expect(result.familyTargetPoints).toBe(70);
    // 70 - 10 fijos = 60 por capacidad: 43 para Beto (100) y 17 para Mateo (40).
    expect(result.members).toEqual([
      { memberId: ana.memberId, targetPoints: 10, earnedPoints: 0, pendingPoints: 0, met: false },
      { memberId: beto.memberId, targetPoints: 43, earnedPoints: 50, pendingPoints: 0, met: true },
      { memberId: mateo.memberId, targetPoints: 17, earnedPoints: 0, pendingPoints: 3, met: false },
    ]);
  });

  it('404 si no es miembro', async () => {
    const progress = new PeriodProgressService(families, points, clock);
    await expect(progress.current(randomUUID(), familyId)).rejects.toBeInstanceOf(
      FamilyNotFoundError,
    );
  });
});

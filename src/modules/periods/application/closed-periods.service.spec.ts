import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FamilyNotFoundError } from '../../../application/errors.js';
import { DEFAULT_FAMILY_SETTINGS, type MemberRole } from '../../../domain/index.js';
import { ClosedPeriodsService } from './closed-periods.service.js';
import { InMemoryClosedPeriods, InMemoryFamilyContexts } from './testing/in-memory.js';

const familyId = randomUUID();
const userId = randomUUID();
const ana = randomUUID();
const mateo = randomUUID();

let families: InMemoryFamilyContexts;
let periods: InMemoryClosedPeriods;
let service: ClosedPeriodsService;

/** Lunes de cada semana cerrada, a medianoche de Lima. */
const week = (day: string) => ({
  start: new Date(`2026-${day}T05:00:00.000Z`),
  end: new Date(new Date(`2026-${day}T05:00:00.000Z`).getTime() + 7 * 86_400_000),
});

function result(
  day: string,
  memberId: string,
  role: MemberRole,
  earnedPoints: number,
  penalties: Array<{ id: string; name: string; status: 'pending' | 'done' | 'forgiven' }> = [],
) {
  const { start, end } = week(day);
  periods.results.push({
    familyId,
    periodStart: start,
    periodEnd: end,
    memberId,
    role,
    createdAt: new Date(role === 'admin' ? 1 : 2),
    targetPoints: 20,
    earnedPoints,
    met: earnedPoints >= 20,
    penalties,
  });
}

beforeEach(() => {
  families = new InMemoryFamilyContexts();
  periods = new InMemoryClosedPeriods();
  service = new ClosedPeriodsService(families, periods);
  families.grant(familyId, userId, {
    actor: { memberId: ana, role: 'admin' },
    settings: { ...DEFAULT_FAMILY_SETTINGS },
    targetPoints: 40,
    periodType: 'weekly',
    timezone: 'America/Lima',
    weekStartsOn: 1,
    periodAnchor: null,
    periodsSince: null,
    pendingChange: null,
    createdAt: new Date('2026-11-01T00:00:00Z'),
  });
});

describe('ClosedPeriodsService', () => {
  it('agrupa por periodo, del más reciente al más antiguo, con los miembros en orden', async () => {
    const penalty = { id: randomUUID(), name: 'Lavar el auto', status: 'pending' as const };
    result('11-30', mateo, 'child', 25);
    result('11-30', ana, 'admin', 30);
    result('12-07', mateo, 'child', 5, [penalty]);
    result('12-07', ana, 'admin', 22);

    const page = await service.list(userId, familyId, { limit: 30 });

    expect(page.nextCursor).toBeNull();
    expect(page.items.map((p) => p.start)).toEqual([
      week('12-07').start.toISOString(),
      week('11-30').start.toISOString(),
    ]);
    expect(page.items[0]).toEqual({
      start: week('12-07').start.toISOString(),
      end: week('12-07').end.toISOString(),
      members: [
        { memberId: ana, targetPoints: 20, earnedPoints: 22, met: true, penalties: [] },
        { memberId: mateo, targetPoints: 20, earnedPoints: 5, met: false, penalties: [penalty] },
      ],
    });
  });

  it('pagina por periodo con el cursor', async () => {
    for (const day of ['11-16', '11-23', '11-30']) result(day, ana, 'admin', 20);

    const first = await service.list(userId, familyId, { limit: 2 });
    expect(first.items.map((p) => p.start.slice(5, 10))).toEqual(['11-30', '11-23']);
    const second = await service.list(userId, familyId, { limit: 2, cursor: first.nextCursor! });
    expect(second.items.map((p) => p.start.slice(5, 10))).toEqual(['11-16']);
    expect(second.nextCursor).toBeNull();
  });

  it('vacío si aún no se cerró ningún periodo; 404 si no es miembro', async () => {
    await expect(service.list(userId, familyId, { limit: 30 })).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    await expect(service.list(randomUUID(), familyId, { limit: 30 })).rejects.toBeInstanceOf(
      FamilyNotFoundError,
    );
  });
});

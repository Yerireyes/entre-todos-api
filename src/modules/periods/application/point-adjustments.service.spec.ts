import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FamilyNotFoundError, MemberNotFoundError } from '../../../application/errors.js';
import { DEFAULT_FAMILY_SETTINGS, type MemberRole } from '../../../domain/index.js';
import { CannotAdjustPointsError } from './point-adjustments.errors.js';
import { PointAdjustmentsService } from './point-adjustments.service.js';
import {
  FixedClock,
  InMemoryFamilyContexts,
  InMemoryPointAdjustments,
} from './testing/in-memory.js';

const familyId = randomUUID();
const users = { ana: randomUUID(), beto: randomUUID() };
const ana = randomUUID();
const beto = randomUUID();
const mateo = randomUUID();

let families: InMemoryFamilyContexts;
let adjustments: InMemoryPointAdjustments;
let clock: FixedClock;
let service: PointAdjustmentsService;

function grant(userId: string, memberId: string, role: MemberRole) {
  families.grant(familyId, userId, {
    actor: { memberId, role },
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
}

beforeEach(() => {
  families = new InMemoryFamilyContexts();
  adjustments = new InMemoryPointAdjustments();
  clock = new FixedClock();
  service = new PointAdjustmentsService(families, adjustments, clock);
  grant(users.ana, ana, 'admin');
  grant(users.beto, beto, 'adult');
  for (const id of [ana, beto, mateo]) adjustments.members.set(id, { familyId, active: true });
});

const bonus = { memberId: mateo, points: 5, reason: 'Ordenó el garaje' };

describe('PointAdjustmentsService', () => {
  it('un admin da un bono que cuenta desde ahora', async () => {
    const created = await service.create(users.ana, familyId, bonus);

    expect(created).toMatchObject({
      memberId: mateo,
      points: 5,
      reason: 'Ordenó el garaje',
      effectiveAt: clock.current.toISOString(),
      createdByMemberId: ana,
    });
  });

  it('solo un admin, nunca a sí mismo, y a un miembro activo de la familia', async () => {
    await expect(service.create(users.beto, familyId, bonus)).rejects.toBeInstanceOf(
      CannotAdjustPointsError,
    );
    await expect(
      service.create(users.ana, familyId, { ...bonus, memberId: ana }),
    ).rejects.toBeInstanceOf(CannotAdjustPointsError);

    adjustments.members.set(beto, { familyId, active: false });
    await expect(
      service.create(users.ana, familyId, { ...bonus, memberId: beto }),
    ).rejects.toBeInstanceOf(MemberNotFoundError);
    await expect(
      service.create(users.ana, familyId, { ...bonus, memberId: randomUUID() }),
    ).rejects.toBeInstanceOf(MemberNotFoundError);
    expect(adjustments.adjustments).toHaveLength(0);
  });

  it('cualquier miembro ve el historial, filtrado y paginado', async () => {
    for (const points of [5, -3, 2]) {
      await service.create(users.ana, familyId, { ...bonus, points });
      clock.current = new Date(clock.current.getTime() + 60_000);
    }
    await service.create(users.ana, familyId, { ...bonus, memberId: beto });

    const first = await service.list(users.beto, familyId, { limit: 2, memberId: mateo });
    expect(first.items.map((a) => a.points)).toEqual([2, -3]);
    const second = await service.list(users.beto, familyId, {
      limit: 2,
      memberId: mateo,
      cursor: first.nextCursor!,
    });
    expect(second.items.map((a) => a.points)).toEqual([5]);
    expect(second.nextCursor).toBeNull();

    const all = await service.list(users.beto, familyId, { limit: 30 });
    expect(all.items).toHaveLength(4);
    await expect(service.list(randomUUID(), familyId, { limit: 30 })).rejects.toBeInstanceOf(
      FamilyNotFoundError,
    );
  });
});

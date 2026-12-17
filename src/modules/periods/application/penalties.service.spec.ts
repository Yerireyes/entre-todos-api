import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FamilyNotFoundError } from '../../../application/errors.js';
import { DEFAULT_FAMILY_SETTINGS, type MemberRole } from '../../../domain/index.js';
import {
  CannotResolvePenaltyError,
  PenaltyAlreadyResolvedError,
  PenaltyAssignmentNotFoundError,
} from './penalties.errors.js';
import { PenaltiesService } from './penalties.service.js';
import {
  FixedClock,
  InMemoryFamilyContexts,
  InMemoryPenaltyAssignments,
} from './testing/in-memory.js';

const familyId = randomUUID();
const ana = { userId: randomUUID(), memberId: randomUUID() };
const beto = { userId: randomUUID(), memberId: randomUUID() };
const mateo = { userId: randomUUID(), memberId: randomUUID() };

let families: InMemoryFamilyContexts;
let assignments: InMemoryPenaltyAssignments;
let clock: FixedClock;
let service: PenaltiesService;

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
}

beforeEach(() => {
  families = new InMemoryFamilyContexts();
  assignments = new InMemoryPenaltyAssignments();
  clock = new FixedClock();
  service = new PenaltiesService(families, assignments, clock);
  join(ana, 'admin');
  join(beto, 'adult');
  join(mateo, 'child');
});

describe('PenaltiesService', () => {
  it('lista de la más reciente a la más antigua, paginada y con filtros', async () => {
    for (const [day, member, status] of [
      ['07', mateo, 'done'],
      ['14', beto, 'pending'],
      ['15', mateo, 'pending'],
    ] as const) {
      assignments.add(familyId, {
        memberId: member.memberId,
        status,
        createdAt: new Date(`2026-12-${day}T05:00:00Z`),
      });
    }
    assignments.add(randomUUID(), { memberId: mateo.memberId });

    const first = await service.list(mateo.userId, familyId, { limit: 2 });
    expect(first.items.map((a) => a.createdAt.slice(8, 10))).toEqual(['15', '14']);
    const second = await service.list(mateo.userId, familyId, {
      limit: 2,
      cursor: first.nextCursor!,
    });
    expect(second.items.map((a) => a.createdAt.slice(8, 10))).toEqual(['07']);
    expect(second.nextCursor).toBeNull();

    const pendingOfMateo = await service.list(ana.userId, familyId, {
      limit: 30,
      status: 'pending',
      memberId: mateo.memberId,
    });
    expect(pendingOfMateo.items).toHaveLength(1);
    await expect(service.list(randomUUID(), familyId, { limit: 30 })).rejects.toBeInstanceOf(
      FamilyNotFoundError,
    );
  });

  it('un adulto la da por cumplida, con su nota', async () => {
    const assignment = assignments.add(familyId, { memberId: mateo.memberId });

    const done = await service.resolve(beto.userId, familyId, assignment.id, {
      resolution: 'done',
      note: 'Lavó el auto el sábado',
    });

    expect(done).toMatchObject({
      status: 'done',
      note: 'Lavó el auto el sábado',
      resolvedByMemberId: beto.memberId,
      resolvedAt: clock.current.toISOString(),
    });
    await expect(
      service.resolve(ana.userId, familyId, assignment.id, { resolution: 'forgiven' }),
    ).rejects.toBeInstanceOf(PenaltyAlreadyResolvedError);
  });

  it('perdonar es solo de un admin, y nadie resuelve las suyas', async () => {
    const ofMateo = assignments.add(familyId, { memberId: mateo.memberId });
    const ofBeto = assignments.add(familyId, { memberId: beto.memberId });

    for (const [person, id, resolution] of [
      [beto, ofMateo.id, 'forgiven'],
      [mateo, ofMateo.id, 'done'],
      [beto, ofBeto.id, 'done'],
    ] as const) {
      await expect(
        service.resolve(person.userId, familyId, id, { resolution }),
      ).rejects.toBeInstanceOf(CannotResolvePenaltyError);
    }

    const forgiven = await service.resolve(ana.userId, familyId, ofMateo.id, {
      resolution: 'forgiven',
    });
    expect(forgiven).toMatchObject({ status: 'forgiven', note: null });
  });

  it('404 si la penitencia es de otra familia', async () => {
    const other = assignments.add(randomUUID(), { memberId: mateo.memberId });
    await expect(
      service.resolve(ana.userId, familyId, other.id, { resolution: 'done' }),
    ).rejects.toBeInstanceOf(PenaltyAssignmentNotFoundError);
  });
});
